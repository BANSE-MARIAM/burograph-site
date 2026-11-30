window.BG = window.BG || {};

(function () {
  let timer = 0;
  let index = 0;

  function renderProducts(mode) {
    const products = BG.store.products();
    let list = products.slice();
    if (mode === "views") list.sort((a, b) => (b.views || 0) - (a.views || 0));
    else if (mode === "new") list = list.filter((item) => item.isNew);
    else list.sort((a, b) => (b.sales || 0) - (a.sales || 0));
    const grid = document.getElementById("trend-grid");
    grid.innerHTML = list.slice(0, 4).map(BG.card).join("") || '<p class="empty">Aucun produit dans cette sélection.</p>';
  }

  function showSlide(track, dots) {
    track.style.transform = "translateX(-" + index * 100 + "%)";
    dots.querySelectorAll("button").forEach((button, dot) => {
      button.setAttribute("aria-current", dot === index ? "true" : "false");
    });
  }

  BG.pages = BG.pages || {};
  BG.pages.home = function () {
    const counts = { scolaire: 0, bureautique: 0, informatique: 0 };
    BG.store.products().forEach((product) => { if (counts[product.category] !== undefined) counts[product.category] += 1; });
    document.querySelectorAll("[data-count]").forEach((node) => {
      node.textContent = counts[node.dataset.count] + " produits";
    });

    const root = document.getElementById("promo-root");
    const slides = BG.promos;
    root.innerHTML = '<div class="promo-track">' + slides.map((slide) =>
      '<article class="promo-slide tone-' + slide.tone + '"><p class="eyebrow">' + BG.esc(slide.kicker) + "</p><h3>" + BG.esc(slide.title) +
      "</h3><p>" + BG.esc(slide.text) + '</p><p><a class="btn ' + (slide.tone === "gold" ? "btn-navy" : "btn-gold") + '" href="' + slide.href + '">Voir l\'offre</a></p></article>'
    ).join("") + '</div><button class="promo-arrow prev" type="button" aria-label="Offre précédente">‹</button><button class="promo-arrow next" type="button" aria-label="Offre suivante">›</button><div class="promo-dots">' +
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

  BG.start(() => BG.pages.home());
})();
