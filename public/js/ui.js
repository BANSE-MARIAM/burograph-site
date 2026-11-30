window.BG = window.BG || {};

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

BG.money = function (value) {
  return new Intl.NumberFormat("fr-FR").format(Math.round(Number(value) || 0)) + " FCFA";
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
  return { scolaire: "Scolaire", bureautique: "Bureautique", informatique: "Informatique" }[id] || id;
};

BG.priceOf = function (product) {
  if (typeof product.promoPrice === "number" && product.promoPrice > 0 && product.promoPrice < product.price) {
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

BG.safeSrc = function (src) {
  if (typeof src !== "string") return "";
  if (src.startsWith("data:image/") || src.startsWith("https://")) return src;
  return "";
};

BG.icon = function (name) {
  const paths = {
    search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.2-3.2"></path>',
    cart: '<circle cx="9" cy="20" r="1"></circle><circle cx="18" cy="20" r="1"></circle><path d="M3 4h2l2.2 11h10.5l2-7H7"></path>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"></path><path d="M4 5.5V19"></path>',
    desk: '<rect x="3" y="8" width="18" height="8" rx="1"></rect><path d="M7 16v3M17 16v3M8 8V6h8v2"></path>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="1"></rect><path d="M8 20h8M12 16v4"></path>',
    box: '<path d="M3 8l9-4 9 4-9 4-9-4z"></path><path d="M3 8v8l9 4 9-4V8M12 12v8"></path>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.box) + "</svg>";
};

BG.visual = function (product) {
  const src = BG.safeSrc(product.image);
  if (src) return '<img src="' + BG.esc(src) + '" alt="">';
  const icon = { scolaire: "book", bureautique: "desk", informatique: "screen" }[product.category] || "box";
  return '<span class="ph ph-' + BG.esc(product.category) + '">' + BG.icon(icon) + "</span>";
};

BG.card = function (product) {
  const stock = BG.stockMeta(product.stock);
  const price = BG.priceOf(product);
  const promo = price < product.price;
  const href = "produit.html?id=" + encodeURIComponent(product.id);
  const cut = promo ? Math.round((1 - price / product.price) * 100) : 0;
  return '<article class="card"><a class="card-visual" href="' + href + '">' + BG.visual(product) +
    (promo ? '<span class="badge-promo">−' + cut + ' %</span>' : "") + "</a><div class=\"card-body\"><p class=\"eyebrow\">" +
    BG.esc(BG.categoryLabel(product.category)) + (product.isNew ? " · Nouveau" : "") + '</p><h3><a href="' + href + '">' +
    BG.esc(product.name) + '</a></h3><p class="ref">Réf. ' + BG.esc(product.ref) + (BG.brandOf(product) ? " · " + BG.esc(BG.brandOf(product)) : "") + '</p><p class="price">' +
    (promo ? "<s>" + BG.money(product.price) + "</s>" : "") + "<strong>" + BG.money(price) + '</strong></p><p class="stock ' +
    stock.cls + '">' + BG.esc(stock.label) + '</p><button type="button" class="btn btn-small ' +
    (stock.canBuy ? "btn-navy" : "btn-ghost") + '" data-add="' + BG.esc(product.id) + '"' +
    (stock.canBuy ? "" : " disabled") + ">Ajouter</button></div></article>";
};

BG.promo = {
  get: function () { return localStorage.getItem("bg_promo") || ""; },
  set: function (value) { localStorage.setItem("bg_promo", value); }
};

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

BG.totalsHtml = function (totals) {
  return '<div class="totals"><div><span>Sous-total</span><strong>' + BG.money(totals.subtotal) + "</strong></div><div><span>Remise" +
    (totals.rate ? " (" + Math.round(totals.rate * 100) + " %)" : "") + "</span><strong>" + (totals.discount ? "−" + BG.money(totals.discount) : BG.money(0)) +
    "</strong></div><div><span>Livraison</span><strong>" + (totals.shipping ? BG.money(totals.shipping) : "Offerte") +
    '</strong></div><div><span>TVA incluse (' + Math.round(BG.config.tvaRate * 100) + " %)</span><strong>" + BG.money(totals.tva) +
    '</strong></div><div class="grand"><span>Total</span><strong>' + BG.money(totals.total) + "</strong></div></div>";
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
      image: product.image || ""
    });
  });
  if (changed) {
    const saved = next;
    queueMicrotask(() => BG.store.saveCart(saved));
  }
  return lines;
};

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
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    image.onerror = function () {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible."));
    };
    image.src = url;
  });
};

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

BG.mountShell = function () {
  const page = document.body.dataset.page || "";
  const params = new URLSearchParams(location.search);
  BG.searchQuery = params.get("q") || "";
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const current = file === "" ? "index.html" : file;

  document.getElementById("app-header").innerHTML =
    '<div class="topbar"><div class="container topbar-inner"><span>' + BG.esc(BG.config.company.delivery) + "</span><span>" +
    BG.esc(BG.config.company.hours) + "</span></div></div><header class=\"header\"><div class=\"container header-inner\">" +
    '<a class="brand" href="index.html"><img src="assets/logo-mark.jpg" alt=""><span><strong>Buro<span>Graph</span></strong><small>' +
    BG.esc(BG.config.company.tagline) + "</small></span></a>" +
    '<form class="search" role="search" action="catalogue.html" method="get"><label class="sr-only" for="q">Rechercher un produit</label>' +
    '<input id="q" name="q" type="search" placeholder="Rechercher un produit, une référence…" autocomplete="off" value="' + BG.esc(BG.searchQuery) + '">' +
    '<button type="submit">' + BG.icon("search") + "<span>Rechercher</span></button><div class=\"suggest\" hidden></div></form>" +
    '<div class="header-actions"><a href="compte.html"' + (current === "compte.html" ? ' aria-current="page"' : "") + '>Compte</a>' +
    '<a href="devis.html"' + (current === "devis.html" ? ' aria-current="page"' : "") + '>Devis</a>' +
    '<a class="cart-link" href="panier.html"' + (current === "panier.html" ? ' aria-current="page"' : "") + ">" + BG.icon("cart") +
    ' Panier <span class="badge" data-cart-count>0</span></a><a href="admin.html"' + (current === "admin.html" ? ' aria-current="page"' : "") +
    '>Admin</a></div><button class="nav-toggle" type="button" aria-expanded="false" aria-controls="menu">Menu</button></div>' +
    '<nav class="menu" id="menu" aria-label="Catégories"><div class="container menu-inner">' +
    navLink("index.html", "Accueil", current === "index.html") +
    navLink("catalogue.html?cat=scolaire", "Scolaire", params.get("cat") === "scolaire") +
    navLink("catalogue.html?cat=bureautique", "Bureautique", params.get("cat") === "bureautique") +
    navLink("catalogue.html?cat=informatique", "Informatique", params.get("cat") === "informatique") +
    navLink("catalogue.html", "Catalogue", current === "catalogue.html" && !params.get("cat")) +
    navLink("devis.html", "Demander un devis", current === "devis.html") +
    navLink("compte.html", "Mon compte", current === "compte.html") +
    navLink("admin.html", "Administration", current === "admin.html") +
    "</div></nav></header>";

  document.getElementById("app-footer").innerHTML =
    '<footer class="site-footer"><div class="container footer-grid"><div><h3>BUROGRAPH</h3><p>' + BG.esc(BG.config.company.tagline) +
    "</p><p>" + BG.esc(BG.config.company.slogan) + '</p></div><div><h3>Boutique</h3><a href="catalogue.html?cat=scolaire">Scolaire</a>' +
    '<a href="catalogue.html?cat=bureautique">Bureautique</a><a href="catalogue.html?cat=informatique">Informatique</a><a href="catalogue.html">Tout le catalogue</a></div>' +
    '<div><h3>Contact</h3><p>' + BG.esc(BG.config.company.hours) + "</p><p>" + BG.esc(BG.config.company.delivery) + "</p>" +
    contactLine() + "</div></div><div class=\"container legal\"><p>© " + new Date().getFullYear() +
    ' BUROGRAPH. Prix catalogue TTC. <span id="mode-note"></span></p></div></footer>';

  document.body.insertAdjacentHTML("beforeend", '<div id="toasts" class="toasts" aria-live="polite"></div>');
  if (window.BG.chatbot) BG.chatbot.mount();
  bindShell(page);
  refreshCart();
};

function navLink(href, label, active) {
  return '<a href="' + href + '"' + (active ? ' aria-current="page"' : "") + ">" + label + "</a>";
}

function contactLine() {
  const company = BG.config.company;
  const bits = [];
  if (company.phone) bits.push('<a href="tel:' + BG.esc(company.phone.replace(/\s/g, "")) + '">' + BG.esc(company.phone) + "</a>");
  if (company.email) bits.push('<a href="mailto:' + BG.esc(company.email) + '">' + BG.esc(company.email) + "</a>");
  if (company.address) bits.push("<p>" + BG.esc(company.address) + "</p>");
  return bits.join("");
}

function refreshCart() {
  const count = BG.store.cart().reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  document.querySelectorAll("[data-cart-count]").forEach((node) => { node.textContent = String(count); });
}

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

function showSuggest(value, box) {
  const query = BG.norm(value.trim());
  if (query.length < 2 || !BG.store.cache.products.length) {
    box.hidden = true;
    return;
  }
  const found = BG.store.products().filter((product) => BG.norm(product.name + " " + product.ref).includes(query)).slice(0, 6);
  if (!found.length) {
    box.hidden = true;
    return;
  }
  box.innerHTML = found.map((product) => '<a href="produit.html?id=' + encodeURIComponent(product.id) + '">' + BG.esc(product.name) +
    "<small>Réf. " + BG.esc(product.ref) + " · " + BG.money(BG.priceOf(product)) + "</small></a>").join("");
  box.hidden = false;
}

BG.start = function (fn) {
  const run = function () {
    try { BG.mountShell(); } catch (error) { console.error(error); }
    BG.store.init().then(() => {
      const note = document.getElementById("mode-note");
      if (note) {
        note.textContent = BG.store.mode === "firebase"
          ? "Catalogue synchronisé avec Firebase."
          : BG.store.fallbackReason
            ? "Firebase indisponible. Mode démonstration activé."
            : "Mode démonstration : les données restent dans ce navigateur.";
      }
      return fn();
    }).catch((error) => {
      console.error(error);
      BG.toast(error && error.message ? error.message : "Chargement impossible.");
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
};
