window.BG = window.BG || {};

// Crée un identifiant unique pour les éléments qui n'ont pas de référence métier.
BG.uid = function () {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
};

// Stockage principal du site : Firebase si configuré, sinon données locales dans le navigateur.
BG.store = {
  mode: "local",
  cache: { products: [], categories: [], orders: [], quotes: [], messages: [], settings: null },
  unsubs: [],
  adminUnsubs: [],
  fallbackReason: "",
  isAdmin: false,
  categoriesReady: false,

  init: function () {
    if (!this._init) this._init = this.boot();
    return this._init;
  },

  // Choisit le stockage cloud ou local au premier démarrage.
  boot: async function () {
    if (firebaseConfigured()) {
      try {
        await loadFirebase();
        firebase.initializeApp(BG.config.firebase);
        await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        initAnalytics();
        this.mode = "firebase";
        await Promise.all([this.listenProducts(false), this.listenCategories(), this.listenSettings()]);
        return;
      } catch (error) {
        console.error(error);
        this.fallbackReason = error && error.message ? error.message : "connexion impossible";
      }
    }
    this.bootLocal();
  },

  // Initialise les données du navigateur et ajoute une seule fois le nouveau produit seed.
  // Les modifications et suppressions déjà faites dans le catalogue local sont conservées.
  bootLocal: function () {
    this.mode = "local";
    const seedSnapshot = JSON.stringify(BG.seed);
    if (!localStorage.getItem("bg_products")) {
      localStorage.setItem("bg_products", JSON.stringify(BG.seed));
    }
    if (localStorage.getItem("bg_seed_snapshot") !== seedSnapshot) {
      const products = readList("bg_products");
      const renamedIds = {};
      BG.seed.forEach((seedProduct) => {
        const existing = products.find((product) => product.id === seedProduct.id) ||
          products.find((product) => product.ref && product.ref === seedProduct.ref);
        if (!existing) {
          products.push(Object.assign({}, seedProduct));
          return;
        }
        const index = products.indexOf(existing);
        if (existing.id !== seedProduct.id) renamedIds[existing.id] = seedProduct.id;
        products[index] = Object.assign({}, existing, seedProduct, {
          stock: existing.stock == null ? seedProduct.stock : existing.stock,
          sales: existing.sales == null ? seedProduct.sales : existing.sales,
          views: existing.views == null ? seedProduct.views : existing.views,
          stockHistory: existing.stockHistory || seedProduct.stockHistory
        });
      });
      localStorage.setItem("bg_products", JSON.stringify(products));
      remapLocalReferences(renamedIds);
      localStorage.setItem("bg_seed_snapshot", seedSnapshot);
    }
    this.reloadLocal();
    this.cache.categories = readList("bg_categories");
    if (!this.cache.categories.length) this.cache.categories = BG.seedCategories.map((category) => Object.assign({}, category));
    this.cache.settings = readObject("bg_settings", defaultSiteSettings());
    applySiteSettings(this.cache.settings);
    this.categoriesReady = true;
    window.addEventListener("storage", (event) => {
      if (!event.key || event.key.indexOf("bg_") !== 0) return;
      this.reloadLocal();
      document.dispatchEvent(new CustomEvent("bg:data"));
      if (event.key === "bg_messages" && window.Notification && Notification.permission === "granted") {
        try {
          new Notification("BUROGRAPH", { body: "Nouveau message client transmis par BUROBOT." });
        } catch (error) {
          console.error(error);
        }
      }
    });
  },

  // Recharge en mémoire les listes locales après un changement dans le navigateur.
  reloadLocal: function () {
    this.cache.products = readList("bg_products");
    this.cache.orders = readList("bg_orders");
    this.cache.quotes = readList("bg_quotes");
    this.cache.messages = readList("bg_messages");
    this.cache.categories = readList("bg_categories");
    if (!this.cache.categories.length) this.cache.categories = BG.seedCategories.map((category) => Object.assign({}, category));
    this.cache.settings = readObject("bg_settings", defaultSiteSettings());
    applySiteSettings(this.cache.settings);
  },

  // Écoute les changements de produits envoyés par Firebase en temps réel.
  listenProducts: function (includeInactive) {
    const db = firebase.firestore();
    if (this.productUnsub) this.productUnsub();
    const query = includeInactive ? db.collection("products") : db.collection("products").where("active", "==", true);
    return new Promise((resolve, reject) => {
      let first = true;
      const unsub = query.onSnapshot(
        (snap) => {
          this.cache.products = snap.docs.map(normalizeProduct);
          document.dispatchEvent(new CustomEvent("bg:data"));
          if (first) {
            first = false;
            if (includeInactive) {
              migrateLegacyProducts(snap.docs).then(resolve, reject);
            } else {
              resolve();
            }
          }
        },
        (error) => {
          if (first) reject(error);
          else console.error(error);
        }
      );
      this.productUnsub = unsub;
    });
  },

  listenCategories: function () {
    const db = firebase.firestore();
    return new Promise((resolve, reject) => {
      let first = true;
      const unsub = db.collection("categories").orderBy("name").onSnapshot(
        (snap) => {
          this.cache.categories = snap.docs.map((doc) => Object.assign({ id: doc.id }, doc.data()));
          this.categoriesReady = true;
          document.dispatchEvent(new CustomEvent("bg:data"));
          if (first) {
            first = false;
            resolve();
          }
        },
        (error) => {
          if (first) reject(error);
          else console.error(error);
        }
      );
      this.unsubs.push(unsub);
    });
  },

  listenSettings: function () {
    return new Promise((resolve, reject) => {
      let first = true;
      const unsub = firebase.firestore().collection("settings").doc("site").onSnapshot(
        (snap) => {
          this.cache.settings = snap.exists ? snap.data() : defaultSiteSettings();
          applySiteSettings(this.cache.settings);
          document.dispatchEvent(new CustomEvent("bg:data"));
          if (first) {
            first = false;
            resolve();
          }
        },
        (error) => {
          if (first) reject(error);
          else console.error(error);
        }
      );
      this.unsubs.push(unsub);
    });
  },

  // Écoute les commandes, devis et messages pour l'écran d'administration Firebase.
  listenAdmin: function () {
    if (this.mode !== "firebase") return Promise.resolve();
    if (this.adminReady) return this.adminReady;
    this.adminReady = new Promise((resolve, reject) => {
      const db = firebase.firestore();
      let left = 3;
      const done = () => {
        left -= 1;
        if (left <= 0) resolve();
      };
      ["orders", "quotes", "messages"].forEach((name) => {
        let first = true;
        const unsub = db.collection(name).onSnapshot(
          (snap) => {
            const rows = snap.docs.map((doc) => Object.assign({ id: doc.id }, doc.data()));
            const previous = this.cache[name] ? this.cache[name].length : 0;
            this.cache[name] = rows;
            if (first && name === "messages") {
              migrateLegacyMessages(snap.docs).catch((error) => console.error("Migration des anciens messages impossible.", error));
            }
            if (first && name === "quotes") {
              removeLegacyQuoteLogos(snap.docs).catch((error) => console.error("Nettoyage des anciens logos de devis impossible.", error));
            }
            if (!first && name === "messages" && rows.length > previous && window.Notification && Notification.permission === "granted") {
              try {
                new Notification("BUROGRAPH", { body: "Nouveau message client transmis par BUROBOT." });
              } catch (error) {
                console.error(error);
              }
            }
            document.dispatchEvent(new CustomEvent("bg:data"));
            if (first) {
              first = false;
              done();
            }
          },
          (error) => {
            console.error(error);
            if (first) {
              first = false;
              reject(error);
            }
          }
        );
        this.adminUnsubs.push(unsub);
      });
    });
    return this.adminReady;
  },

  // Importe les données de départ dans Firebase uniquement si la boutique est vide.
  seedIfEmpty: async function () {
    if (this.mode !== "firebase") return;
    const db = firebase.firestore();
    const products = await db.collection("products").limit(1).get();
    if (products.empty) await this.importSeed();

    const categories = await db.collection("categories").limit(1).get();
    if (categories.empty) {
      const batch = db.batch();
      BG.seedCategories.forEach((category) => {
        batch.set(db.collection("categories").doc(category.id), {
          name: category.name,
          createdAt: new Date().toISOString()
        });
      });
      await batch.commit();
    }

    const settings = await db.collection("settings").doc("site").get();
    if (!settings.exists) await db.collection("settings").doc("site").set(defaultSiteSettings());
  },

  // Importe le catalogue de départ uniquement dans une collection produits vide.
  importSeed: async function () {
    if (this.mode === "firebase") {
      const db = firebase.firestore();
      const batch = db.batch();
      BG.seed.forEach((product) => {
        batch.set(db.collection("products").doc(product.id), serializeProduct(product));
      });
      await batch.commit();
      return;
    }
    this.cache.products = BG.seed.map((product) => Object.assign({}, product));
    this.persist("bg_products", this.cache.products);
  },

  // Accès aux produits et aux listes utilisées par l'interface.
  products: function () {
    return this.cache.products.filter((item) => this.isAdmin || item.active !== false);
  },

  product: function (id) {
    return this.cache.products.find((item) => item.id === id && (this.isAdmin || item.active !== false)) || null;
  },

  categories: function () {
    return this.categoriesReady ? this.cache.categories.slice() : BG.seedCategories.slice();
  },

  saveCategory: async function (category) {
    const id = category.id || slugify(category.name);
    if (!id) throw new Error("Le nom de la catégorie doit contenir des lettres ou des chiffres.");
    const data = { name: String(category.name || "").trim(), updatedAt: new Date().toISOString() };
    if (!data.name) throw new Error("Le nom de la catégorie est obligatoire.");
    if (this.mode === "firebase") {
      const ref = firebase.firestore().collection("categories").doc(id);
      const existing = await ref.get();
      data.createdAt = existing.exists ? existing.data().createdAt : new Date().toISOString();
      await ref.set(data);
    } else {
      const index = this.cache.categories.findIndex((item) => item.id === id);
      const saved = Object.assign({ id: id }, this.cache.categories[index] || {}, data);
      if (index >= 0) this.cache.categories[index] = saved;
      else this.cache.categories.push(saved);
      this.persist("bg_categories", this.cache.categories);
    }
    return id;
  },

  deleteCategory: async function (id) {
    if (this.cache.products.some((product) => product.category === id)) {
      throw new Error("Cette catégorie est utilisée par des produits. Modifie leur catégorie avant de la supprimer.");
    }
    if (this.mode === "firebase") {
      await firebase.firestore().collection("categories").doc(id).delete();
    } else {
      this.cache.categories = this.cache.categories.filter((item) => item.id !== id);
      this.persist("bg_categories", this.cache.categories);
    }
  },

  settings: function () {
    return Object.assign(defaultSiteSettings(), this.cache.settings || {});
  },

  saveSettings: async function (settings) {
    const data = Object.assign(defaultSiteSettings(), settings, { updatedAt: new Date().toISOString() });
    if (this.mode === "firebase") {
      await firebase.firestore().collection("settings").doc("site").set(data);
    } else {
      this.cache.settings = data;
      applySiteSettings(data);
      this.persist("bg_settings", data);
    }
  },

  orders: function () {
    return this.cache.orders.slice().sort(byDate);
  },

  quotes: function () {
    return this.cache.quotes.slice().sort(byDate);
  },

  messages: function () {
    return this.cache.messages.slice().sort(byDate);
  },

  // Gestion du panier sauvegardé dans le navigateur.
  cart: function () {
    return readList("bg_cart");
  },

  saveCart: function (items) {
    localStorage.setItem("bg_cart", JSON.stringify(items));
    document.dispatchEvent(new CustomEvent("bg:cart"));
  },

  addToCart: function (id, qty) {
    qty = Math.round(Number(qty) || 1);
    if (qty < 1) qty = 1;
    const product = this.product(id);
    if (!product) throw new Error("Produit introuvable.");
    if (product.stock <= 0) throw new Error("Rupture de stock.");
    const cart = this.cart();
    const line = cart.find((item) => item.id === id);
    const next = (line ? line.qty : 0) + qty;
    if (next > product.stock) throw new Error("Stock disponible : " + product.stock + ".");
    if (line) line.qty = next;
    else cart.push({ id: id, qty: next });
    this.saveCart(cart);
  },

  setQty: function (id, qty) {
    const product = this.product(id);
    if (!product) throw new Error("Produit introuvable.");
    qty = Math.round(Number(qty) || 0);
    const cart = this.cart().filter((item) => item.id !== id);
    if (qty <= 0) {
      this.saveCart(cart);
      return;
    }
    if (product.stock <= 0) throw new Error("Rupture de stock.");
    if (qty > product.stock) throw new Error("Stock disponible : " + product.stock + ".");
    cart.push({ id: id, qty: qty });
    this.saveCart(cart);
  },

  remove: function (id) {
    this.saveCart(this.cart().filter((item) => item.id !== id));
  },

  // Met à jour les statistiques et les informations d'un produit.
  bumpView: async function (id) {
    const key = "bg_view_" + id;
    if (sessionStorage.getItem(key)) return;
    if (!this.product(id)) return;
    sessionStorage.setItem(key, "1");
    // Les statistiques de consultation ne modifient pas les produits publics dans Firestore.
  },

  saveProduct: async function (product) {
    if (!product || typeof product !== "object") throw new Error("Les données du produit sont invalides.");
    const id = product.id;
    if (typeof id !== "string" || !id.trim()) throw new Error("Le produit doit avoir un identifiant valide.");
    const existing = this.product(id);
    if (existing && productImageUrls(existing).some((url) =>
      isCloudinaryUrl(url) && !productImageUrls(product).includes(url)) && !BG.config.cloudinary.workerUrl) {
      throw new Error("Configure la Cloudflare Worker avant de remplacer ou retirer une image Cloudinary.");
    }
    const copy = serializeProduct(product, existing);
    console.info("[image-flow] serializeProduct result", copy);
    if (this.mode === "firebase") {
      console.info("[image-flow] Firestore set(copy)", copy);
      await firebase.firestore().collection("products").doc(id).set(copy);
      if (existing) {
        const failures = await deleteRemovedCloudinaryImages(productImageUrls(existing), productImageUrls(product));
        if (failures.length) throw new Error("Produit enregistré, mais des anciennes images Cloudinary n'ont pas pu être supprimées : " + failures.join(", "));
      }
      return;
    }
    const index = this.cache.products.findIndex((item) => item.id === id);
    copy.id = id;
    if (index >= 0) this.cache.products[index] = copy;
    else this.cache.products.push(copy);
    this.persist("bg_products", this.cache.products);
  },

  deleteProduct: async function (id) {
    const product = this.product(id);
    const imageUrls = product ? productImageUrls(product) : [];
    if (imageUrls.some(isCloudinaryUrl) && !BG.config.cloudinary.workerUrl) {
      throw new Error("Configure la Cloudflare Worker avant de supprimer un produit qui possède des images Cloudinary.");
    }
    if (this.mode === "firebase") {
      await firebase.firestore().collection("products").doc(id).delete();
    } else {
      this.cache.products = this.cache.products.filter((item) => item.id !== id);
      this.persist("bg_products", this.cache.products);
    }
    this.remove(id);
    if (product) {
      const failures = await deleteRemovedCloudinaryImages(imageUrls);
      if (failures.length) throw new Error("Produit supprimé, mais une ou plusieurs images Cloudinary n'ont pas pu être supprimées : " + failures.join(", "));
    }
  },

  // Numérotation automatique des devis et commandes.
  nextNumber: async function (prefix) {
    const year = new Date().getFullYear();
    const field = prefix + "-" + year;
    const unique = BG.uid().replace(/[^a-z0-9]/gi, "").slice(-8).toUpperCase();
    return field + "-" + unique;
  },

  createQuote: async function (quote) {
    const user = await requireVerifiedCustomer();
    quote.number = quote.number || await this.nextNumber("PF");
    quote.createdAt = quote.createdAt || new Date().toISOString();
    quote.userId = user.uid;
    quote.customer.email = user.email;
    if (this.mode === "firebase") {
      await firebase.firestore().collection("quotes").doc(quote.number).set(quote);
      return quote;
    }
    throw new Error("Les devis nécessitent une connexion Firebase.");
  },

  sendQuoteByEmail: async function (number) {
    const user = await requireVerifiedCustomer();
    if (this.mode !== "firebase") throw new Error("L’envoi des devis nécessite une connexion Firebase.");
    if (!/^PF-\d{4}-[A-Z0-9]{8}$/i.test(String(number || ""))) {
      throw new Error("La référence du devis est invalide.");
    }
    if (!BG.config.cloudinary.workerUrl) throw new Error("Le service d’envoi des devis n’est pas configuré.");
    const token = await user.getIdToken();
    const response = await fetchWithNetworkRetry(BG.config.cloudinary.workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ action: "send-quote-email", quoteNumber: number })
    }, "le service d’envoi e-mail");
    await readJsonResponse(response, "L’envoi du devis par e-mail a échoué.");
    return true;
  },

  // Enregistre une commande du client connecté sans autoriser la modification du stock public.
  placeOrder: async function (draft) {
    await requireVerifiedCustomer();
    if (this.mode === "firebase") return this.placeOrderCloud(draft);
    throw new Error("Les commandes nécessitent une connexion Firebase.");
  },

  placeOrderCloud: async function (draft) {
    const user = await requireVerifiedCustomer();
    const db = firebase.firestore();
    const number = await this.nextNumber("CMD");
    for (const line of draft.items) {
      const product = this.product(line.id);
      if (!product || product.stock < line.qty) throw new Error(line.name + " : stock insuffisant.");
    }
    draft.number = number;
    draft.createdAt = new Date().toISOString();
    draft.status = "nouvelle";
    draft.stockRestored = false;
    draft.userId = user.uid;
    draft.customer.email = user.email;
    await db.collection("orders").doc(number).set(draft);
    this.saveCart([]);
    return draft;
  },

  getCustomerProfile: async function (uid) {
    const user = await requireVerifiedCustomer();
    if (user.uid !== uid) throw new Error("Accès au profil refusé.");
    const doc = await firebase.firestore().collection("users").doc(uid).get();
    if (!doc.exists) throw new Error("Profil client introuvable. Déconnecte-toi puis reconnecte-toi.");
    return Object.assign({ uid: uid }, doc.data());
  },

  updateCustomerProfile: async function (uid, profile) {
    const user = await requireVerifiedCustomer();
    if (user.uid !== uid) throw new Error("Modification du profil refusée.");
    await firebase.firestore().collection("users").doc(uid).update({
      firstName: String(profile.firstName || "").trim().slice(0, 80),
      lastName: String(profile.lastName || "").trim().slice(0, 80),
      phone: String(profile.phone || "").trim().slice(0, 40),
      email: user.email,
      emailVerified: true,
      lastLogin: new Date().toISOString()
    });
  },

  getCustomerRecords: async function (uid) {
    const user = await requireVerifiedCustomer();
    if (user.uid !== uid) throw new Error("Accès à cet historique refusé.");
    const db = firebase.firestore();
    const [orders, quotes] = await Promise.all([
      db.collection("orders").where("userId", "==", uid).get(),
      db.collection("quotes").where("userId", "==", uid).get()
    ]);
    return {
      orders: orders.docs.map((doc) => Object.assign({ id: doc.id }, doc.data())).sort(byDate),
      quotes: quotes.docs.map((doc) => Object.assign({ id: doc.id }, doc.data())).sort(byDate)
    };
  },

  getCustomerQuote: async function (number) {
    const user = await requireVerifiedCustomer();
    const doc = await firebase.firestore().collection("quotes").doc(number).get();
    if (!doc.exists || doc.data().userId !== user.uid) throw new Error("Ce devis est introuvable dans votre compte.");
    return Object.assign({ id: doc.id }, doc.data());
  },

  // Actions de suivi des commandes : changement de statut et restauration du stock.
  updateOrder: async function (number, patch) {
    if (this.mode === "firebase") {
      await firebase.firestore().collection("orders").doc(number).set(patch, { merge: true });
      return;
    }
    const order = this.cache.orders.find((item) => item.number === number);
    if (!order) return;
    Object.assign(order, patch);
    this.persist("bg_orders", this.cache.orders);
  },

  restoreStock: async function (number) {
    const order = this.orders().find((item) => item.number === number);
    if (!order || order.stockRestored) return;
    const now = new Date().toISOString();
    for (const line of order.items) {
      const product = this.product(line.id);
      if (!product) continue;
      const stock = product.stock + line.qty;
      const history = (product.stockHistory || []).concat([{ t: now, stock: stock }]).slice(-12);
      await this.saveProduct(Object.assign({}, product, {
        stock: stock,
        sales: Math.max(0, (product.sales || 0) - line.qty),
        stockHistory: history
      }));
    }
    await this.updateOrder(number, { stockRestored: true, status: "annulee" });
  },

  // Enregistre les messages envoyés par le chatbot et leur statut de traitement.
  addMessage: async function (text) {
    const details = typeof text === "string" ? { message: text, subject: "Message BUROBOT" } : (text || {});
    const firstName = String(details.firstName || "").trim().slice(0, 80);
    const lastName = String(details.lastName || "").trim().slice(0, 80);
    const message = {
      name: String(details.name || [firstName, lastName].filter(Boolean).join(" ")).trim().slice(0, 120),
      firstName: firstName,
      lastName: lastName,
      phone: String(details.phone || "").trim().slice(0, 40),
      email: String(details.email || "").trim().slice(0, 160),
      subject: String(details.subject || "Message").trim().slice(0, 160),
      message: String(details.message || details.text || "").trim().slice(0, 2000),
      createdAt: new Date().toISOString(),
      status: "new",
      source: String(details.source || "contact").slice(0, 40)
    };
    if (!message.message) throw new Error("Le message ne peut pas être vide.");
    if (this.mode === "firebase") {
      const ref = await firebase.firestore().collection("messages").add(message);
      message.id = ref.id;
      return message;
    }
    message.id = BG.uid();
    this.cache.messages.unshift(message);
    this.persist("bg_messages", this.cache.messages);
    return message;
  },

  updateMessage: async function (id, patch) {
    if (this.mode === "firebase") {
      await firebase.firestore().collection("messages").doc(id).set(patch, { merge: true });
      return;
    }
    const message = this.cache.messages.find((item) => item.id === id);
    if (!message) return;
    Object.assign(message, patch);
    this.persist("bg_messages", this.cache.messages);
  },

  deleteMessage: async function (id) {
    if (this.mode === "firebase") {
      await firebase.firestore().collection("messages").doc(id).delete();
      return;
    }
    this.cache.messages = this.cache.messages.filter((message) => message.id !== id);
    this.persist("bg_messages", this.cache.messages);
  },

  updateStatus: async function (type, id, status) {
    const collection = type === "order" ? "orders" : type === "quote" ? "quotes" : "";
    if (!collection) throw new Error("Type de document inconnu.");
    if (this.mode === "firebase") {
      await firebase.firestore().collection(collection).doc(id).set({ status: status }, { merge: true });
      return;
    }
    const row = this.cache[collection].find((item) => item.id === id || item.number === id);
    if (!row) return;
    row.status = status;
    this.persist(collection === "orders" ? "bg_orders" : "bg_quotes", this.cache[collection]);
  },

  // Compresse puis envoie une image avec une signature Cloudinary délivrée côté Worker.
  uploadImage: async function (file, productId) {
    if (this.mode !== "firebase" || !this.isAdmin) throw new Error("Connecte-toi comme administrateur pour envoyer une image.");
    if (!BG.config.cloudinary.cloudName || !BG.config.cloudinary.workerUrl) {
      throw new Error("Configure le cloud name et l’URL de la Cloudflare Worker dans config.js.");
    }
    const blob = await BG.compressImage(file, 1200, 0.82);
    const user = firebase.auth().currentUser;
    if (!user) throw new Error("La session administrateur a expiré. Reconnecte-toi.");
    const token = await user.getIdToken();
    const signatureResponse = await fetch(BG.config.cloudinary.workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({ action: "sign-upload", productId: productId })
    });
    const signatureData = await readJsonResponse(signatureResponse, "Signature Cloudinary refusée.");
    const form = new FormData();
    form.append("file", blob, "product.jpg");
    form.append("api_key", signatureData.apiKey);
    form.append("timestamp", String(signatureData.timestamp));
    form.append("public_id", signatureData.publicId);
    form.append("signature", signatureData.signature);
    const uploadUrl = "https://api.cloudinary.com/v1_1/" +
      encodeURIComponent(BG.config.cloudinary.cloudName) + "/image/upload";
    let uploadResponse = await fetch(uploadUrl, { method: "POST", body: form });
    let uploaded;
    try {
      uploaded = await readJsonResponse(uploadResponse, "L’envoi de l’image à Cloudinary a échoué.");
    } catch (error) {
      const fallbackSignature = signatureData.signatureFallback;
      if (uploadResponse.status !== 401 || !/invalid signature/i.test(error.message) ||
          !fallbackSignature || fallbackSignature.algorithm !== "sha1" ||
          typeof fallbackSignature.signature !== "string") {
        throw error;
      }
      form.set("signature", fallbackSignature.signature);
      uploadResponse = await fetch(uploadUrl, { method: "POST", body: form });
      uploaded = await readJsonResponse(uploadResponse, "L’envoi de l’image à Cloudinary a échoué.");
    }
    const secureUrl = uploaded && uploaded.secure_url;
    const expectedPrefix = "https://res.cloudinary.com/" + BG.config.cloudinary.cloudName + "/";
    if (typeof secureUrl !== "string" || !secureUrl.startsWith(expectedPrefix)) {
      throw new Error("Cloudinary n’a pas retourné de secure_url valide pour le cloud configuré.");
    }
    return secureUrl;
  },

  deleteCloudinaryImage: async function (imageUrl) {
    if (!BG.config.cloudinary.workerUrl) throw new Error("Configure l’URL de la Cloudflare Worker avant de supprimer des images.");
    const user = firebase.auth().currentUser;
    if (!user) throw new Error("La session administrateur a expiré. Reconnecte-toi.");
    const response = await fetch(BG.config.cloudinary.workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + await user.getIdToken() },
      body: JSON.stringify({ action: "delete-image", imageUrl: imageUrl })
    });
    await readJsonResponse(response, "La suppression Cloudinary a échoué.");
  },

  // Vérifie le rôle dans users/{uid}, puis crée le premier document uniquement pour l'e-mail autorisé.
  checkAdminAccess: async function (user) {
    if (this.mode !== "firebase" || !user) return false;
    const ref = firebase.firestore().collection("users").doc(user.uid);
    const doc = await ref.get();
    if (doc.exists) return doc.data().role === "admin";

    const allowedEmail = String(BG.config.adminEmail || "").trim().toLowerCase();
    if (!allowedEmail || String(user.email || "").trim().toLowerCase() !== allowedEmail) return false;
    if (!user.emailVerified) {
      try {
        await user.sendEmailVerification();
      } catch (error) {
        console.error("Impossible d'envoyer le courriel de vérification à l'administratrice.", error);
        throw new Error("Impossible d’envoyer le courriel de vérification. Vérifie les réglages Firebase Authentication.");
      }
      throw new Error("Un lien de vérification a été envoyé à " + allowedEmail + ". Vérifie l’adresse puis reconnecte-toi.");
    }

    await user.getIdToken(true);
    try {
      await ref.set({ role: "admin", createdAt: new Date().toISOString() });
    } catch (error) {
      const current = await ref.get();
      if (current.exists && current.data().role === "admin") return true;
      throw error;
    }
    return true;
  },

  activateAdmin: async function (user) {
    if (!(await this.checkAdminAccess(user))) throw new Error("Ce compte n’a pas le rôle administrateur.");
    this.isAdmin = true;
    await this.listenProducts(true);
  },

  // Connexion Firebase uniquement : aucun compte de démonstration local ne peut ouvrir l’admin.
  watchAuth: function (callback) {
    if (this.mode === "firebase" && window.firebase) {
      return firebase.auth().onAuthStateChanged(callback);
    }
    callback(null);
    return function () {};
  },

  login: async function (email, password) {
    email = String(email || "").trim();
    if (this.mode !== "firebase") throw new Error("Firebase n’est pas disponible. L’administration reste verrouillée.");
    try {
      await firebase.auth().signInWithEmailAndPassword(email, password);
    } catch (error) {
      const known = {
        "auth/invalid-credential": "Identifiants incorrects.",
        "auth/wrong-password": "Identifiants incorrects.",
        "auth/user-not-found": "Identifiants incorrects.",
        "auth/invalid-email": "Adresse e-mail invalide.",
        "auth/too-many-requests": "Trop de tentatives. Réessayez plus tard."
      };
      throw new Error(known[error.code] || "Connexion impossible.");
    }
  },

  logout: async function () {
    if (this.mode === "firebase" && window.firebase) {
      this.isAdmin = false;
      this.adminUnsubs.forEach((unsub) => unsub());
      this.adminUnsubs = [];
      this.adminReady = null;
      this.cache.orders = [];
      this.cache.quotes = [];
      this.cache.messages = [];
      await firebase.auth().signOut();
      try {
        await this.listenProducts(false);
      } catch (error) {
        console.error("Impossible de recharger les produits publics après la déconnexion.", error);
      }
      return;
    }
    this.isAdmin = false;
  },

  // Sauvegarde une liste locale et prévient les autres composants de l'interface.
  persist: function (key, value) {
    localStorage.setItem(key, JSON.stringify(value));
    document.dispatchEvent(new CustomEvent("bg:data"));
  }
};

// Lit une liste JSON du navigateur sans faire planter le chargement si elle est invalide.
function readList(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function readObject(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value && typeof value === "object" ? value : fallback;
  } catch (error) {
    console.error("Données locales illisibles :", key, error);
    return fallback;
  }
}

// Convertit les anciens produits et le nouveau schéma Firestore en un modèle commun.
function normalizeProduct(doc) {
  const data = doc.data();
  const normalizedImages = productImageUrls(data);
  const imageUrl = normalizedImages[0] || "";
  const basePrice = Number(data.price);
  const validPromoPrice = Number(data.promoPrice) > 0 && Number(data.promoPrice) < basePrice;
  const hasPromotionFlag = Object.prototype.hasOwnProperty.call(data, "promotion");
  const isPromotion = hasPromotionFlag ? data.promotion === true : validPromoPrice;
  const oldPrice = isPromotion
    ? (Number(data.oldPrice) > 0 ? Number(data.oldPrice) : basePrice)
    : null;
  const promoPrice = isPromotion
    ? (validPromoPrice
      ? Number(data.promoPrice)
      : Number(data.discountPercent) > 0 && Number(data.discountPercent) < 100
        ? Math.round(oldPrice * (1 - Number(data.discountPercent) / 100))
        : null)
    : null;
  const promotion = !!promoPrice && promoPrice > 0 && promoPrice < oldPrice;
  return Object.assign({}, data, {
    id: doc.id,
    imageUrl: imageUrl,
    imageUrls: Array.from(new Set(normalizedImages)),
    active: data.active !== false,
    promotion: promotion,
    oldPrice: promotion ? oldPrice : null,
    promoPrice: promotion ? promoPrice : null,
    discountPercent: promotion ? Math.round((1 - promoPrice / oldPrice) * 100) : 0
  });
}

async function migrateLegacyProducts(documents) {
  const updates = documents.filter((doc) => {
    const data = doc.data();
    const normalized = normalizeProduct(doc);
    return !Object.prototype.hasOwnProperty.call(data, "active") ||
      typeof data.active !== "boolean" ||
      !Object.prototype.hasOwnProperty.call(data, "imageUrl") ||
      !Array.isArray(data.imageUrls) ||
      data.imageUrl !== normalized.imageUrl ||
      JSON.stringify(data.imageUrls) !== JSON.stringify(normalized.imageUrls) ||
      data.promotion !== normalized.promotion ||
      data.oldPrice !== normalized.oldPrice ||
      data.promoPrice !== normalized.promoPrice ||
      data.discountPercent !== normalized.discountPercent ||
      Object.prototype.hasOwnProperty.call(data, "image") ||
      Object.prototype.hasOwnProperty.call(data, "images");
  });
  for (let offset = 0; offset < updates.length; offset += 450) {
    const batch = firebase.firestore().batch();
    updates.slice(offset, offset + 450).forEach((doc) => {
      batch.set(doc.ref, serializeProduct(normalizeProduct(doc)));
    });
    await batch.commit();
  }
}

// N'enregistre que des URL d'images, jamais les fichiers ni les chaînes base64.
function serializeProduct(product, existing) {
  if (!product || typeof product !== "object") throw new Error("Les données du produit sont invalides.");
  const imageCandidates = [product.imageUrl, product.image, product.imageUrls, product.images]
    .reduce((values, field) => values.concat(BG.productImageValues(field)), [])
    .filter(Boolean);
  if (imageCandidates.some((url) => !isPersistableImageUrl(url))) {
    throw new Error("Les images du produit doivent être des URL Cloudinary ou des chemins d’images du site.");
  }
  const urls = productImageUrls(product);
  const now = new Date().toISOString();
  const data = Object.assign({}, product, {
    imageUrl: urls[0] || "",
    imageUrls: urls,
    active: product.active !== false,
    createdAt: product.createdAt || (existing && existing.createdAt) || now,
    updatedAt: now
  });
  delete data.id;
  delete data.image;
  delete data.images;
  return data;
}

function productImageUrls(product) {
  if (!product || typeof product !== "object") return [];
  return BG.productImages(product).filter(isPersistableImageUrl);
}

function isPersistableImageUrl(url) {
  return typeof url === "string" && (url.startsWith("https://") || /^assets\/[^/\\]+$/.test(url));
}

async function migrateLegacyMessages(documents) {
  const legacy = documents.filter((doc) => {
    const data = doc.data();
    return typeof data.text === "string" || !Object.prototype.hasOwnProperty.call(data, "message");
  });
  await Promise.all(legacy.map((doc) => {
    const data = doc.data();
    return doc.ref.update({
      name: String(data.name || "").slice(0, 120),
      phone: String(data.phone || "").slice(0, 40),
      email: String(data.email || "").slice(0, 160),
      subject: String(data.subject || "Message").slice(0, 160),
      message: String(data.message || data.text || "").slice(0, 2000),
      createdAt: typeof data.createdAt === "string" ? data.createdAt : new Date().toISOString(),
      status: data.status || "new",
      source: String(data.source || "contact").slice(0, 40),
      text: firebase.firestore.FieldValue.delete()
    });
  }));
}

async function removeLegacyQuoteLogos(documents) {
  const legacy = documents.filter((doc) => {
    const customer = doc.data().customer || {};
    return typeof customer.logo === "string" && customer.logo.startsWith("data:image/");
  });
  const removeField = firebase.firestore.FieldValue.delete();
  await Promise.all(legacy.map((doc) => doc.ref.update({ "customer.logo": removeField })));
}

function isCloudinaryUrl(url) {
  return typeof url === "string" && /^https:\/\/res\.cloudinary\.com\//i.test(url);
}

async function deleteRemovedCloudinaryImages(oldUrls, newUrls) {
  const removed = oldUrls.filter((url) => isCloudinaryUrl(url) && !newUrls.includes(url));
  const failures = [];
  for (const url of removed) {
    try {
      await BG.store.deleteCloudinaryImage(url);
    } catch (error) {
      failures.push(error.message || url);
    }
  }
  return failures;
}

async function readJsonResponse(response, fallback) {
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error(fallback + " Réponse serveur illisible.");
  }
  if (!response.ok) {
    const detail = responseErrorMessage(result);
    throw new Error((detail || fallback) + " (HTTP " + response.status + ").");
  }
  return result;
}

async function fetchWithNetworkRetry(url, options, service) {
  let attempts = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    attempts += 1;
    try {
      return await fetch(url, options);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (attempt < 2 && navigator.onLine !== false) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      break;
    }
  }
  const hint = location.protocol === "file:"
    ? "Ouvre BUROGRAPH via https://buro-graph.web.app ou un serveur local HTTP, pas directement en file://."
    : navigator.onLine === false
      ? "Le navigateur est hors connexion. Reconnecte-toi puis réessaie."
      : "Vérifie la connexion Internet ou un éventuel blocage réseau, puis réessaie.";
  throw new Error("Impossible de joindre " + service + " après " + attempts +
    (attempts > 1 ? " tentatives. " : " tentative. ") + hint);
}

function responseErrorMessage(result) {
  const error = result && result.error;
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object") {
    if (typeof error.message === "string" && error.message.trim()) return error.message;
    return JSON.stringify(error);
  }
  return result && typeof result.message === "string" ? result.message : "";
}

function defaultSiteSettings() {
  const company = Object.assign({}, BG.config.company);
  return {
    company: company,
    whatsapp: company.whatsapp || "",
    contactEmail: company.email || "",
    address: company.address || "",
    socialNetworks: Object.assign({}, company.socialNetworks || {}),
    shippingFee: BG.config.shippingFee,
    freeShippingFrom: BG.config.freeShippingFrom,
    currency: BG.config.currency || "FCFA"
  };
}

function applySiteSettings(settings) {
  const company = Object.assign({}, BG.config.company, settings.company || {});
  company.phone = company.phone || settings.phone || "";
  company.whatsapp = settings.whatsapp || company.whatsapp || "";
  company.email = settings.contactEmail || company.email || "";
  company.address = settings.address || company.address || "";
  company.socialNetworks = Object.assign({}, company.socialNetworks || {}, settings.socialNetworks || {});
  BG.config.company = company;
  BG.config.shippingFee = Number(settings.shippingFee) || 0;
  BG.config.freeShippingFrom = Number(settings.freeShippingFrom) || 0;
  BG.config.currency = settings.currency || "FCFA";
}

function slugify(value) {
  return String(value || "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

// Trie les devis et commandes du plus récent au plus ancien.
// Met à jour les références locales si un produit garde sa référence mais change d'identifiant.
function remapLocalReferences(renamedIds) {
  const remap = (id) => renamedIds[id] || id;
  const cart = readList("bg_cart").map((line) => Object.assign({}, line, { id: remap(line.id) }));
  localStorage.setItem("bg_cart", JSON.stringify(cart));
  const orders = readList("bg_orders").map((order) => Object.assign({}, order, {
    items: Array.isArray(order.items) ? order.items.map((line) => Object.assign({}, line, { id: remap(line.id) })) : order.items
  }));
  localStorage.setItem("bg_orders", JSON.stringify(orders));
}

function byDate(a, b) {
  return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
}

async function requireVerifiedCustomer() {
  if (BG.store.mode !== "firebase" || !window.firebase || !firebase.auth) {
    throw new Error("Connecte-toi avec une adresse email vérifiée pour continuer.");
  }
  const user = firebase.auth().currentUser;
  if (!user) throw new Error("Connecte-toi pour continuer.");
  await user.reload();
  const current = firebase.auth().currentUser;
  if (!current || !current.emailVerified) {
    throw new Error("Veuillez vérifier votre adresse email avant de continuer.");
  }
  await current.getIdToken(true);
  return current;
}

// Vérifie si les clés minimales de Firebase sont présentes dans config.js.
function firebaseConfigured() {
  const firebaseConfig = BG.config.firebase;
  return ["apiKey", "authDomain", "projectId", "appId"].every((key) => String(firebaseConfig[key] || "").trim());
}

// Charge un script Firebase dans la page et signale les erreurs de chargement.
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="' + src + '"]');
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = function () {
      reject(new Error("Impossible de charger Firebase."));
    };
    document.head.appendChild(script);
  });
}

// Charge les modules Firebase utilisés par la boutique.
async function loadFirebase() {
  const base = "https://www.gstatic.com/firebasejs/10.14.1/";
  const files = [
    "firebase-app-compat.js",
    "firebase-auth-compat.js",
    "firebase-firestore-compat.js"
  ];
  for (const file of files) await loadScript(base + file);
  if (BG.config.firebase.measurementId) {
    try {
      await loadScript(base + "firebase-analytics-compat.js");
    } catch (error) {
      console.error("Impossible de charger Firebase Analytics.", error);
    }
  }
}

// Active Google Analytics sans empêcher la boutique de fonctionner si Analytics est indisponible.
function initAnalytics() {
  if (!BG.config.firebase.measurementId || !firebase.analytics) return;
  try {
    firebase.analytics();
  } catch (error) {
    console.error("Impossible d'initialiser Firebase Analytics.", error);
  }
}
