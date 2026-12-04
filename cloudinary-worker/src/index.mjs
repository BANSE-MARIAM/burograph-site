let cachedKeys = null;
let cachedKeysUntil = 0;

// Seuls les comptes Firebase avec le rôle Firestore « admin » peuvent signer ou supprimer.
export default {
  async fetch(request, env) {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      "Cache-Control": "no-store"
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json({ error: "Méthode non autorisée." }, 405, headers);
    if (Number(request.headers.get("content-length") || 0) > 10000) {
      return json({ error: "Requête trop volumineuse." }, 413, headers);
    }

    try {
      const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const claims = await verifyFirebaseToken(token, env.FIREBASE_PROJECT_ID);
      if (!claims) return json({ error: "Authentification Firebase invalide." }, 401, headers);
      if (!(await isAdmin(token, claims.sub, env.FIREBASE_PROJECT_ID))) {
        return json({ error: "Le rôle administrateur est requis." }, 403, headers);
      }
      if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
        return json({ error: "La configuration Cloudinary de la Worker est incomplète." }, 503, headers);
      }

      const body = await request.json();
      if (body.action === "debug-cloudinary") {
        return json({
          cloudName: env.CLOUDINARY_CLOUD_NAME,
          apiKeyLast4: env.CLOUDINARY_API_KEY.slice(-4),
          secretLength: env.CLOUDINARY_API_SECRET.length
        }, 200, headers);
      }

      if (body.action === "sign-upload") {
        const productId = safeSegment(body.productId);
        if (!productId) return json({ error: "Identifiant de produit invalide." }, 400, headers);
        const timestamp = Math.floor(Date.now() / 1000);
        const publicId = "burograph/products/" + productId + "/" + crypto.randomUUID();
        const parameters = { public_id: publicId, timestamp };
        const signature = await cloudinarySignature(parameters, env.CLOUDINARY_API_SECRET);
        return json({
          apiKey: env.CLOUDINARY_API_KEY,
          timestamp,
          publicId,
          signature
        }, 200, headers);
      }

      if (body.action === "test-signature") {
        const productId = safeSegment(body.productId || "signature-test");
        if (!productId) return json({ error: "Identifiant de produit invalide." }, 400, headers);
        const timestamp = Math.floor(Date.now() / 1000);
        const publicId = "burograph/products/" + productId + "/" + crypto.randomUUID();
        const parameters = { public_id: publicId, timestamp };
        const signature = await cloudinarySignature(parameters, env.CLOUDINARY_API_SECRET);
        return json({
          stringToSign: cloudinaryStringToSign(parameters),
          signature,
          publicId,
          timestamp
        }, 200, headers);
      }

      if (body.action === "delete-image") {
        const publicId = publicIdFromUrl(body.imageUrl, env.CLOUDINARY_CLOUD_NAME);
        if (!publicId) return json({ error: "URL d’image Cloudinary non autorisée." }, 400, headers);
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = await cloudinarySignature({ public_id: publicId, timestamp }, env.CLOUDINARY_API_SECRET);
        const form = new URLSearchParams({
          public_id: publicId,
          timestamp: String(timestamp),
          api_key: env.CLOUDINARY_API_KEY,
          signature
        });
        const response = await fetch(
          "https://api.cloudinary.com/v1_1/" + encodeURIComponent(env.CLOUDINARY_CLOUD_NAME) + "/image/destroy",
          { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form }
        );
        const result = await response.json();
        if (!response.ok || (result.result !== "ok" && result.result !== "not found")) {
          return json({ error: "Cloudinary n’a pas supprimé l’image." }, 502, headers);
        }
        return json({ result: result.result }, 200, headers);
      }

      return json({ error: "Action inconnue." }, 400, headers);
    } catch (error) {
      console.error("Erreur du service Cloudinary.", error);
      return json({ error: "Le service Cloudinary n’a pas pu traiter la demande." }, 500, headers);
    }
  }
};

async function verifyFirebaseToken(token, projectId) {
  if (!token || !projectId) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header;
  let claims;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
  } catch (error) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid ||
      claims.aud !== projectId || claims.iss !== "https://securetoken.google.com/" + projectId ||
      typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128 ||
      typeof claims.exp !== "number" || claims.exp <= now ||
      typeof claims.iat !== "number" || claims.iat > now + 60) return null;

  const keys = await firebasePublicKeys();
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    return valid ? claims : null;
  } catch (error) {
    return null;
  }
}

// Les clés publiques Google sont mises en cache pour vérifier les jetons Firebase localement.
async function firebasePublicKeys() {
  if (cachedKeys && cachedKeysUntil > Date.now()) return cachedKeys;
  const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!response.ok) throw new Error("Impossible de vérifier les clés Firebase.");
  const data = await response.json();
  cachedKeys = data.keys || [];
  cachedKeysUntil = Date.now() + 60 * 60 * 1000;
  return cachedKeys;
}

async function isAdmin(token, uid, projectId) {
  const url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(projectId) +
    "/databases/(default)/documents/users/" + encodeURIComponent(uid);
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  if (response.status === 404 || response.status === 403) return false;
  if (!response.ok) throw new Error("Impossible de vérifier le rôle dans Firestore.");
  const document = await response.json();
  return document.fields && document.fields.role && document.fields.role.stringValue === "admin";
}

// Cloudinary signe les paramètres triés suivis du secret API avec SHA-1.
async function cloudinarySignature(parameters, secret) {
  if (!secret) throw new Error("La clé secrète Cloudinary n’est pas configurée.");
  const text = cloudinaryStringToSign(parameters) + secret;
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cloudinaryStringToSign(parameters) {
  return Object.keys(parameters).sort().map((key) => key + "=" + parameters[key]).join("&");
}

function publicIdFromUrl(value, cloudName) {
  if (typeof value !== "string" || !cloudName) return "";
  let url;
  try {
    url = new URL(value);
  } catch (error) {
    return "";
  }
  if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com") return "";
  const prefix = "/" + cloudName + "/image/upload/";
  if (!url.pathname.startsWith(prefix)) return "";
  const parts = url.pathname.slice(prefix.length).split("/");
  if (parts[0] && /^v\d+$/.test(parts[0])) parts.shift();
  if (!parts.length) return "";
  const last = parts[parts.length - 1].replace(/\.[a-z0-9]+$/i, "");
  parts[parts.length - 1] = last;
  const publicId = parts.join("/");
  return publicId.startsWith("burograph/products/") ? publicId : "";
}

function safeSegment(value) {
  if (typeof value !== "string") return "";
  const normalized = value.toLowerCase().replace(/[^a-z0-9_-]/g, "-").replace(/^-+|-+$/g, "");
  return normalized.slice(0, 100);
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function json(value, status, headers) {
  return new Response(JSON.stringify(value), {
    status,
    headers: Object.assign({ "Content-Type": "application/json; charset=utf-8" }, headers)
  });
}
