let cachedKeys = null;
let cachedKeysUntil = 0;

// Les opérations d’images d’administration restent réservées au rôle Firestore « admin ».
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
      const body = await request.json();
      if (!body || typeof body !== "object") return json({ error: "Requête invalide." }, 400, headers);
      if (body.action === "send-quote-email") {
        return await sendQuoteEmail(body, token, claims, env, headers);
      }
      if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
        return json({ error: "La configuration Cloudinary de la Worker est incomplète." }, 503, headers);
      }

      if (!(await isAdmin(token, claims.sub, env.FIREBASE_PROJECT_ID))) {
        return json({ error: "Le rôle administrateur est requis." }, 403, headers);
      }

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

async function sendQuoteEmail(body, token, claims, env, headers) {
  if (claims.email_verified !== true || typeof claims.email !== "string" || !claims.email) {
    return json({ error: "Une adresse email vérifiée est requise." }, 403, headers);
  }
  if (!env.RESEND_API_KEY || !isConfiguredEmailFrom(env.RESEND_FROM_EMAIL)) {
    return json({ error: "L’envoi e-mail n’est pas configuré. Ajoutez RESEND_API_KEY et une adresse expéditrice vérifiée." }, 503, headers);
  }
  if (!env.FIREBASE_PROJECT_ID) {
    return json({ error: "La configuration du service de devis est incomplète." }, 503, headers);
  }
  const quoteNumber = String(body.quoteNumber || "");
  if (!/^PF-\d{4}-[A-Z0-9]{8}$/i.test(quoteNumber) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(claims.sub)) {
    return json({ error: "Référence de devis invalide." }, 400, headers);
  }

  const quoteUrl = "https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(env.FIREBASE_PROJECT_ID) + "/databases/(default)/documents/quotes/" +
    encodeURIComponent(quoteNumber);
  const quoteResponse = await fetch(quoteUrl, { headers: { Authorization: "Bearer " + token } });
  if (quoteResponse.status === 403 || quoteResponse.status === 404) {
    return json({ error: "Ce devis est introuvable dans votre compte." }, 404, headers);
  }
  if (!quoteResponse.ok) return json({ error: "Impossible de vérifier le devis dans Firestore." }, 502, headers);
  const quoteDocument = await quoteResponse.json();
  const fields = quoteDocument.fields || {};
  const customer = firestoreFields(fields.customer);
  const recipient = firestoreString(customer.email);
  const contact = firestoreString(customer.contact) || "Client";
  if (firestoreString(fields.userId) !== claims.sub || recipient !== claims.email) {
    return json({ error: "Ce devis est introuvable dans votre compte." }, 404, headers);
  }
  const items = firestoreArray(fields.items).map((value) => {
    const item = firestoreFields(value);
    return {
      ref: firestoreString(item.ref),
      name: firestoreString(item.name),
      qty: firestoreNumber(item.qty),
      unit: firestoreNumber(item.unit)
    };
  });
  if (!items.length || items.length > 100 ||
      items.some((item) => !item.name || !Number.isInteger(item.qty) || item.qty < 1 ||
        !Number.isFinite(item.unit) || item.unit < 0)) {
    return json({ error: "Le récapitulatif des produits du devis est invalide." }, 409, headers);
  }
  const totalsFields = firestoreFields(fields.totals);
  const totals = {
    subtotal: firestoreNumber(totalsFields.subtotal),
    discount: firestoreNumber(totalsFields.discount),
    shipping: firestoreNumber(totalsFields.shipping),
    total: firestoreNumber(totalsFields.total)
  };
  if (Object.values(totals).some((amount) => !Number.isFinite(amount) || amount < 0)) {
    return json({ error: "Les montants du devis sont invalides." }, 409, headers);
  }

  const createdAt = firestoreString(fields.createdAt);
  const parsedDate = new Date(createdAt);
  const quoteDate = Number.isNaN(parsedDate.getTime())
    ? createdAt
    : new Intl.DateTimeFormat("fr-FR", { year: "numeric", month: "long", day: "numeric" }).format(parsedDate);
  const company = firestoreString(customer.company);
  const phone = firestoreString(customer.phone);
  const address = firestoreString(customer.address);
  const rccm = firestoreString(customer.rccm);
  const ncc = firestoreString(customer.ncc) || firestoreString(customer.nif);
  const itemRows = items.map((item) => ({
    ...item,
    lineTotal: item.qty * item.unit,
    safeRef: escapeHtml(item.ref || "—"),
    safeName: escapeHtml(item.name)
  }));
  const textItems = itemRows.map((item) =>
    "- " + (item.ref ? "[" + item.ref + "] " : "") + item.name + " — " + item.qty +
    " × " + formatFcfa(item.unit) + " = " + formatFcfa(item.lineTotal)
  ).join("\n");
  const htmlItems = itemRows.map((item) =>
    "<tr><td>" + item.safeRef + "</td><td>" + item.safeName + "</td><td>" + item.qty +
    "</td><td>" + formatFcfa(item.unit) + "</td><td>" + formatFcfa(item.lineTotal) + "</td></tr>"
  ).join("");
  const safeQuoteNumber = escapeHtml(quoteNumber);
  const safeContact = escapeHtml(contact);
  const safeCompany = escapeHtml(company || "—");
  const safePhone = escapeHtml(phone || "—");
  const safeAddress = escapeHtml(address || "—");
  const safeRecipient = escapeHtml(recipient);
  const safeRccm = escapeHtml(rccm || "—");
  const safeNcc = escapeHtml(ncc || "—");
  const totalsText = "Sous-total : " + formatFcfa(totals.subtotal) +
    "\nRemise : " + formatFcfa(totals.discount) +
    "\nLivraison : " + (totals.shipping ? formatFcfa(totals.shipping) : "Offerte") +
    "\nTOTAL TTC : " + formatFcfa(totals.total);
  const totalsHtml = '<p>Sous-total : <strong>' + formatFcfa(totals.subtotal) +
    '</strong><br>Remise : <strong>' + formatFcfa(totals.discount) +
    '</strong><br>Livraison : <strong>' + (totals.shipping ? formatFcfa(totals.shipping) : "Offerte") +
    '</strong></p><p style="font-size:18px;color:#232a67"><strong>TOTAL TTC : ' +
    formatFcfa(totals.total) + "</strong></p>";

  let cooldown = null;
  let sent = false;
  try {
    cooldown = await reserveQuoteEmailCooldown(claims.sub, quoteNumber);
    if (cooldown === false) {
      return json({ error: "Ce devis vient d’être envoyé. Réessaie dans une minute." }, 429, headers);
    }

    const subject = "Votre devis " + quoteNumber + " — BUROGRAPH";
    const text = "Bonjour " + contact + ",\n\nVotre devis BUROGRAPH " + quoteNumber +
      " est prêt.\nDate : " + quoteDate +
      "\n\nCoordonnées client\nStructure : " + (company || "—") +
      "\nContact : " + contact +
      "\nTéléphone : " + (phone || "—") +
      "\nEmail : " + recipient +
      "\nAdresse : " + (address || "—") +
      "\nRCCM : " + (rccm || "—") +
      "\nNCC de l’entreprise : " + (ncc || "—") +
      "\n\nRécapitulatif des produits\n" + textItems +
      "\n\n" + totalsText +
      "\n\nVous pouvez imprimer ce devis ou l’enregistrer en PDF depuis le site BUROGRAPH.\n\nBUROGRAPH";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.RESEND_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: env.RESEND_FROM_EMAIL,
        to: [recipient],
        subject,
        text,
        html: '<p>Bonjour ' + safeContact + ',</p><p>Votre devis BUROGRAPH <strong>' +
          safeQuoteNumber + '</strong> est prêt.<br>Date : ' + escapeHtml(quoteDate) + '</p>' +
          '<h3>Coordonnées client</h3><p>Structure : ' + safeCompany + '<br>Contact : ' + safeContact +
          '<br>Téléphone : ' + safePhone + '<br>Email : ' + safeRecipient + '<br>Adresse : ' + safeAddress +
          '<br>RCCM : ' + safeRccm + '<br>NCC de l’entreprise : ' + safeNcc + '</p>' +
          '<h3>Récapitulatif des produits</h3><table style="border-collapse:collapse;width:100%">' +
          '<thead><tr><th>Référence</th><th>Désignation</th><th>Qté</th><th>Prix TTC</th><th>Total TTC</th></tr></thead>' +
          '<tbody>' + htmlItems + '</tbody></table>' + totalsHtml +
          '<p>Vous pouvez imprimer ce devis ou l’enregistrer en PDF depuis le site BUROGRAPH.</p>' +
          '<p>BUROGRAPH · Scolaire | Bureautique | Informatique</p>',
      })
    });
    if (!response.ok) {
      const resendBody = await response.text();
      let resendError = "";
      let resendMessage = "";
      try {
        const parsedBody = JSON.parse(resendBody);
        if (parsedBody && typeof parsedBody === "object") {
          resendError = typeof parsedBody.error === "string"
            ? parsedBody.error
            : typeof parsedBody.name === "string" ? parsedBody.name : "";
          resendMessage = typeof parsedBody.message === "string" ? parsedBody.message : "";
        }
      } catch (error) {
        resendMessage = resendBody;
      }
      const diagnosticError = [resendError, resendMessage].filter(Boolean).join(": ");
      console.error("Resend rejected quote email.", response.status);
      return json({
        status: response.status,
        body: resendBody,
        error: diagnosticError || "Resend a refusé l’envoi.",
        message: resendMessage || resendBody
      }, 502, headers);
    }
    sent = true;
    return json({ sent: true }, 200, headers);
  } finally {
    if (!sent && cooldown && cooldown.cache) await cooldown.cache.delete(cooldown.key);
  }
}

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

function isConfiguredEmailFrom(value) {
  if (typeof value !== "string") return false;
  const match = /(?:^|<)([^\s<>]+@[^\s<>]+)>?$/.exec(value.trim());
  return Boolean(match && /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(match[1]));
}

function firestoreString(value) {
  return value && typeof value.stringValue === "string" ? value.stringValue : "";
}

function firestoreFields(value) {
  return value && value.mapValue && value.mapValue.fields || {};
}

function firestoreArray(value) {
  return value && value.arrayValue && Array.isArray(value.arrayValue.values) ? value.arrayValue.values : [];
}

function firestoreNumber(value) {
  if (!value) return NaN;
  if (value.integerValue != null) return Number(value.integerValue);
  if (value.doubleValue != null) return Number(value.doubleValue);
  return NaN;
}

function formatFcfa(amount) {
  return Math.round(amount).toLocaleString("fr-FR") + " FCFA";
}

async function reserveQuoteEmailCooldown(uid, quoteNumber) {
  if (typeof caches === "undefined" || !caches.default) return null;
  const key = new Request("https://burograph-email-cooldown.invalid/" +
    encodeURIComponent(uid) + "/" + encodeURIComponent(quoteNumber));
  const cache = caches.default;
  if (await cache.match(key)) return false;
  await cache.put(key, new Response("sending"), { expirationTtl: 60 });
  return { cache, key };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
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
