window.BG = window.BG || {};

(function () {
  const root = document.getElementById("admin-root");
  let activeTab = "products";
  let currentUser = null;

  function showLogin(message) {
    root.innerHTML = '<section class="login-wrap"><p class="eyebrow">Accès réservé</p><h2>Connexion administrateur</h2>' +
      '<p class="muted">Connectez-vous avec un compte administrateur Firebase Auth configuré pour cette boutique.</p>' +
      '<form id="admin-login" class="form"><label>E-mail<input name="email" type="email" autocomplete="username" required></label>' +
      '<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>' +
      '<p id="login-error" class="stock out" role="alert">' + BG.esc(message || "") + '</p><button class="btn btn-navy" type="submit">Se connecter</button></form></section>';
  }

  function esc(value) { return BG.esc(value == null ? "" : value); }

  function render() {
    if (!currentUser) {
      showLogin("");
      return;
    }
    const products = BG.store.products();
    const orders = BG.store.orders();
    const quotes = BG.store.quotes();
    const messages = BG.store.messages();
    const low = products.filter((item) => Number(item.stock) <= BG.config.lowStock).length;
    root.innerHTML = '<div class="admin-shell"><nav class="side" aria-label="Modules administration">' +
      ["products", "orders", "quotes", "messages"].map((tab) => '<button type="button" data-tab="' + tab + '" class="' +
        (activeTab === tab ? "is-active" : "") + '">' + ({ products: "Produits & stocks", orders: "Commandes", quotes: "Devis", messages: "Messages BUROBOT" }[tab]) + "</button>").join("") +
      '<button type="button" data-logout>Déconnexion</button></nav><section class="stack"><div class="stats">' +
      stat(products.length, "Produits") + stat(orders.length, "Commandes") + stat(quotes.length, "Devis") +
      stat(messages.filter((item) => item.status === "new").length, "Messages à traiter") + stat(low, "Stocks faibles / ruptures") +
      '</div><div class="panel"><p class="muted">Connecté : ' + esc(currentUser.email || "administrateur") + ' · ' +
      (BG.store.mode === "firebase" ? "Données Firebase" : "Démonstration locale") + '</p></div>' +
      '<div id="admin-content">' + contentFor(activeTab, products, orders, quotes, messages) + '</div></section></div>';
  }

  function stat(value, label) {
    return '<div class="stat"><strong>' + esc(value) + '</strong><span>' + esc(label) + "</span></div>";
  }

  function contentFor(tab, products, orders, quotes, messages) {
    if (tab === "orders") {
      return '<section class="panel stack"><h2>Commandes</h2>' + (orders.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Référence</th><th>Client</th><th>Date</th><th>Total</th><th>Statut</th></tr></thead><tbody>' +
        orders.map((order) => '<tr><td>' + esc(order.number) + '</td><td>' + esc(order.customer && order.customer.name) + '<br>' + esc(order.customer && order.customer.phone) +
        '</td><td>' + BG.formatDate(order.createdAt) + '</td><td>' + BG.money(order.totals && order.totals.total) + '</td><td><select data-order-status="' + esc(order.number) + '">' +
        orderOptions(order.status) + '</select> <button class="btn btn-small btn-ghost" data-save-order="' + esc(order.number) + '">Enregistrer</button></td></tr>').join("") +
        '</tbody></table></div>' : '<p>Aucune commande enregistrée.</p>') + '</section>';
    }
    if (tab === "quotes") {
      return '<section class="panel stack"><h2>Devis proforma</h2>' + (quotes.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Référence</th><th>Structure</th><th>Responsable</th><th>Date</th><th>Total</th><th>Document</th></tr></thead><tbody>' +
        quotes.map((quote) => '<tr><td>' + esc(quote.number) + '</td><td>' + esc(quote.customer && quote.customer.company) + '</td><td>' +
        esc(quote.customer && quote.customer.contact) + '</td><td>' + BG.formatDate(quote.createdAt) + '</td><td>' + BG.money(quote.totals && quote.totals.total) +
        '</td><td><a href="devis.html?quote=' + encodeURIComponent(quote.number) + '">Afficher</a></td></tr>').join("") +
        '</tbody></table></div>' : '<p>Aucun devis enregistré.</p>') + '</section>';
    }
    if (tab === "messages") {
      return '<section class="panel stack"><h2>Messages transmis par BUROBOT</h2>' + (messages.length ? messages.map((message) =>
        '<article class="note"><p>' + esc(message.text) + '</p><p class="muted">' + BG.formatDateTime(message.createdAt) + ' · ' + esc(message.status || "nouveau") + '</p>' +
        (message.status === "new" ? '<button class="btn btn-small btn-ghost" data-message-read="' + esc(message.id) + '">Marquer comme traité</button>' : "") + '</article>').join("") :
        '<p>Aucun message reçu.</p>') + '</section>';
    }
    return productContent(products);
  }

  function productContent(products) {
    return '<section class="panel stack"><h2>Ajouter / modifier un produit</h2><form id="product-form" class="admin-form">' +
      '<input type="hidden" name="id"><label>Nom<input name="name" required maxlength="140"></label>' +
      '<label>Référence<input name="ref" required maxlength="60"></label><label>Catégorie<select name="category"><option value="scolaire">Scolaire</option>' +
      '<option value="bureautique">Bureautique</option><option value="informatique">Informatique</option></select></label>' +
      '<label>Prix (FCFA)<input name="price" type="number" min="1" step="1" required></label><label>Prix promotionnel (facultatif)<input name="promoPrice" type="number" min="0" step="1"></label>' +
      '<label>Stock<input name="stock" type="number" min="0" step="1" required></label><label>Marque<input name="brand" maxlength="80"></label>' +
      '<label>Image<input name="image" type="file" accept="image/*"></label><label class="wide">Description<textarea name="description" maxlength="1200"></textarea></label>' +
      '<label class="check"><input name="isNew" type="checkbox"> Nouveauté</label><div class="wide actions"><button class="btn btn-gold" type="submit">Enregistrer le produit</button>' +
      '<button class="btn btn-ghost" type="reset">Vider le formulaire</button><span id="product-error" class="stock out" role="alert"></span></div></form>' +
      '<h2>Catalogue et niveaux de stock</h2><div class="table-wrap"><table class="data"><thead><tr><th>Produit</th><th>Catégorie</th><th>Prix</th><th>Stock</th><th>Actions</th></tr></thead><tbody>' +
      products.map((product) => '<tr><td>' + (BG.safeSrc(product.image) ? '<img class="thumb" src="' + esc(product.image) + '" alt="">' : "") +
        esc(product.name) + '<br><span class="muted">' + esc(product.ref) + '</span></td><td>' + esc(BG.categoryLabel(product.category)) + '</td><td>' +
        BG.money(BG.priceOf(product)) + '</td><td class="stock ' + BG.stockMeta(product.stock).cls + '">' + esc(BG.stockMeta(product.stock).label) + '</td><td>' +
        '<button class="btn btn-small btn-ghost" data-edit-product="' + esc(product.id) + '">Modifier</button> ' +
        '<button class="btn btn-small btn-ghost" data-delete-product="' + esc(product.id) + '">Supprimer</button></td></tr>').join("") +
      '</tbody></table></div></section>';
  }

  function orderOptions(current) {
    const options = [["nouvelle", "En attente"], ["confirmee", "Confirmée"], ["preparation", "En préparation"], ["expediee", "Expédiée"], ["livree", "Livrée"], ["annulee", "Annulée"]];
    return options.map(([value, label]) => '<option value="' + value + '"' + (current === value ? " selected" : "") + ">" + label + "</option>").join("");
  }

  async function onSubmit(event) {
    if (event.target.id === "admin-login") {
      event.preventDefault();
      const form = event.target;
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        await BG.store.login(form.elements.email.value, form.elements.password.value);
        currentUser = BG.store.mode === "firebase" ? firebase.auth().currentUser : { email: form.elements.email.value };
        await loadAdminData();
        render();
      } catch (error) {
        document.getElementById("login-error").textContent = error.message || "Connexion impossible.";
        button.disabled = false;
      }
      return;
    }
    if (event.target.id !== "product-form") return;
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type="submit"]');
    const error = document.getElementById("product-error");
    button.disabled = true;
    error.textContent = "";
    try {
      const id = form.elements.id.value || form.elements.ref.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!id) throw new Error("La référence doit contenir au moins une lettre ou un chiffre.");
      const price = Number(form.elements.price.value);
      const promoPrice = Number(form.elements.promoPrice.value) || null;
      const stock = Number(form.elements.stock.value);
      if (!Number.isSafeInteger(price) || price <= 0 || !Number.isSafeInteger(stock) || stock < 0) throw new Error("Vérifiez le prix et la quantité en stock.");
      if (promoPrice !== null && (!Number.isSafeInteger(promoPrice) || promoPrice <= 0 || promoPrice >= price)) throw new Error("Le prix promotionnel doit être inférieur au prix normal.");
      const existing = BG.store.product(id);
      let image = existing ? existing.image : "";
      const file = form.elements.image.files[0];
      if (file) image = await BG.compressImage(file, 1000, 0.82);
      const product = {
        id: id,
        name: form.elements.name.value.trim(),
        ref: form.elements.ref.value.trim(),
        category: form.elements.category.value,
        price: price,
        promoPrice: promoPrice,
        stock: stock,
        brand: form.elements.brand.value.trim(),
        image: image,
        description: form.elements.description.value.trim(),
        isNew: form.elements.isNew.checked,
        sales: existing ? Number(existing.sales) || 0 : 0,
        views: existing ? Number(existing.views) || 0 : 0,
        stockHistory: existing && Array.isArray(existing.stockHistory) ? existing.stockHistory : [{ t: new Date().toISOString(), stock: stock }]
      };
      if (file && BG.store.mode === "firebase" && BG.config.firebase.storageBucket) product.image = await BG.store.uploadImage(id, image);
      await BG.store.saveProduct(product);
      BG.toast("Produit enregistré.");
      render();
    } catch (err) {
      error.textContent = err.message || "Impossible d’enregistrer le produit.";
      button.disabled = false;
    }
  }

  function onClick(event) {
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      activeTab = tab.dataset.tab;
      render();
      return;
    }
    if (event.target.closest("[data-logout]")) {
      BG.store.logout().then(() => { currentUser = null; render(); }).catch((error) => BG.toast(error.message));
      return;
    }
    const edit = event.target.closest("[data-edit-product]");
    if (edit) {
      const product = BG.store.product(edit.dataset.editProduct);
      if (!product) return;
      const form = document.getElementById("product-form");
      ["id", "name", "ref", "category", "price", "promoPrice", "stock", "brand", "description"].forEach((key) => {
        if (form.elements[key]) form.elements[key].value = product[key] == null ? "" : product[key];
      });
      form.elements.isNew.checked = !!product.isNew;
      form.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const remove = event.target.closest("[data-delete-product]");
    if (remove) {
      const product = BG.store.product(remove.dataset.deleteProduct);
      if (product && window.confirm("Supprimer « " + product.name + " » ?")) {
        BG.store.deleteProduct(product.id).then(() => BG.toast("Produit supprimé.")).catch((error) => BG.toast(error.message));
      }
      return;
    }
    const saveOrder = event.target.closest("[data-save-order]");
    if (saveOrder) {
      const number = saveOrder.dataset.saveOrder;
      const select = Array.from(root.querySelectorAll("[data-order-status]")).find((item) => item.dataset.orderStatus === number);
      if (!select) return;
      const update = select.value === "annulee"
        ? BG.store.restoreStock(number)
        : BG.store.updateOrder(number, { status: select.value });
      update.then(() => BG.toast("Statut de commande mis à jour.")).catch((error) => BG.toast(error.message));
      return;
    }
    const message = event.target.closest("[data-message-read]");
    if (message) {
      BG.store.updateMessage(message.dataset.messageRead, { status: "resolved" })
        .then(() => BG.toast("Message marqué comme traité."))
        .catch((error) => BG.toast(error.message));
    }
  }

  async function loadAdminData() {
    if (BG.store.mode !== "firebase") return;
    await BG.store.seedIfEmpty();
    await BG.store.listenAdmin();
  }

  root.addEventListener("submit", onSubmit);
  root.addEventListener("click", onClick);
  document.addEventListener("bg:data", () => { if (currentUser) render(); });
  BG.start(function () {
    BG.store.watchAuth(async function (user) {
      currentUser = user;
      if (user) {
        try {
          await loadAdminData();
          render();
        } catch (error) {
          currentUser = null;
          showLogin(error.message || "Données administrateur indisponibles.");
        }
      } else {
        render();
      }
    });
  });
})();
