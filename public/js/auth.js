window.BG = window.BG || {};

BG.auth = {
  user: null,
  userRole: "",
  navigationRequest: 0,
  ready: null,
  unsubscribe: null,

  initialize: async function () {
    if (BG.store.mode !== "firebase") {
      this.user = null;
      this.updateNavigation();
      if (this.isProtectedPage()) {
        this.redirectToLogin();
        return false;
      }
      return true;
    }

    if (!this.ready) {
      this.ready = new Promise((resolve) => {
        this.unsubscribe = firebase.auth().onAuthStateChanged((user) => {
          this.user = user;
          this.updateNavigation(user);
          resolve(user);
        }, (error) => {
          console.error("Impossible de vérifier la session client.", error);
          resolve(null);
        });
      });
    }

    if (!this.isProtectedPage()) return true;
    const user = await this.ready;
    if (!user) {
      this.redirectToLogin();
      return false;
    }
    await user.reload();
    if (!user.emailVerified) {
      this.redirectToVerification();
      return false;
    }
    this.user = firebase.auth().currentUser;
    await this.updateCustomerVerification(this.user);
    return true;
  },

  isProtectedPage: function () {
    return ["account", "order", "quote", "payment"].includes(document.body.dataset.page);
  },

  currentReturnTo: function () {
    const params = new URLSearchParams(location.search);
    const value = params.get("returnTo") || sessionStorage.getItem("bg_auth_return_to") || "";
    if (!value) return "account.html";
    try {
      const url = new URL(value, location.origin);
      if (url.origin !== location.origin ||
          ["login.html", "register.html", "forgot-password.html", "verify-email.html"].includes(url.pathname.split("/").pop())) {
        return "account.html";
      }
      return url.pathname.replace(/^\//, "") + url.search + url.hash;
    } catch (error) {
      return "account.html";
    }
  },

  rememberReturnTo: function (value) {
    const safe = this.safeReturnTo(value);
    sessionStorage.setItem("bg_auth_return_to", safe);
    return safe;
  },

  safeReturnTo: function (value) {
    try {
      const url = new URL(value || "account.html", location.origin);
      if (url.origin !== location.origin) return "account.html";
      return url.pathname.replace(/^\//, "") + url.search + url.hash;
    } catch (error) {
      return "account.html";
    }
  },

  redirectToLogin: function (returnTo) {
    const target = this.rememberReturnTo(returnTo || (location.pathname + location.search + location.hash));
    location.replace("login.html?returnTo=" + encodeURIComponent(target));
  },

  redirectToVerification: function (returnTo) {
    const target = this.rememberReturnTo(returnTo || (location.pathname + location.search + location.hash));
    location.replace("verify-email.html?returnTo=" + encodeURIComponent(target));
  },

  afterVerified: function () {
    const target = this.currentReturnTo();
    sessionStorage.removeItem("bg_auth_return_to");
    location.replace(target || "account.html");
  },

  updateCustomerVerification: async function (user) {
    if (!user || BG.store.mode !== "firebase") return;
    await user.getIdToken(true);
    const ref = firebase.firestore().collection("users").doc(user.uid);
    const doc = await ref.get();
    if (doc.exists && doc.data().role === "admin") return;
    if (!doc.exists) {
      const adminEmail = String(BG.config.adminEmail || "").trim().toLowerCase();
      if (!user.emailVerified || String(user.email || "").toLowerCase() === adminEmail) return;
      const names = String(user.displayName || "").trim().split(/\s+/);
      await ref.set({
        uid: user.uid,
        firstName: (names.shift() || "Client").slice(0, 80),
        lastName: (names.join(" ") || "Client").slice(0, 80),
        phone: "",
        email: user.email,
        role: "customer",
        emailVerified: true,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString()
      });
      return;
    }
    await ref.update({
      email: user.email,
      emailVerified: user.emailVerified,
      lastLogin: new Date().toISOString()
    });
  },

  updateNavigation: async function (user) {
    const authLinks = document.getElementById("header-auth-links");
    const menuLinks = document.getElementById("menu-auth-links");
    if (!authLinks || !menuLinks) return;
    user = user || this.user;
    const request = ++this.navigationRequest;
    this.userRole = "";
    if (user && BG.store.mode === "firebase") {
      try {
        const profile = await firebase.firestore().collection("users").doc(user.uid).get();
        if (request !== this.navigationRequest) return;
        if (profile.exists && profile.data().role === "admin") this.userRole = "admin";
      } catch (error) {
        console.error("Impossible de vérifier le rôle pour afficher la navigation.", error);
      }
    }
    if (request !== this.navigationRequest) return;
    if (user && user.emailVerified) {
      authLinks.innerHTML = '<a href="account.html" aria-label="Ouvrir mon compte BUROGRAPH">Compte</a>';
      menuLinks.innerHTML = '<a href="account.html#orders">Mes commandes</a><a href="account.html#quotes">Mes devis</a>' +
        '<button type="button" class="nav-auth-button" data-auth-logout>Déconnexion</button>' +
        (this.userRole === "admin" ? '<a href="admin.html">Administration</a>' : "");
    } else {
      authLinks.innerHTML = '<a href="login.html" aria-label="Se connecter ou créer un compte">Compte</a>';
      menuLinks.innerHTML = this.userRole === "admin" ? '<a href="admin.html">Administration</a>' : "";
    }
  },

  ensureFirebase: async function () {
    await BG.store.init();
    if (BG.store.mode !== "firebase" || !window.firebase || !firebase.auth) {
      throw new Error("Le service Firebase Authentication est indisponible. Réessaie lorsque la connexion sera rétablie.");
    }
    return firebase.auth();
  },

  verifiedUser: async function () {
    const auth = await this.ensureFirebase();
    const user = auth.currentUser;
    if (!user) throw new Error("Connecte-toi pour continuer.");
    await user.reload();
    const current = auth.currentUser;
    if (!current || !current.emailVerified) throw new Error("Veuillez vérifier votre adresse email avant de continuer.");
    this.user = current;
    await this.updateCustomerVerification(current);
    return current;
  },

  openRequiredDialog: function (destination) {
    const dialog = document.getElementById("auth-required-modal");
    if (!dialog) return this.redirectToLogin(destination);
    const target = this.rememberReturnTo(destination);
    dialog.querySelector("[data-auth-login]").href = "login.html?returnTo=" + encodeURIComponent(target);
    dialog.querySelector("[data-auth-register]").href = "register.html?returnTo=" + encodeURIComponent(target);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else this.redirectToLogin(target);
  }
};

document.addEventListener("click", async (event) => {
  const logout = event.target.closest("[data-auth-logout]");
  if (logout) {
    event.preventDefault();
    try {
      const auth = await BG.auth.ensureFirebase();
      await auth.signOut();
      location.href = "index.html";
    } catch (error) {
      BG.toast(error.message || "La déconnexion a échoué.");
    }
    return;
  }

  const link = event.target.closest("a[href]");
  if (!link || link.target === "_blank") return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin ||
      !["account.html", "compte.html", "devis.html", "commande.html", "paiement.html"].includes(url.pathname.split("/").pop())) return;
  if (BG.auth.user && BG.auth.user.emailVerified) return;
  event.preventDefault();
  BG.auth.openRequiredDialog(url.pathname.replace(/^\//, "") + url.search + url.hash);
});
