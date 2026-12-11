window.BG = window.BG || {};

// OUTILS TEXTE : échappement HTML et normalisation pour les recherches.
BG.esc = function (value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
};

BG.norm = function (value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
};

BG.matchesSearch = function (product, query) {
  const terms = BG.norm(query.trim()).split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const searchable = BG.norm([
    product.name,
    product.ref,
    product.description,
    product.category,
    BG.categoryLabel(product.category),
    BG.brandOf(product)
  ].join(" "));
  return terms.every((term) => searchable.includes(term));
};

// AFFICHAGE PRODUIT : prix, catégorie, marque et état du stock.
BG.money = function (value) {
  return new Intl.NumberFormat("fr-FR").format(Math.round(Number(value) || 0)) + " " + (BG.config.currency || "FCFA");
};

BG.formatDate = function (iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
};

BG.formatDateTime = function (iso) {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

BG.categoryLabel = function (id) {
  const category = BG.store && BG.store.categories ? BG.store.categories().find((item) => item.id === id) : null;
  return category ? category.name : ({ scolaire: "Scolaire", bureautique: "Bureautique", informatique: "Informatique" }[id] || id);
};

BG.orderedCategories = function () {
  const priority = ["scolaire", "bureautique", "informatique"];
  return BG.store.categories().slice().sort((a, b) => {
    const first = priority.indexOf(a.id);
    const second = priority.indexOf(b.id);
    return (first === -1 ? priority.length : first) - (second === -1 ? priority.length : second) ||
      a.name.localeCompare(b.name, "fr");
  });
};

BG.priceOf = function (product) {
  if (product.promotion !== false &&
    typeof product.promoPrice === "number" && product.promoPrice > 0 && product.promoPrice < product.price) {
    return product.promoPrice;
  }
  return product.price;
};

BG.brandOf = function (product) {
  if (product.brand) return String(product.brand).trim();
  const name = String(product.name || "");
  const known = name.match(/\b(HP|Canon|BIC)\b/i);
  if (!known) return "";
  const brand = known[1].toLowerCase();
  return brand === "hp" || brand === "bic" ? brand.toUpperCase() : brand[0].toUpperCase() + brand.slice(1);
};

BG.stockMeta = function (stock) {
  stock = Number(stock) || 0;
  if (stock <= 0) return { cls: "out", label: "❌ Rupture de stock", canBuy: false };
  if (stock <= BG.config.lowStock) {
    return { cls: "low", label: "⚠ Stock faible (" + stock + " restant" + (stock > 1 ? "s" : "") + ")", canBuy: true };
  }
  return { cls: "ok", label: "✅ En stock", canBuy: true };
};

// IMAGES PRODUITS : accepte les images intégrées, les URL HTTPS et les fichiers de public/assets.
BG.safeSrc = function (src) {
  if (typeof src !== "string") return "";
  if (src.startsWith("data:image/") || src.startsWith("https://")) return src;
  const localImage = /^assets\/([^/\\]+)$/.exec(src);
  if (!localImage) return "";
  let fileName;
  try {
    fileName = decodeURIComponent(localImage[1]);
  } catch (error) {
    return "";
  }
  if (!fileName || fileName === "." || fileName === ".." || /[\/\\\u0000-\u001f]/.test(fileName) ||
      !/\.(jpe?g|png|webp|gif|avif)$/i.test(fileName)) return "";
  return "assets/" + encodeURIComponent(fileName);
};

// Extrait des URL depuis les tableaux et les anciens objets image Firestore.
BG.productImageValues = function (value) {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.reduce((values, item) => values.concat(BG.productImageValues(item)), []);
  }
  if (!value || typeof value !== "object") return [];
  const directValues = ["secure_url", "url", "src", "downloadUrl", "downloadURL"]
    .map((key) => value[key])
    .filter((item) => typeof item === "string");
  if (directValues.length) return directValues;
  return Object.keys(value).reduce((values, key) => values.concat(BG.productImageValues(value[key])), []);
};

// Retourne toutes les photos valides d'un produit, avec la photo principale en premier.
BG.productImages = function (product) {
  if (!product || typeof product !== "object") return [];
  const candidates = BG.productImageValues(product.imageUrl)
    .concat(BG.productImageValues(product.image))
    .concat(BG.productImageValues(product.imageUrls))
    .concat(BG.productImageValues(product.images));
  return Array.from(new Set(candidates.map(BG.safeSrc).filter(Boolean)));
};

BG.productCategoryLabel = function (product) {
  const category = product && product.category;
  return ({ scolaire: "Scolaire", bureautique: "Bureautique", informatique: "Informatique" }[category] || "BUROGRAPH");
};

BG.imageFallback = function (image, category) {
  const template = document.createElement("template");
  template.innerHTML = BG.productPlaceholder({ category: category });
  image.replaceWith(template.content.firstElementChild);
};

BG.productImage = function (product, className) {
  const src = BG.productImages(product)[0];
  if (!src) return BG.productPlaceholder(product);
  return '<img class="' + (className || "product-image") + '" src="' + BG.esc(src) + '" alt="' +
    BG.esc(product.name || "") + '" loading="lazy" decoding="async" onerror="BG.imageFallback(this, \'' +
    BG.esc(product.category || "") + '\')">';
};

BG.productPlaceholder = function (product) {
  const label = BG.productCategoryLabel(product);
  return '<span class="product-placeholder" role="img" aria-label="' + BG.esc(label) + ' — image bientôt disponible">' +
    '<img class="placeholder-art" src="assets/placeholder-burograph.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" ' +
    'onerror="this.onerror=null;this.src=\'assets/placeholder-burograph.svg\'"><span class="placeholder-category">' +
    BG.esc(label) + "</span></span>";
};

BG.icon = function (name) {
  const paths = {
    search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.2-3.2"></path>',
    cart: '<circle cx="9" cy="20" r="1"></circle><circle cx="18" cy="20" r="1"></circle><path d="M3 4h2l2.2 11h10.5l2-7H7"></path>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"></path><path d="M4 5.5V19"></path>',
    desk: '<rect x="3" y="8" width="18" height="8" rx="1"></rect><path d="M7 16v3M17 16v3M8 8V6h8v2"></path>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="1"></rect><path d="M8 20h8M12 16v4"></path>',
    phone: '<path d="M5 3h4l2 5-2.5 1.5a15 15 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2C10 20 4 14 3 5a2 2 0 0 1 2-2z"></path>',
    whatsapp: '<path d="M20.2 11.6a8.2 8.2 0 0 1-12.1 7.2L4 20l1.2-3.9a8.2 8.2 0 1 1 15-4.5z"></path><path d="M8.5 8.2c.3-.5.6-.5.9-.5h.5l.8 2-.8.9a6 6 0 0 0 2.7 2.7l.9-.8 2 .8v.5c0 .3 0 .6-.5.9-.5.3-1.1.5-1.7.3-2.1-.6-4.5-3-5.1-5.1-.2-.6 0-1.2.3-1.7z"></path>',
    email: '<rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m4 7 8 6 8-6"></path>',
    location: '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"></path><circle cx="12" cy="10" r="2.5"></circle>',
    clock: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
    box: '<path d="M3 8l9-4 9 4-9 4-9-4z"></path><path d="M3 8v8l9 4 9-4V8M12 12v8"></path>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.box) + "</svg>";
};

// Produit visuel : affiche sa photo, ou une icône si aucune photo n'est définie.
BG.visual = function (product) {
  return BG.productImage(product);
};

// Construit une carte produit complète pour les listes du catalogue.
BG.card = function (product) {
  const stock = BG.stockMeta(product.stock);
  const price = BG.priceOf(product);
  const promo = price < product.price;
  const href = "produit.html?id=" + encodeURIComponent(product.id);
  const cut = promo ? Math.round((1 - price / product.price) * 100) : 0;
  return '<article class="card"><a class="card-visual" href="' + href + '"><span class="product-image-container">' + BG.visual(product) + '</span>' +
    (promo ? '<span class="badge-promo">−' + cut + ' %</span>' : "") + (product.isNew ? '<span class="badge-new">Nouveau</span>' : "") +
    "</a><div class=\"card-body\"><p class=\"eyebrow\">" + BG.esc(BG.categoryLabel(product.category)) + '</p><h3><a href="' + href + '">' +
    BG.esc(product.name) + '</a></h3><p class="ref">Réf. ' + BG.esc(product.ref) + (BG.brandOf(product) ? " · " + BG.esc(BG.brandOf(product)) : "") +
    '</p><p class="price">' + (promo ? "<s>" + BG.money(product.price) + "</s>" : "") + "<strong>" + BG.money(price) +
    '</strong></p><p class="stock ' + stock.cls + '">' + BG.esc(stock.label) + '</p><button type="button" class="btn btn-primary btn-small" data-add="' +
    BG.esc(product.id) + '"' + (stock.canBuy ? "" : " disabled") + ">Ajouter au panier</button></div></article>";
};

// Code promotionnel conservé pendant la navigation.
BG.promo = {
  get: function () { return localStorage.getItem("bg_promo") || ""; },
  set: function (value) { localStorage.setItem("bg_promo", value); }
};

// Calcul des montants TTC, des remises et de la livraison.
BG.computeTotals = function (lines, promoCode) {
  const subtotal = lines.reduce((sum, line) => sum + line.unit * line.qty, 0);
  const code = String(promoCode || "").trim().toUpperCase();
  const rate = BG.config.promoCodes[code] || 0;
  const discount = Math.round(subtotal * rate);
  const taxable = Math.max(0, subtotal - discount);
  const shipping = taxable === 0 ? 0 : taxable >= BG.config.freeShippingFrom ? 0 : BG.config.shippingFee;
  const ht = Math.round(taxable / (1 + BG.config.tvaRate));
  const tva = taxable - ht;
  return {
    subtotal: subtotal,
    discount: discount,
    code: code,
    codeValid: !code || rate > 0,
    rate: rate,
    shipping: shipping,
    ht: ht,
    tva: tva,
    total: taxable + shipping
  };
};

// Textes récapitulatifs affichés sous les montants du panier.
BG.totalsHtml = function (totals) {
  return '<div class="totals"><div><span>Sous-total</span><strong>' + BG.money(totals.subtotal) + "</strong></div><div><span>Remise" +
    (totals.rate ? " (" + Math.round(totals.rate * 100) + " %)" : "") + "</span><strong>" + (totals.discount ? "−" + BG.money(totals.discount) : BG.money(0)) +
    "</strong></div><div><span>Livraison</span><strong>" + (totals.shipping ? BG.money(totals.shipping) : "Offerte") +
    '</strong></div><div class="grand"><span>TOTAL TTC À PAYER</span><strong>' + BG.money(totals.total) + "</strong></div></div>";
};

BG.promoMessage = function (totals) {
  if (!totals.code) return "Offre rentrée : code RENTREE10 (−10 %).";
  if (!totals.codeValid) return "Code inconnu. Les totaux restent sans remise.";
  return "Remise de " + Math.round(totals.rate * 100) + " % appliquée.";
};

BG.shippingHint = function (totals) {
  if (totals.subtotal - totals.discount <= 0) return "";
  if (totals.shipping === 0) return "Livraison offerte.";
  const missing = BG.config.freeShippingFrom - (totals.subtotal - totals.discount);
  return "Plus que " + BG.money(missing) + " pour la livraison offerte.";
};

// Transforme le contenu du panier en lignes produit valides et corrige les quantités obsolètes.
BG.cartLines = function () {
  const next = [];
  const lines = [];
  let changed = false;
  BG.store.cart().forEach((item) => {
    const product = BG.store.product(item.id);
    if (!product || product.stock <= 0) {
      changed = true;
      return;
    }
    let qty = Math.round(Number(item.qty) || 0);
    if (qty > product.stock) {
      qty = product.stock;
      changed = true;
    }
    if (qty < 1) {
      changed = true;
      return;
    }
    next.push({ id: product.id, qty: qty });
    lines.push({
      id: product.id,
      name: product.name,
      ref: product.ref,
      category: product.category,
      qty: qty,
      unit: BG.priceOf(product),
      listPrice: product.price,
      stock: product.stock,
      image: product.imageUrl || product.image || ""
    });
  });
  if (changed) {
    const saved = next;
    queueMicrotask(() => BG.store.saveCart(saved));
  }
  return lines;
};

// Réduit une image choisie dans l'administration avant son envoi vers Cloudinary.
BG.compressImage = function (file, maxWidth, quality) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      reject(new Error("Choisissez une image."));
      return;
    }
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = function () {
      const scale = Math.min(1, maxWidth / image.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error("La compression de l’image n’est pas disponible dans ce navigateur."));
        return;
      }
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url);
        if (!blob) {
          reject(new Error("La compression de l’image a échoué."));
          return;
        }
        resolve(blob);
      }, "image/jpeg", quality);
    };
    image.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible."));
    };
    image.src = url;
  });
};

// Affiche une notification temporaire à l'écran.
BG.toast = function (message) {
  let box = document.getElementById("toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "toasts";
    box.className = "toasts";
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = message;
  box.appendChild(item);
  setTimeout(() => item.remove(), 4200);
};

// Construit l'en-tête et le pied de page communs à toutes les pages.
BG.mountShell = function () {
  const page = document.body.dataset.page || "";
  const params = new URLSearchParams(location.search);
  BG.searchQuery = params.get("q") || "";
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const current = file === "" ? "index.html" : file;

  document.getElementById("app-header").innerHTML =
    '<div class="topbar"><div class="container topbar-inner"><span data-company-setting="delivery">' + BG.esc(BG.config.company.delivery) + "</span><span data-company-setting=\"hours\">" +
    BG.esc(BG.config.company.hours) + "</span></div></div><header class=\"header\"><div class=\"container header-inner\">" +
    '<a class="brand" href="index.html" aria-label="BUROGRAPH, accueil"><img src="assets/logo-mark.jpg" alt=""><span><strong>Buro<span>Graph</span></strong><small data-company-setting="tagline">' +
    BG.esc(BG.config.company.tagline) + "</small></span></a>" +
    '<form class="search" role="search" action="catalogue.html" method="get"><label class="sr-only" for="q">Rechercher un produit</label>' +
    '<input id="q" name="q" type="search" placeholder="Rechercher un produit, une référence…" autocomplete="off" value="' + BG.esc(BG.searchQuery) + '">' +
    '<button type="submit">' + BG.icon("search") + "<span>Rechercher</span></button><div class=\"suggest\" hidden></div></form>" +
    '<div class="header-actions"><span id="header-auth-links"></span><a class="cart-link" href="panier.html"' +
    (current === "panier.html" ? ' aria-current="page"' : "") + ">" + BG.icon("cart") +
    ' Panier <span class="badge" data-cart-count>0</span></a><span id="header-admin-link"></span></div>' +
    '<button class="nav-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Ouvrir le menu de navigation"><span></span><span></span><span></span></button></div>' +
    '<nav class="menu" id="menu" aria-label="Navigation principale"><div class="container menu-inner">' +
    navLink("index.html", "Accueil", current === "index.html") +
    navLink("catalogue.html", "Catalogue", current === "catalogue.html" && !params.get("cat")) +
    '<span id="header-categories">' + headerCategoryLinks(params.get("cat")) + "</span>" +
    navLink("devis.html", "Demander un devis", current === "devis.html") +
    '<span id="menu-auth-links"></span>' +
    "</div></nav></header>";

  document.getElementById("app-footer").innerHTML =
    '<footer class="site-footer"><div class="container footer-grid"><div class="footer-about"><a class="footer-brand" href="index.html">BURO<span>GRAPH</span></a>' +
    '<p data-company-setting="tagline">' + BG.esc(BG.config.company.tagline) + '</p><p data-company-setting="slogan">' + BG.esc(BG.config.company.slogan) +
    '</p><div class="footer-social" aria-label="Réseaux sociaux" id="footer-social-links"></div></div>' +
    '<div><h3>Nos univers</h3><div id="footer-categories">' + footerCategoryLinks() + '</div><a href="catalogue.html">Tout le catalogue</a></div>' +
    '<div class="footer-contact-column"><h3>Contact</h3><div id="footer-contact-info">' + contactLine() +
    '</div><div class="footer-contact-links"><a class="footer-contact-cta" href="devis.html">Demander un devis</a>' +
    '<a href="contact.html">Nous écrire</a><a href="compte.html">Mon compte</a></div><p class="footer-delivery" data-company-setting="delivery">' +
    BG.esc(BG.config.company.delivery) + "</p></div></div><div class=\"container legal\"><p>© " + new Date().getFullYear() +
    ' BUROGRAPH. Tous droits réservés. <span id="mode-note"></span></p></div></footer>';

  document.body.insertAdjacentHTML("beforeend", '<div id="toasts" class="toasts" aria-live="polite"></div>');
  document.body.insertAdjacentHTML("beforeend",
    '<dialog id="auth-required-modal" aria-labelledby="auth-required-title"><div class="stack">' +
    '<h2 id="auth-required-title">Connectez-vous pour continuer</h2>' +
    '<p>Créez un compte gratuitement afin de :</p><ul><li>suivre vos commandes</li><li>recevoir vos devis</li><li>consulter votre historique</li></ul>' +
    '<div class="actions"><a class="btn btn-navy" data-auth-login href="login.html">Se connecter</a>' +
    '<a class="btn btn-gold" data-auth-register href="register.html">Créer un compte</a>' +
    '<button class="btn btn-ghost" type="button" data-auth-close>Fermer</button></div></div></dialog>');
  const authDialog = document.getElementById("auth-required-modal");
  authDialog.addEventListener("click", (event) => {
    if (event.target === authDialog || event.target.closest("[data-auth-close]")) authDialog.close();
  });
  if (window.BG.chatbot) BG.chatbot.mount();
  refreshShellSettings();
  document.addEventListener("bg:data", refreshShellSettings);
  bindShell(page);
  refreshCart();
};

function footerCategoryLinks() {
  return BG.orderedCategories().map((category) => '<a href="catalogue.html?cat=' +
    encodeURIComponent(category.id) + '">' + BG.esc(category.name) + "</a>").join("");
}

function headerCategoryLinks(selected) {
  return BG.orderedCategories().map((category) =>
    navLink("catalogue.html?cat=" + encodeURIComponent(category.id), category.name, selected === category.id)
  ).join("");
}

function refreshShellSettings() {
  document.querySelectorAll("[data-company-setting]").forEach((node) => {
    const key = node.dataset.companySetting;
    node.textContent = BG.config.company[key] || "";
  });
  const categories = document.getElementById("footer-categories");
  if (categories) categories.innerHTML = footerCategoryLinks();
  const headerCategories = document.getElementById("header-categories");
  if (headerCategories) {
    const active = new URLSearchParams(location.search).get("cat");
    headerCategories.innerHTML = headerCategoryLinks(active);
  }
  const contact = document.getElementById("footer-contact-info");
  if (contact) contact.innerHTML = contactLine();
  const socials = document.getElementById("footer-social-links");
  if (socials) socials.innerHTML = Object.keys(BG.config.company.socialNetworks || {}).map((name) => {
    const url = BG.config.company.socialNetworks[name];
    return typeof url === "string" && /^https:\/\//i.test(url)
      ? '<a href="' + BG.esc(url) + '" target="_blank" rel="noopener noreferrer">' + BG.esc(name) + '</a>'
      : "";
  }).join("");
}

// Petits utilitaires de navigation et d’affichage des coordonnées du footer.
function navLink(href, label, active) {
  return '<a href="' + href + '"' + (active ? ' aria-current="page"' : "") + ">" + label + "</a>";
}

function contactLine() {
  const company = BG.config.company;
  const bits = [];
  const phone = String(company.phone || "").trim();
  const phoneDigits = phone.replace(/\D/g, "");
  const phoneHref = phoneDigits ? (phone.startsWith("+") ? "+" : "") + phoneDigits : "";
  const whatsapp = String(company.whatsapp || "").trim();
  const whatsappDigits = whatsapp.replace(/\D/g, "");
  const email = String(company.email || "").trim();
  const emailHref = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "mailto:" + email : "";

  if (phone) bits.push(footerContactItem("phone", "Téléphone", phone, phoneHref ? "tel:" + phoneHref : ""));
  if (whatsapp) bits.push(footerContactItem("whatsapp", "WhatsApp", "Écrivez-nous sur WhatsApp",
    whatsappDigits ? "https://wa.me/" + whatsappDigits : "", whatsappDigits ? "_blank" : ""));
  if (email) bits.push(footerContactItem("email", "Email", email, emailHref));
  if (company.address) bits.push(footerContactItem("location", "Adresse", company.address));
  if (company.hours) bits.push(footerContactItem("clock", "Horaires", company.hours));
  if (!phone && !whatsapp && !email && !company.address) {
    bits.push('<p class="footer-contact-empty">Pour toute question, <a href="contact.html">écrivez-nous via le formulaire de contact.</a></p>');
  }
  return '<div class="footer-contact-list">' + bits.join("") + "</div>";
}

function footerContactItem(icon, label, value, href, target) {
  const content = href
    ? '<a href="' + BG.esc(href) + '"' + (target ? ' target="' + target + '" rel="noopener noreferrer"' : "") + '>' + BG.esc(value) + "</a>"
    : "<span>" + BG.esc(value) + "</span>";
  return '<div class="footer-contact-item"><span class="footer-contact-icon" aria-hidden="true">' + BG.icon(icon) +
    '</span><div class="footer-contact-copy"><span class="footer-contact-label">' + BG.esc(label) +
    "</span>" + content + "</div></div>";
}

// Met à jour le nombre d'articles affiché dans l'icône du panier.
function refreshCart() {
  const count = BG.store.cart().reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  document.querySelectorAll("[data-cart-count]").forEach((node) => { node.textContent = String(count); });
}

// Branche les événements communs : menu mobile, recherche, ajout au panier.
function bindShell(page) {
  const toggle = document.querySelector(".nav-toggle");
  const form = document.querySelector(".search");
  const input = document.getElementById("q");
  const box = document.querySelector(".suggest");
  toggle.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    document.body.classList.remove("nav-open");
    toggle.setAttribute("aria-expanded", "false");
    box.hidden = true;
    if (BG.chatbot) BG.chatbot.close();
  });
  document.addEventListener("bg:cart", refreshCart);
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-add]");
    if (!button || button.disabled) return;
    const qtyInput = button.dataset.qtyFor ? document.querySelector(button.dataset.qtyFor) : null;
    const qty = qtyInput ? Number(qtyInput.value) : 1;
    try {
      BG.store.addToCart(button.dataset.add, qty);
      BG.toast("Produit ajouté au panier.");
    } catch (error) {
      BG.toast(error.message);
    }
  });
  input.addEventListener("input", () => {
    BG.searchQuery = input.value;
    if (page === "catalog" && typeof BG.onCatalogSearch === "function") {
      box.hidden = true;
      BG.onCatalogSearch(input.value);
      return;
    }
    showSuggest(input.value, box);
  });
  form.addEventListener("submit", (event) => {
    if (page === "catalog") {
      event.preventDefault();
      if (typeof BG.onCatalogSearch === "function") BG.onCatalogSearch(input.value);
    }
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search")) box.hidden = true;
  });
}

// Affiche les suggestions de produits pendant la saisie dans la barre de recherche.
function showSuggest(value, box) {
  const query = value.trim();
  if (BG.norm(query).length < 2 || !BG.store.cache.products.length) {
    box.hidden = true;
    return;
  }
  const found = BG.store.products().filter((product) => BG.matchesSearch(product, query)).slice(0, 6);
  const resultsUrl = "catalogue.html?q=" + encodeURIComponent(query);
  box.innerHTML = found.map((product) => '<a href="produit.html?id=' + encodeURIComponent(product.id) + '">' + BG.esc(product.name) +
    "<small>Réf. " + BG.esc(product.ref) + " · " + BG.money(BG.priceOf(product)) + "</small></a>").join("") +
    '<a class="suggest-all" href="' + resultsUrl + '">Voir tous les résultats pour « ' + BG.esc(query) + " »</a>";
  box.hidden = false;
}

// Lance la page après le chargement du stockage et affiche son mode de fonctionnement.
BG.start = function (fn) {
  const run = function () {
    BG.store.init().then(() => {
      try { BG.mountShell(); } catch (error) { console.error(error); }
      const note = document.getElementById("mode-note");
      if (note) {
        note.textContent = BG.store.mode === "firebase"
          ? "Catalogue synchronisé avec Firebase."
          : BG.store.fallbackReason
            ? "Firebase indisponible. Mode démonstration activé."
            : "Mode démonstration : les données restent dans ce navigateur.";
      }
      return BG.auth ? BG.auth.initialize().then((allowed) => allowed ? fn() : undefined) : fn();
    }).catch((error) => {
      console.error(error);
      BG.toast(error && error.message ? error.message : "Chargement impossible.");
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
};
