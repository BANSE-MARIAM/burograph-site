window.BG = window.BG || {};

(function () {
  let timer = 0;
  let index = 0;
  let trendMode = "sales";

  function renderProducts(mode) {
    trendMode = mode;
    const products = BG.store.products();
    let list = products.slice();
    if (mode === "views") list.sort((a, b) => (b.views || 0) - (a.views || 0));
    else if (mode === "new") list = list.filter((item) => item.isNew);
    else list.sort((a, b) => (b.sales || 0) - (a.sales || 0));
    const grid = document.getElementById("trend-grid");
    grid.innerHTML = list.slice(0, 4).map(BG.card).join("") || '<p class="empty">Aucun produit dans cette sélection.</p>';
  }

  function renderCategories() {
    const counts = {};
    BG.store.categories().forEach((category) => { counts[category.id] = 0; });
    BG.store.products().forEach((product) => {
      if (counts[product.category] !== undefined) counts[product.category] += 1;
    });
    const icons = { scolaire: "book", bureautique: "desk", informatique: "screen" };
    document.getElementById("home-categories").innerHTML = BG.store.categories().map((category) =>
      '<a class="cat-card" href="catalogue.html?cat=' + encodeURIComponent(category.id) + '">' +
      '<span aria-hidden="true">' + BG.icon(icons[category.id] || "box") + '</span><h3>' + BG.esc(category.name) +
      '</h3><p>' + BG.esc(category.description || "Découvrez nos produits dans cette catégorie.") + '</p><small>' +
      (counts[category.id] || 0) + " produits</small></a>"
    ).join("");
  }

  function promoDetails(slide) {
    if (slide.productId) {
      const product = BG.store.product(slide.productId);
      return {
        title: slide.title,
        text: product ? product.name + " : " + BG.money(BG.priceOf(product)) + "." : "Consultez les produits disponibles au catalogue.",
        href: product ? "produit.html?id=" + encodeURIComponent(product.id) : "catalogue.html"
      };
    }
    if (slide.freeShipping) {
      const amount = new Intl.NumberFormat("fr-FR").format(BG.config.freeShippingFrom);
      return {
        title: "Livraison offerte dès " + amount + " " + BG.config.currency,
        text: slide.text,
        href: slide.href
      };
    }
    return { title: slide.title, text: slide.text, href: slide.href };
  }

  function refreshPromoDetails() {
    const root = document.getElementById("promo-root");
    if (!root) return;
    root.querySelectorAll(".promo-slide").forEach((node, slideIndex) => {
      const details = promoDetails(BG.promos[slideIndex]);
      node.querySelector("h3").textContent = details.title;
      node.querySelector("p:nth-of-type(2)").textContent = details.text;
      node.querySelector("a").href = details.href;
    });
  }

  function showSlide(track, dots) {
    track.style.transform = "translateX(-" + index * 100 + "%)";
    dots.querySelectorAll("button").forEach((button, dot) => {
      button.setAttribute("aria-current", dot === index ? "true" : "false");
    });
  }

  BG.pages = BG.pages || {};
  BG.pages.home = function () {
    renderCategories();

    const root = document.getElementById("promo-root");
    const slides = BG.promos;
    root.innerHTML = '<div class="promo-track">' + slides.map((slide, slideIndex) => {
      const details = promoDetails(slide);
      return '<article class="promo-slide tone-' + slide.tone + '" data-promo-index="' + slideIndex + '"><p class="eyebrow">' +
        BG.esc(slide.kicker) + "</p><h3>" + BG.esc(details.title) + "</h3><p>" + BG.esc(details.text) +
        '</p><p><a class="btn ' + (slide.tone === "gold" ? "btn-navy" : "btn-gold") + '" href="' + BG.esc(details.href) +
        '">Voir l\'offre</a></p></article>';
    }).join("") + '</div><button class="promo-arrow prev" type="button" aria-label="Offre précédente">‹</button><button class="promo-arrow next" type="button" aria-label="Offre suivante">›</button><div class="promo-dots">' +
      slides.map((_, dot) => '<button type="button" aria-label="Offre ' + (dot + 1) + '"></button>').join("") + "</div>";

    const track = root.querySelector(".promo-track");
    const dots = root.querySelector(".promo-dots");
    const go = (next) => {
      index = (next + slides.length) % slides.length;
      showSlide(track, dots);
    };
    root.querySelector(".next").addEventListener("click", () => go(index + 1));
    root.querySelector(".prev").addEventListener("click", () => go(index - 1));
    dots.querySelectorAll("button").forEach((button, dot) => button.addEventListener("click", () => go(dot)));
    showSlide(track, dots);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const play = () => {
      clearInterval(timer);
      if (!reduced) timer = setInterval(() => go(index + 1), 5000);
    };
    play();
    root.addEventListener("mouseenter", () => clearInterval(timer));
    root.addEventListener("mouseleave", play);
    root.addEventListener("focusin", () => clearInterval(timer));
    root.addEventListener("focusout", play);

    const tabs = document.getElementById("trend-tabs");
    tabs.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      tabs.querySelectorAll("button").forEach((item) => item.setAttribute("aria-selected", item === button ? "true" : "false"));
      renderProducts(button.dataset.trend);
    });
    renderProducts("sales");
  };

  document.addEventListener("bg:data", () => {
    const root = document.getElementById("home-categories");
    if (!root) return;
    renderCategories();
    renderProducts(trendMode);
    refreshPromoDetails();
  });

  BG.start(() => BG.pages.home());
})();
