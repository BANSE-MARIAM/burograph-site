// Administration protégée par Firebase Authentication et le rôle Firestore « admin ».
(function () {
  const root = document.getElementById("admin-root");
  if (!root) return;

  const tabs = [
    ["products", "Produits"],
    ["categories", "Catégories"],
    ["orders", "Commandes"],
    ["quotes", "Devis"],
    ["messages", "Messages"],
    ["settings", "Paramètres"]
  ];
  let activeTab = "products";
  let currentUser = null;
  let editingProductId = "";
  let editingCategoryId = "";
  let previewObjectUrls = [];
  let removedImageUrls = new Set();
  let savingProduct = false;
  let loginMessage = "";

  // Connexion : aucun panneau de gestion n'est rendu avant la vérification du rôle.
  function showLogin(message) {
    root.innerHTML = '<section class="panel admin-login"><h1>Administration</h1>' +
      (message ? '<p class="alert" role="alert">' + BG.esc(message) + "</p>" : "") +
      '<form id="login-form" class="form-grid"><label>Email<input name="email" type="email" autocomplete="username" required></label>' +
      '<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn" type="submit">Se connecter</button></form></section>';
  }

  // Formulaire produits : valeurs, catégorie et galerie Cloudinary du produit choisi.
  function productImageMarkup(url) {
    return '<label class="image-choice"><img src="' + BG.esc(BG.safeSrc(url)) + '" alt="Image du produit">' +
      '<span><input type="checkbox" data-remove-image value="' + BG.esc(url) +
      (removedImageUrls.has(url) ? '" checked> Retirer</span></label>' : '"> Retirer</span></label>');
  }

  function productImagesMarkup(product) {
    return BG.productImages(product).map(productImageMarkup).join("") ||
      '<p class="muted">Aucune image enregistrée.</p>';
  }

  function productContent(products) {
    const product = products.find((item) => item.id === editingProductId) || null;
    const categories = BG.store.categories();
    const categoryOptions = categories.map((category) =>
      '<option value="' + BG.esc(category.id) + '"' +
      (product && product.category === category.id ? " selected" : "") + ">" + BG.esc(category.name) + "</option>"
    ).join("");
    return '<section class="panel"><h2>' + (product ? "Modifier un produit" : "Ajouter un produit") + '</h2>' +
      '<form id="product-form" class="form-grid">' +
      '<input type="hidden" name="id" value="' + BG.esc(product ? product.id : "") + '">' +
      '<label>Nom<input name="name" required value="' + BG.esc(product ? product.name : "") + '"></label>' +
      '<label>Référence<input name="ref" value="' + BG.esc(product ? product.ref || "" : "") + '"></label>' +
      '<label>Catégorie<select name="category" required>' + categoryOptions + "</select></label>" +
      '<label>Prix normal / ancien prix (FCFA)<input name="price" type="number" min="0" step="1" required value="' + BG.esc(product ? product.price : "") + '"></label>' +
      '<label class="check-row"><input name="promotion" type="checkbox"' + (product && product.promotion ? " checked" : "") +
      '> Produit en promotion</label>' +
      '<label>Prix promotionnel<input name="promoPrice" type="number" min="1" step="1" value="' +
      BG.esc(product && product.promoPrice != null ? product.promoPrice : "") + '"></label>' +
      '<label>Pourcentage de réduction<input name="discountPercent" type="number" min="1" max="99" step="1" value="' +
      BG.esc(product && product.discountPercent ? product.discountPercent : "") + '"></label>' +
      '<label>Stock<input name="stock" type="number" min="0" step="1" value="' + BG.esc(product ? product.stock || 0 : 0) + '"></label>' +
      '<label>Marque<input name="brand" value="' + BG.esc(product ? product.brand || "" : "") + '"></label>' +
      '<label class="form-wide">Description<textarea name="description" rows="3">' + BG.esc(product ? product.description || "" : "") + "</textarea></label>" +
      '<label class="form-wide">Images (sélection multiple)<input id="product-images" name="images" type="file" accept="image/*" multiple>' +
      '<small>Les images sont compressées puis envoyées vers Cloudinary.</small></label>' +
      '<div class="form-wide"><strong>Images actuelles — cochez celles à retirer</strong>' +
      '<div id="image-preview" class="image-preview">' + productImagesMarkup(product) + "</div></div>" +
      '<label class="check-row"><input name="active" type="checkbox"' + (!product || product.active !== false ? " checked" : "") + '> Produit visible sur le site</label>' +
      '<label class="check-row"><input name="isNew" type="checkbox"' + (product && product.isNew ? " checked" : "") + '> Nouveau</label>' +
      '<div class="form-wide form-actions"><button class="btn" type="submit">Enregistrer le produit</button>' +
      '<button class="btn btn-secondary" type="button" data-reset-product>Annuler</button></div>' +
      '<p class="form-wide" id="product-error" role="alert"></p></form></section>' +
      '<section class="panel"><h2>Produits (' + products.length + ')</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>Image</th><th>Produit</th><th>Catégorie</th><th>Prix</th><th>État</th><th>Actions</th></tr></thead><tbody>' +
      products.map((item) => {
        const image = BG.productImages(item)[0];
        return "<tr><td>" + (image ? '<img class="admin-thumb" src="' + BG.esc(BG.safeSrc(image)) + '" alt="">' : "—") +
          "</td><td><strong>" + BG.esc(item.name) + "</strong><br><small>" + BG.esc(item.ref || "") + "</small></td><td>" +
          BG.esc(BG.categoryLabel(item.category)) + "</td><td>" + BG.money(item.price) + "</td><td>" +
          (item.active === false ? "Masqué" : "Actif") + '</td><td><button class="btn btn-small" data-edit-product="' + BG.esc(item.id) +
          '">Modifier</button> <button class="btn btn-small btn-secondary" data-toggle-product="' + BG.esc(item.id) + '">' +
          (item.active === false ? "Activer" : "Désactiver") + '</button> <button class="btn btn-small btn-danger" data-delete-product="' +
          BG.esc(item.id) + '">Supprimer</button></td></tr>';
      }).join("") + "</tbody></table></div></section>";
  }

  // Gestion des catégories et des réglages publics du site.
  function categoryContent() {
    const categories = BG.store.categories();
    const editing = categories.find((category) => category.id === editingCategoryId) || null;
    return '<section class="panel"><h2>' + (editing ? "Modifier une catégorie" : "Ajouter une catégorie") + '</h2>' +
      '<form id="category-form" class="form-grid"><input type="hidden" name="id" value="' + BG.esc(editing ? editing.id : "") + '">' +
      '<label>Nom<input name="name" required value="' + BG.esc(editing ? editing.name : "") + '"></label>' +
      '<div class="form-actions"><button class="btn" type="submit">Enregistrer</button>' +
      '<button class="btn btn-secondary" type="button" data-reset-category>Annuler</button></div></form></section>' +
      '<section class="panel"><h2>Catégories</h2><div class="table-wrap"><table><thead><tr><th>Nom</th><th>Produits</th><th>Actions</th></tr></thead><tbody>' +
      categories.map((category) => {
        const count = BG.store.products().filter((product) => product.category === category.id).length;
        return "<tr><td>" + BG.esc(category.name) + "</td><td>" + count + '</td><td><button class="btn btn-small" data-edit-category="' +
          BG.esc(category.id) + '">Modifier</button> <button class="btn btn-small btn-danger" data-delete-category="' +
          BG.esc(category.id) + '">Supprimer</button></td></tr>';
      }).join("") + "</tbody></table></div></section>";
  }

  function settingsContent() {
    const settings = BG.store.settings();
    const company = settings.company || {};
    const social = settings.socialNetworks || {};
    const field = (label, name, value, type) => '<label>' + label + '<input name="' + name + '" type="' + (type || "text") +
      '" value="' + BG.esc(value || "") + '"></label>';
    return '<section class="panel"><h2>Paramètres du site</h2><form id="settings-form" class="form-grid">' +
      field("WhatsApp", "whatsapp", settings.whatsapp, "tel") +
      field("Email de contact", "contactEmail", settings.contactEmail, "email") +
      field("Adresse", "address", settings.address) +
      field("Frais de livraison (FCFA)", "shippingFee", settings.shippingFee, "number") +
      field("Seuil de livraison gratuite (FCFA)", "freeShippingFrom", settings.freeShippingFrom, "number") +
      field("Devise", "currency", settings.currency) +
      field("Nom de l'entreprise", "companyName", company.name) +
      field("Slogan", "tagline", company.tagline) +
      field("Description", "companySlogan", company.slogan) +
      field("Téléphone de contact", "companyPhone", company.phone, "tel") +
      field("Horaires", "hours", company.hours) +
      field("Information de livraison", "delivery", company.delivery) +
      field("Facebook (URL)", "facebook", social.facebook, "url") +
      field("Instagram (URL)", "instagram", social.instagram, "url") +
      field("LinkedIn (URL)", "linkedin", social.linkedin, "url") +
      field("Site web (URL)", "website", social.website, "url") +
      '<div class="form-wide"><button class="btn" type="submit">Enregistrer les paramètres</button></div></form></section>';
  }

  // Messages, commandes et devis visibles uniquement pour le compte administrateur.
  function messagesContent() {
    const messages = BG.store.messages();
    return '<section class="panel"><h2>Messages de contact (' + messages.length + ')</h2>' +
      (messages.length ? messages.map((message) => '<article class="message-card"><h3>' + BG.esc(message.subject || "Message") +
        '</h3><p><strong>' + BG.esc(message.name || "Visiteur") + "</strong>" +
        (message.phone ? " · " + BG.esc(message.phone) : "") +
        (message.email ? " · " + BG.esc(message.email) : "") + '</p><p>' + BG.esc(message.message || "") +
        '</p><small>' + BG.esc(message.status || "nouveau") + " · " +
        (message.createdAt ? new Date(message.createdAt).toLocaleString("fr-FR") : "") +
        '</small><p><button class="btn btn-small" data-message-read="' + BG.esc(message.id) + '">Marquer comme lu</button> ' +
        '<button class="btn btn-small btn-danger" data-delete-message="' + BG.esc(message.id) + '">Supprimer</button></p></article>'
      ).join("") : '<p class="empty">Aucun message pour le moment.</p>') + "</section>";
  }

  function rowsContent(title, rows, type) {
    return '<section class="panel"><h2>' + title + " (" + rows.length + ')</h2><div class="table-wrap"><table><thead><tr>' +
      "<th>Référence</th><th>Client</th><th>Date</th><th>Total</th><th>État</th><th>Action</th></tr></thead><tbody>" +
      rows.map((row) => {
        const customer = row.customer || {};
        const customerName = customer.name || customer.company || customer.contact || "—";
        const total = row.totals && row.totals.total != null ? row.totals.total : row.total || 0;
        return "<tr><td>" + BG.esc(row.id || "") + "</td><td>" + BG.esc(customerName) +
          "</td><td>" + BG.esc(row.createdAt ? new Date(row.createdAt).toLocaleDateString("fr-FR") : "—") + "</td><td>" +
          BG.money(total) + "</td><td>" + BG.esc(row.status || "nouveau") + '</td><td><select data-status="' +
          BG.esc(type) + ":" + BG.esc(row.id) + '">' +
          ["nouvelle", "en_attente", "nouveau", "en cours", "confirmé", "terminé", "annulee", "annulée"].map((status) =>
            '<option value="' + status + '"' + (row.status === status ? " selected" : "") + ">" + status + "</option>"
          ).join("") + "</select></td></tr>";
      }).join("") + "</tbody></table></div></section>";
  }

  // Rend l'onglet courant et les données de l'administration.
  function render() {
    if (!currentUser) return showLogin(loginMessage);
    clearPreviewUrls();
    const products = BG.store.products();
    const content = activeTab === "products" ? productContent(products) :
      activeTab === "categories" ? categoryContent() :
      activeTab === "orders" ? rowsContent("Commandes", BG.store.orders(), "order") :
      activeTab === "quotes" ? rowsContent("Devis", BG.store.quotes(), "quote") :
      activeTab === "messages" ? messagesContent() : settingsContent();
    root.innerHTML = '<div class="admin-head"><div><h1>Administration</h1><p>Connecté : ' +
      BG.esc(currentUser.email || "") + '</p></div><button class="btn btn-secondary" data-logout>Déconnexion</button></div>' +
      '<nav class="admin-tabs" aria-label="Gestion du site">' + tabs.map(([id, label]) =>
        '<button class="' + (activeTab === id ? "active" : "") + '" data-tab="' + id + '">' + label + "</button>"
      ).join("") + "</nav>" + content;
  }

  // Téléversement, prévisualisation et sauvegarde des fiches produit.
  function clearPreviewUrls() {
    previewObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    previewObjectUrls = [];
  }

  function refreshImagePreview(form) {
    const preview = form.querySelector("#image-preview");
    const product = BG.store.product(form.elements.id.value);
    const retained = BG.productImages(product).map(productImageMarkup);
    clearPreviewUrls();
    const files = Array.from(form.querySelector("#product-images").files || []);
    const newImages = files.map((file) => {
      const url = URL.createObjectURL(file);
      previewObjectUrls.push(url);
      return '<div class="image-choice"><img src="' + url + '" alt="Prévisualisation de ' + BG.esc(file.name) +
        '"><span>' + BG.esc(file.name) + "</span></div>";
    });
    preview.innerHTML = retained.concat(newImages).join("") || '<p class="muted">Aucune image enregistrée.</p>';
  }

  async function handleProductSubmit(form) {
    const errorNode = form.querySelector("#product-error");
    const submit = form.querySelector('button[type="submit"]');
    savingProduct = true;
    submit.disabled = true;
    errorNode.textContent = "";
    try {
      const values = new FormData(form);
      const existing = values.get("id") ? BG.store.product(values.get("id")) : null;
      const id = values.get("id") || String(values.get("ref") || values.get("name"))
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!id) throw new Error("Ajoute une référence ou un nom valide au produit.");
      if (!existing && BG.store.product(id)) throw new Error("Cette référence existe déjà. Choisis une autre référence.");
      const promotion = values.get("promotion") === "on";
      const enteredPrice = Number(values.get("price"));
      let oldPrice = null;
      let promoPrice = null;
      let discountPercent = 0;
      if (promotion) {
        oldPrice = enteredPrice;
        const enteredPromoPrice = values.get("promoPrice") === "" ? null : Number(values.get("promoPrice"));
        const enteredDiscount = values.get("discountPercent") === "" ? null : Number(values.get("discountPercent"));
        if (!Number.isFinite(oldPrice) || oldPrice <= 0) {
          throw new Error("Saisis un prix normal valide pour activer la promotion.");
        }
        if (enteredPromoPrice !== null) {
          promoPrice = enteredPromoPrice;
        } else if (enteredDiscount !== null && enteredDiscount > 0 && enteredDiscount < 100) {
          promoPrice = Math.round(oldPrice * (1 - enteredDiscount / 100));
        } else {
          throw new Error("Saisis le prix promotionnel ou un pourcentage de réduction entre 1 et 99.");
        }
        if (!Number.isFinite(promoPrice) || promoPrice <= 0 || promoPrice >= oldPrice) {
          throw new Error("Le prix promotionnel doit être supérieur à 0 et inférieur à l’ancien prix.");
        }
        discountPercent = Math.round((1 - promoPrice / oldPrice) * 100);
      }
      const retained = existing ? BG.productImages(existing).filter((url) => !removedImageUrls.has(url)) : [];
      const files = Array.from(form.querySelector("#product-images").files || []);
      const uploaded = [];
      for (const file of files) {
        uploaded.push(await BG.store.uploadImage(file, id));
        console.info("[image-flow] uploaded after push", uploaded);
      }
      const imageUrls = retained.concat(uploaded);
      const product = {
        id: id,
        name: String(values.get("name")).trim(),
        ref: String(values.get("ref") || "").trim(),
        description: String(values.get("description") || "").trim(),
        category: String(values.get("category") || ""),
        brand: String(values.get("brand") || "").trim(),
        price: promotion ? oldPrice : enteredPrice,
        promotion: promotion,
        oldPrice: oldPrice,
        promoPrice: promoPrice,
        discountPercent: discountPercent,
        stock: Number(values.get("stock") || 0),
        active: values.get("active") === "on",
        isNew: values.get("isNew") === "on",
        imageUrl: imageUrls[0] || "",
        imageUrls: imageUrls,
        images: imageUrls,
        createdAt: existing && existing.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      console.info("[image-flow] admin submit", {
        uploaded: uploaded,
        imageUrls: imageUrls,
        productImageUrl: product.imageUrl,
        productImageUrls: product.imageUrls,
        productImageValues: BG.productImageValues(product.imageUrl)
          .concat(BG.productImageValues(product.imageUrls)),
        productImages: BG.productImages(product)
      });
      await BG.store.saveProduct(product);
      editingProductId = "";
      removedImageUrls = new Set();
      clearPreviewUrls();
      BG.toast("Produit enregistré.");
      render();
    } catch (error) {
      const message = error && typeof error.message === "string" ? error.message :
        typeof error === "string" ? error :
        error && typeof error === "object" ? JSON.stringify(error) :
        "Impossible d'enregistrer le produit.";
      errorNode.textContent = message || "Impossible d'enregistrer le produit.";
      submit.disabled = false;
    } finally {
      savingProduct = false;
    }
  }

  // Soumission des formulaires d'administration.
  async function onSubmit(event) {
    const form = event.target;
    const formId = form.getAttribute("id");
    if (formId === "login-form") {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        await BG.store.login(form.elements.email.value.trim(), form.elements.password.value);
      } catch (error) {
        button.disabled = false;
        showLogin(error.message || "Connexion impossible.");
      }
      return;
    }
    if (!currentUser) return;
    if (formId === "product-form") {
      event.preventDefault();
      await handleProductSubmit(form);
    } else if (formId === "category-form") {
      event.preventDefault();
      try {
        await BG.store.saveCategory({ id: form.elements.id.value, name: form.elements.name.value.trim() });
        editingCategoryId = "";
        BG.toast("Catégorie enregistrée.");
        render();
      } catch (error) {
        BG.toast(error.message || "Impossible d'enregistrer la catégorie.");
      }
    } else if (formId === "settings-form") {
      event.preventDefault();
      try {
        const value = (name) => form.elements[name].value.trim();
        await BG.store.saveSettings({
          whatsapp: value("whatsapp"),
          contactEmail: value("contactEmail"),
          address: value("address"),
          shippingFee: Number(value("shippingFee") || 0),
          freeShippingFrom: Number(value("freeShippingFrom") || 0),
          currency: value("currency") || "FCFA",
          company: {
            name: value("companyName"),
            tagline: value("tagline"),
            slogan: value("companySlogan"),
            phone: value("companyPhone"),
            hours: value("hours"),
            delivery: value("delivery")
          },
          socialNetworks: {
            facebook: value("facebook"),
            instagram: value("instagram"),
            linkedin: value("linkedin"),
            website: value("website")
          }
        });
        BG.toast("Paramètres enregistrés.");
      } catch (error) {
        BG.toast(error.message || "Impossible d'enregistrer les paramètres.");
      }
    }
  }

  // Actions des boutons et changements de statut.
  async function onClick(event) {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.tab) {
      activeTab = target.dataset.tab;
      render();
    } else if (target.hasAttribute("data-logout")) {
      await BG.store.logout();
    } else if (target.hasAttribute("data-reset-product")) {
      editingProductId = "";
      removedImageUrls = new Set();
      clearPreviewUrls();
      render();
    } else if (target.hasAttribute("data-reset-category")) {
      editingCategoryId = "";
      render();
    } else if (target.dataset.editProduct) {
      editingProductId = target.dataset.editProduct;
      removedImageUrls = new Set();
      render();
    } else if (target.dataset.toggleProduct) {
      const product = BG.store.product(target.dataset.toggleProduct);
      if (product) await BG.store.saveProduct(Object.assign({}, product, { active: product.active === false }));
    } else if (target.dataset.deleteProduct) {
      const product = BG.store.product(target.dataset.deleteProduct);
      if (product && confirm("Supprimer « " + product.name + " » et ses images Cloudinary ?")) {
        try {
          await BG.store.deleteProduct(product.id);
          BG.toast("Produit supprimé.");
        } catch (error) {
          BG.toast(error.message || "Impossible de supprimer le produit.");
        }
      }
    } else if (target.dataset.editCategory) {
      editingCategoryId = target.dataset.editCategory;
      render();
    } else if (target.dataset.deleteCategory) {
      const category = BG.store.categories().find((item) => item.id === target.dataset.deleteCategory);
      if (category && confirm("Supprimer la catégorie « " + category.name + " » ?")) {
        try {
          await BG.store.deleteCategory(category.id);
          BG.toast("Catégorie supprimée.");
        } catch (error) {
          BG.toast(error.message || "Impossible de supprimer la catégorie.");
        }
      }
    } else if (target.dataset.messageRead) {
      await BG.store.updateMessage(target.dataset.messageRead, { status: "lu" });
    } else if (target.dataset.deleteMessage) {
      if (confirm("Supprimer ce message ?")) await BG.store.deleteMessage(target.dataset.deleteMessage);
    }
  }

  async function onChange(event) {
    const form = event.target.closest("#product-form");
    if (form && event.target.id === "product-images") {
      refreshImagePreview(form);
      return;
    }
    if (form && event.target.matches("[data-remove-image]")) {
      if (event.target.checked) removedImageUrls.add(event.target.value);
      else removedImageUrls.delete(event.target.value);
      refreshImagePreview(form);
      return;
    }
    if (event.target.matches("[data-status]")) {
      const [type, id] = event.target.dataset.status.split(":");
      try {
        await BG.store.updateStatus(type, id, event.target.value);
      } catch (error) {
        BG.toast(error.message || "Impossible de modifier l'état.");
      }
    }
  }

  // Vérifie chaque compte connecté auprès de son document users/{uid}.
  async function handleAuth(user) {
    if (!user) {
      clearPreviewUrls();
      currentUser = null;
      showLogin(loginMessage);
      return;
    }
    if (currentUser && currentUser.uid === user.uid) return;
    try {
      await BG.store.activateAdmin(user);
      currentUser = user;
      loginMessage = "";
      await BG.store.seedIfEmpty();
      await BG.store.listenAdmin();
      render();
    } catch (error) {
      currentUser = null;
      loginMessage = error.message || "Ce compte n'est pas autorisé à administrer le site.";
      try {
        await BG.store.logout();
      } catch (signOutError) {
        console.error("Échec de la déconnexion du compte non autorisé.", signOutError);
      }
      showLogin(loginMessage);
    }
  }

  root.addEventListener("submit", onSubmit);
  root.addEventListener("click", (event) => { onClick(event).catch((error) => BG.toast(error.message)); });
  root.addEventListener("change", (event) => { onChange(event).catch((error) => BG.toast(error.message)); });
  document.addEventListener("bg:data", () => { if (currentUser && !savingProduct) render(); });
  clearPreviewUrls();
  showLogin("");
  BG.start(() => BG.store.watchAuth(handleAuth));
})();
