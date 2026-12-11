window.BG = window.BG || {};

BG.start(async function () {
  const root = document.getElementById("auth-root");
  const page = document.body.dataset.page;
  const returnTo = BG.auth.currentReturnTo();
  document.querySelectorAll("[data-auth-return]").forEach((link) => {
    const target = link.getAttribute("href").split("?")[0];
    link.href = target + "?returnTo=" + encodeURIComponent(returnTo);
  });
  const showError = (node, error) => {
    node.textContent = error && error.message ? error.message : "Une erreur est survenue. Réessaie.";
  };

  if (page === "register") {
    const form = document.getElementById("register-form");
    const errorNode = document.getElementById("auth-error");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      errorNode.textContent = "";
      let createdUser = null;
      try {
        const values = new FormData(form);
        const firstName = String(values.get("firstName")).trim();
        const lastName = String(values.get("lastName")).trim();
        const phone = String(values.get("phone")).trim();
        const email = String(values.get("email")).trim();
        const password = String(values.get("password"));
        if (password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password)) {
          throw new Error("Le mot de passe doit contenir au moins 8 caractères, une majuscule et un chiffre.");
        }
        if (password !== values.get("confirmPassword")) throw new Error("Les mots de passe ne correspondent pas.");
        const auth = await BG.auth.ensureFirebase();
        const credential = await auth.createUserWithEmailAndPassword(email, password);
        const user = credential.user;
        createdUser = user;
        const now = new Date().toISOString();
        await user.updateProfile({ displayName: firstName + " " + lastName });
        await user.sendEmailVerification();
        await firebase.firestore().collection("users").doc(user.uid).set({
          uid: user.uid,
          firstName: firstName,
          lastName: lastName,
          phone: phone,
          email: user.email,
          role: "customer",
          emailVerified: false,
          createdAt: now,
          lastLogin: now
        });
        sessionStorage.setItem("bg_auth_return_to", returnTo);
        root.innerHTML = '<section class="panel stack"><p class="alert" role="status">Votre compte a été créé. Veuillez vérifier votre adresse email avant de continuer.</p>' +
          '<a class="btn btn-navy" href="verify-email.html?returnTo=' + encodeURIComponent(returnTo) + '">Continuer</a></section>';
        setTimeout(() => location.replace("verify-email.html?returnTo=" + encodeURIComponent(returnTo)), 700);
      } catch (error) {
        if (createdUser) {
          sessionStorage.setItem("bg_auth_return_to", returnTo);
          errorNode.textContent = "Le compte est créé, mais la configuration n’est pas terminée. Vérifiez votre adresse email ou demandez un nouveau lien.";
          setTimeout(() => location.replace("verify-email.html?returnTo=" + encodeURIComponent(returnTo)), 1200);
          return;
        }
        showError(errorNode, error);
        button.disabled = false;
      }
    });
    return;
  }

  if (page === "login") {
    const form = document.getElementById("login-form");
    const errorNode = document.getElementById("auth-error");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      errorNode.textContent = "";
      try {
        const values = new FormData(form);
        const auth = await BG.auth.ensureFirebase();
        const credential = await auth.signInWithEmailAndPassword(
          String(values.get("email")).trim(),
          String(values.get("password"))
        );
        await credential.user.reload();
        const user = auth.currentUser;
        if (!user.emailVerified) {
          try { await user.sendEmailVerification(); } catch (error) { console.error("Renvoi de vérification échoué.", error); }
          errorNode.textContent = "Veuillez vérifier votre adresse email avant de continuer.";
          setTimeout(() => BG.auth.redirectToVerification(returnTo), 900);
          return;
        }
        await BG.auth.updateCustomerVerification(user);
        sessionStorage.removeItem("bg_auth_return_to");
        location.replace(returnTo || "account.html");
      } catch (error) {
        showError(errorNode, error);
        button.disabled = false;
      }
    });
    return;
  }

  if (page === "forgot-password") {
    const form = document.getElementById("forgot-password-form");
    const errorNode = document.getElementById("auth-error");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      errorNode.textContent = "";
      try {
        const auth = await BG.auth.ensureFirebase();
        await auth.sendPasswordResetEmail(String(new FormData(form).get("email")).trim());
        errorNode.textContent = "Un email de réinitialisation a été envoyé.";
        errorNode.classList.add("success");
      } catch (error) {
        showError(errorNode, error);
        button.disabled = false;
      }
    });
    return;
  }

  if (page === "verify-email") {
    const status = document.getElementById("verify-status");
    const resend = document.getElementById("resend-verification");
    let redirecting = false;
    let inspectionTimer = null;
    const auth = await BG.auth.ensureFirebase().catch((error) => {
      status.textContent = error.message;
      return null;
    });
    if (!auth) return;
    await BG.auth.ready;
    const inspect = async () => {
      if (redirecting) return;
      const user = auth.currentUser;
      if (!user) {
        status.textContent = "Connectez-vous après avoir cliqué sur le lien reçu par email.";
        return;
      }
      try {
        await user.reload();
        if (auth.currentUser.emailVerified) {
          await BG.auth.updateCustomerVerification(auth.currentUser);
          BG.auth.user = auth.currentUser;
          BG.auth.updateNavigation();
          redirecting = true;
          if (inspectionTimer) clearInterval(inspectionTimer);
          status.textContent = "Adresse email vérifiée. Redirection…";
          setTimeout(() => BG.auth.afterVerified(), 500);
        } else {
          status.textContent = "Un lien de vérification a été envoyé à " + user.email + ".";
        }
      } catch (error) {
        status.textContent = error.message || "Impossible de vérifier l’état de votre adresse email.";
      }
    };
    resend.addEventListener("click", async () => {
      resend.disabled = true;
      try {
        const user = auth.currentUser;
        if (!user) throw new Error("Connecte-toi pour demander un nouveau lien de vérification.");
        await user.sendEmailVerification();
        status.textContent = "Un nouveau lien de vérification a été envoyé.";
      } catch (error) {
        status.textContent = error.message || "Impossible de renvoyer le lien.";
      } finally {
        resend.disabled = false;
      }
    });
    await inspect();
    window.addEventListener("focus", inspect);
    inspectionTimer = setInterval(inspect, 5000);
    return;
  }

  if (page === "account") await renderAccount(root, showError);
});

async function renderAccount(root, showError) {
  const user = await BG.auth.verifiedUser();
  const profile = await BG.store.getCustomerProfile(user.uid);
  const records = await BG.store.getCustomerRecords(user.uid);
  const orders = records.orders.map((order) => '<article class="panel"><h3>Commande ' + BG.esc(order.number) + '</h3><p>' +
    BG.formatDateTime(order.createdAt) + ' · ' + BG.money(order.totals.total) + '</p><p>État : ' + BG.esc(order.status || "nouvelle") + '</p></article>');
  const quotes = records.quotes.map((quote) => {
    const quotePage = "devis.html?quote=" + encodeURIComponent(quote.number);
    return '<article class="panel"><h3>Devis ' + BG.esc(quote.number) + '</h3><p>' +
      BG.formatDateTime(quote.createdAt) + ' · ' + BG.money(quote.totals.total) + '</p><div class="product-actions">' +
      '<a class="btn btn-outline" href="' + quotePage + '">Consulter le devis</a></div></article>';
  });
  root.innerHTML = '<section class="panel stack"><h2>Profil</h2><form id="profile-form" class="form-grid">' +
    '<label>Prénom<input name="firstName" required maxlength="80" value="' + BG.esc(profile.firstName || "") + '"></label>' +
    '<label>Nom<input name="lastName" required maxlength="80" value="' + BG.esc(profile.lastName || "") + '"></label>' +
    '<label>Téléphone<input name="phone" type="tel" maxlength="40" value="' + BG.esc(profile.phone || "") + '"></label>' +
    '<label>Email<input value="' + BG.esc(user.email || "") + '" disabled></label><div class="form-wide"><button class="btn btn-navy" type="submit">Enregistrer le profil</button>' +
    '<p id="profile-message" role="status"></p></div></form></section>' +
    '<section class="panel stack" id="orders"><h2>Mes commandes</h2>' + (orders.join("") || "<p>Aucune commande pour le moment.</p>") + '</section>' +
    '<section class="panel stack" id="quotes"><h2>Mes devis</h2>' + (quotes.join("") || "<p>Aucun devis pour le moment.</p>") + '</section>' +
    '<section class="panel stack"><h2>Paramètres du compte</h2><p>Email vérifié : ' + BG.esc(user.email) +
    '</p><button class="btn btn-ghost" type="button" id="account-reset-password">Réinitialiser mon mot de passe</button></section>';
  document.getElementById("profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById("profile-message");
    const data = new FormData(form);
    try {
      await BG.store.updateCustomerProfile(user.uid, {
        firstName: String(data.get("firstName")).trim(),
        lastName: String(data.get("lastName")).trim(),
        phone: String(data.get("phone")).trim()
      });
      message.textContent = "Profil enregistré.";
    } catch (error) {
      showError(message, error);
    }
  });
  document.getElementById("account-reset-password").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await firebase.auth().sendPasswordResetEmail(user.email);
      BG.toast("Un email de réinitialisation a été envoyé.");
    } catch (error) {
      BG.toast(error.message || "Impossible d’envoyer l’email de réinitialisation.");
      button.disabled = false;
    }
  });
}
