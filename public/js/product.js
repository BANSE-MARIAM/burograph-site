window.BG = window.BG || {};

(function () {
  BG.pages = BG.pages || {};
  BG.pages.product = async function () {
    const root = document.getElementById("product-root");
    const id = new URLSearchParams(location.search).get("id");
    const product = BG.store.product(id);
    if (!product) {
      root.innerHTML = '<div class="page-head"><h1>Produit introuvable</h1><p class="lead">Ce produit n\'est plus au catalogue.</p><p><a class="btn btn-navy" href="catalogue.html">Retour au catalogue</a></p></div>';
      return;
    }
    BG.store.bumpView(product.id).catch((error) => console.error(error));
    const stock = BG.stockMeta(product.stock);
    const price = BG.priceOf(product);
    const promo = price < product.price;
    const related = BG.store.products().filter((item) => item.category === product.category && item.id !== product.id).slice(0, 4);
    const images = BG.productImages(product);
    const thumbnails = images.length > 1 ? '<div class="product-thumbnails" aria-label="Photos du produit">' +
      images.map((src, index) => '<button class="product-thumbnail' + (index === 0 ? ' is-active' : '') +
        '" type="button" data-gallery-image="' + index + '" aria-label="Afficher la photo ' + (index + 1) +
        '" aria-pressed="' + (index === 0 ? "true" : "false") + '"><img src="' + BG.esc(src) +
        '" alt="" loading="lazy" decoding="async" onerror="BG.imageFallback(this, \'' + BG.esc(product.category || "") + '\')"></button>').join("") +
      "</div>" : "";
    root.innerHTML = '<article class="product"><div class="product-media"><div class="product-visual" id="product-main-visual">' + BG.visual(product) +
      '</div>' + thumbnails + '</div><div><p class="eyebrow">' +
      BG.esc(BG.categoryLabel(product.category)) + '</p><h1>' + BG.esc(product.name) + '</h1><p class="ref">Réf. ' + BG.esc(product.ref) +
      (BG.brandOf(product) ? " · " + BG.esc(BG.brandOf(product)) : "") + '</p><p class="price">' + (promo ? "<s>" + BG.money(product.price) + "</s>" : "") + "<strong>" + BG.money(price) +
      '</strong></p><p class="stock ' + stock.cls + '">' + BG.esc(stock.label) + "</p><p>" + BG.esc(product.description) +
      '</p><div class="product-actions"><label class="qty"><span class="sr-only">Quantité</span><button type="button" id="qty-dec" aria-label="Diminuer">−</button>' +
      '<input id="qty" inputmode="numeric" value="1" aria-label="Quantité"><button type="button" id="qty-inc" aria-label="Augmenter">+</button></label>' +
      '<button class="btn btn-navy" type="button" data-add="' + BG.esc(product.id) + '" data-qty-for="#qty"' + (stock.canBuy ? "" : " disabled") + '>Ajouter au panier</button>' +
      '<button class="btn btn-gold" type="button" id="to-quote"' + (stock.canBuy ? "" : " disabled") + ">Créer un devis</button></div></div></article>" +
      '<section class="related"><div class="section-head"><h2>Dans la même catégorie</h2><a href="catalogue.html?cat=' + BG.esc(product.category) + '">Voir tout</a></div><div class="grid">' +
      related.map(BG.card).join("") + "</div></section>";
    document.title = product.name + " — BUROGRAPH";
    root.querySelectorAll("[data-gallery-image]").forEach((button) => {
      button.addEventListener("click", () => {
        const image = images[Number(button.dataset.galleryImage)];
        if (!image) return;
        document.getElementById("product-main-visual").innerHTML =
          '<img src="' + BG.esc(image) + '" alt="' + BG.esc(product.name) + '">';
        root.querySelectorAll("[data-gallery-image]").forEach((thumbnail) => {
          const active = thumbnail === button;
          thumbnail.classList.toggle("is-active", active);
          thumbnail.setAttribute("aria-pressed", active ? "true" : "false");
        });
      });
    });
    const qty = document.getElementById("qty");
    const max = Math.max(product.stock, 1);
    document.getElementById("qty-dec").addEventListener("click", () => { qty.value = String(Math.max(1, Number(qty.value) - 1)); });
    document.getElementById("qty-inc").addEventListener("click", () => { qty.value = String(Math.min(max, Number(qty.value) + 1)); });
    document.getElementById("to-quote").addEventListener("click", () => {
      try {
        BG.store.setQty(product.id, Math.min(max, Math.max(1, Number(qty.value) || 1)));
        location.href = "devis.html";
      } catch (error) {
        BG.toast(error.message);
      }
    });
  };

  document.addEventListener("bg:data", () => {
    if (document.getElementById("product-root")) BG.pages.product();
  });

  BG.start(() => BG.pages.product());
})();
