window.BG = window.BG || {};

BG.uid = function () {
  if (window.crypto && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
};

BG.store = {
  mode: "local",
  cache: { products: [], orders: [], quotes: [], messages: [] },
  unsubs: [],
  fallbackReason: "",

  init: function () {
    if (!this._init) this._init = this.boot();
    return this._init;
  },

  boot: async function () {
    if (firebaseConfigured()) {
      try {
        await loadFirebase();
        firebase.initializeApp(BG.config.firebase);
        this.mode = "firebase";
        await this.listenProducts();
        return;
      } catch (error) {
        console.error(error);
        this.fallbackReason = error && error.message ? error.message : "connexion impossible";
      }
    }
    this.bootLocal();
  },

  bootLocal: function () {
    this.mode = "local";
    if (!localStorage.getItem("bg_products")) {
      localStorage.setItem("bg_products", JSON.stringify(BG.seed));
    }
    this.reloadLocal();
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

  reloadLocal: function () {
    this.cache.products = readList("bg_products");
    this.cache.orders = readList("bg_orders");
    this.cache.quotes = readList("bg_quotes");
    this.cache.messages = readList("bg_messages");
  },

  listenProducts: function () {
    const db = firebase.firestore();
    return new Promise((resolve, reject) => {
      let first = true;
      const unsub = db.collection("products").onSnapshot(
        (snap) => {
          this.cache.products = snap.docs.map((doc) => Object.assign({ id: doc.id }, doc.data()));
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

  listenAdmin: function () {
    if (this.mode !== "firebase") return Promise.resolve();
    if (this.adminReady) return this.adminReady;
    this.adminReady = new Promise((resolve) => {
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
              done();
            }
          }
        );
        this.unsubs.push(unsub);
      });
    });
    return this.adminReady;
  },

  seedIfEmpty: async function () {
    if (this.mode !== "firebase") return;
    const db = firebase.firestore();
    const flag = await db.collection("meta").doc("seeded").get();
    if (flag.exists) return;
    const snap = await db.collection("products").limit(1).get();
    if (!snap.empty) {
      await db.collection("meta").doc("seeded").set({ at: new Date().toISOString() });
      return;
    }
    await this.importSeed();
    await db.collection("meta").doc("seeded").set({ at: new Date().toISOString() });
  },

  importSeed: async function () {
    if (this.mode === "firebase") {
      const db = firebase.firestore();
      const batch = db.batch();
      BG.seed.forEach((product) => {
        const copy = Object.assign({}, product);
        const id = copy.id;
        delete copy.id;
        batch.set(db.collection("products").doc(id), copy);
      });
      await batch.commit();
      return;
    }
    this.cache.products = BG.seed.map((product) => Object.assign({}, product));
    this.persist("bg_products", this.cache.products);
  },

  products: function () {
    return this.cache.products.slice();
  },

  product: function (id) {
    return this.cache.products.find((item) => item.id === id) || null;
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

  bumpView: async function (id) {
    const key = "bg_view_" + id;
    if (sessionStorage.getItem(key)) return;
    const product = this.product(id);
    if (!product) return;
    sessionStorage.setItem(key, "1");
    const views = (product.views || 0) + 1;
    if (this.mode === "firebase") {
      await firebase.firestore().collection("products").doc(id).update({ views: views });
      return;
    }
    product.views = views;
    this.persist("bg_products", this.cache.products);
  },

  saveProduct: async function (product) {
    const copy = Object.assign({}, product);
    const id = copy.id;
    delete copy.id;
    if (this.mode === "firebase") {
      await firebase.firestore().collection("products").doc(id).set(copy);
      return;
    }
    const index = this.cache.products.findIndex((item) => item.id === id);
    copy.id = id;
    if (index >= 0) this.cache.products[index] = copy;
    else this.cache.products.push(copy);
    this.persist("bg_products", this.cache.products);
  },

  deleteProduct: async function (id) {
    if (this.mode === "firebase") {
      await firebase.firestore().collection("products").doc(id).delete();
    } else {
      this.cache.products = this.cache.products.filter((item) => item.id !== id);
      this.persist("bg_products", this.cache.products);
    }
    this.remove(id);
  },

  nextNumber: async function (prefix) {
    const year = new Date().getFullYear();
    const field = prefix + "-" + year;
    if (this.mode === "firebase") {
      const ref = firebase.firestore().collection("meta").doc("counters");
      const value = await firebase.firestore().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? snap.data() : {};
        const next = (data[field] || 0) + 1;
        const patch = {};
        patch[field] = next;
        tx.set(ref, patch, { merge: true });
        return next;
      });
      return field + "-" + String(value).padStart(6, "0");
    }
    const storageKey = "bg_seq_" + field;
    const value = Number(localStorage.getItem(storageKey) || 0) + 1;
    localStorage.setItem(storageKey, String(value));
    return field + "-" + String(value).padStart(6, "0");
  },

  createQuote: async function (quote) {
    quote.number = await this.nextNumber("PF");
    quote.createdAt = new Date().toISOString();
    if (this.mode === "firebase") {
      await firebase.firestore().collection("quotes").doc(quote.number).set(quote);
      return quote;
    }
    quote.id = quote.number;
    this.cache.quotes.unshift(quote);
    this.persist("bg_quotes", this.cache.quotes);
    return quote;
  },

  placeOrder: async function (draft) {
    if (this.mode === "firebase") return this.placeOrderCloud(draft);
    draft.items.forEach((line) => {
      const product = this.product(line.id);
      if (!product || product.stock < line.qty) throw new Error(line.name + " : stock insuffisant.");
    });
    const now = new Date().toISOString();
    draft.items.forEach((line) => {
      const product = this.product(line.id);
      product.stock -= line.qty;
      product.sales = (product.sales || 0) + line.qty;
      product.stockHistory = (product.stockHistory || []).concat([{ t: now, stock: product.stock }]).slice(-12);
    });
    draft.number = await this.nextNumber("CMD");
    draft.createdAt = now;
    draft.status = "nouvelle";
    draft.stockRestored = false;
    draft.id = draft.number;
    this.persist("bg_products", this.cache.products);
    this.cache.orders.unshift(draft);
    this.persist("bg_orders", this.cache.orders);
    this.saveCart([]);
    return draft;
  },

  placeOrderCloud: async function (draft) {
    const db = firebase.firestore();
    const number = await this.nextNumber("CMD");
    await db.runTransaction(async (tx) => {
      const rows = [];
      for (const line of draft.items) {
        const ref = db.collection("products").doc(line.id);
        const snap = await tx.get(ref);
        rows.push({ line: line, ref: ref, snap: snap });
      }
      rows.forEach((row) => {
        if (!row.snap.exists || (row.snap.data().stock || 0) < row.line.qty) {
          throw new Error(row.line.name + " : stock insuffisant.");
        }
      });
      const now = new Date().toISOString();
      rows.forEach((row) => {
        const data = row.snap.data();
        const stock = data.stock - row.line.qty;
        const history = Array.isArray(data.stockHistory) ? data.stockHistory.slice(-11) : [];
        history.push({ t: now, stock: stock });
        tx.update(row.ref, {
          stock: stock,
          sales: (data.sales || 0) + row.line.qty,
          stockHistory: history
        });
      });
      draft.number = number;
      draft.createdAt = now;
      draft.status = "nouvelle";
      draft.stockRestored = false;
      tx.set(db.collection("orders").doc(number), draft);
    });
    this.saveCart([]);
    return draft;
  },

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

  addMessage: async function (text) {
    const message = {
      text: String(text || "").slice(0, 2000),
      createdAt: new Date().toISOString(),
      status: "new",
      source: "burobot"
    };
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

  uploadImage: async function (id, dataUrl) {
    if (this.mode !== "firebase" || !BG.config.firebase.storageBucket) return dataUrl;
    const blob = await (await fetch(dataUrl)).blob();
    const ref = firebase.storage().ref().child("products/" + id + ".jpg");
    await ref.put(blob, { contentType: "image/jpeg" });
    return ref.getDownloadURL();
  },

  watchAuth: function (callback) {
    if (this.mode === "firebase" && window.firebase) {
      return firebase.auth().onAuthStateChanged(callback);
    }
    callback(sessionStorage.getItem("bg_admin") === "1" ? { email: BG.config.demoAdmin.email } : null);
    return function () {};
  },

  login: async function (email, password) {
    email = String(email || "").trim();
    if (this.mode === "firebase") {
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
      return;
    }
    const demo = BG.config.demoAdmin;
    if (email.toLowerCase() !== demo.email || password !== demo.password) {
      throw new Error("Identifiants incorrects.");
    }
    sessionStorage.setItem("bg_admin", "1");
  },

  logout: async function () {
    if (this.mode === "firebase" && window.firebase) {
      await firebase.auth().signOut();
      return;
    }
    sessionStorage.removeItem("bg_admin");
  },

  persist: function (key, value) {
    localStorage.setItem(key, JSON.stringify(value));
    document.dispatchEvent(new CustomEvent("bg:data"));
  }
};

function readList(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function byDate(a, b) {
  return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
}

function firebaseConfigured() {
  const firebaseConfig = BG.config.firebase;
  return ["apiKey", "authDomain", "projectId", "appId"].every((key) => String(firebaseConfig[key] || "").trim());
}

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

async function loadFirebase() {
  const base = "https://www.gstatic.com/firebasejs/10.14.1/";
  const files = [
    "firebase-app-compat.js",
    "firebase-auth-compat.js",
    "firebase-firestore-compat.js",
    "firebase-storage-compat.js"
  ];
  for (const file of files) await loadScript(base + file);
}
