window.BG = window.BG || {};

(function () {
  let timer = 0;
  let index = 0;
  let trendMode = "sales";
  let counterObserver = null;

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
    BG.orderedCategories().forEach((category) => { counts[category.id] = 0; });
    BG.store.products().forEach((product) => {
      if (counts[product.category] !== undefined) counts[product.category] += 1;
    });
    document.getElementById("home-categories").innerHTML = BG.orderedCategories().map((category) => {
      const product = BG.store.products().find((item) => item.category === category.id && BG.productImages(item).length);
      const visual = product
        ? BG.productImage(product, "cat-photo")
        : BG.productPlaceholder({ category: category.id });
      return '<a class="cat-card" href="catalogue.html?cat=' + encodeURIComponent(category.id) + '">' +
        '<span class="cat-backdrop">' + visual + '<span class="cat-overlay"></span></span><span class="cat-content">' +
        '<span class="cat-count">' + (counts[category.id] || 0) + ' produits</span><strong>' + BG.esc(category.name) +
        '</strong><span>Découvrir la sélection <span aria-hidden="true">→</span></span></span></a>';
    }).join("");
  }

  function promoDetails(slide) {
    if (slide.productId) {
      const product = BG.store.product(slide.productId);
      return {
        title: slide.title,
        text: product ? product.name + " : " + BG.money(BG.priceOf(product)) + "." : "Consultez les produits disponibles au catalogue.",
        href: product ? "produit.html?id=" + encodeURIComponent(product.id) : "catalogue.html",
        product: product,
        image: product && BG.productImages(product)[0] || "",
        oldPrice: product && product.price,
        price: product && BG.priceOf(product)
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

  function renderPromotions() {
    const root = document.getElementById("promo-root");
    if (!root) return;
    clearInterval(timer);
    const slides = BG.promos.filter((slide) => {
      if (!slide.productId) return false;
      const product = BG.store.product(slide.productId);
      return product && BG.priceOf(product) < product.price;
    });
    if (!slides.length) {
      root.innerHTML = '<div class="promo-empty"><strong>Offres BUROGRAPH</strong><span>Découvrez nos sélections et tarifs dans le catalogue.</span>' +
        '<a class="btn btn-primary" href="catalogue.html">Voir le catalogue</a></div>';
      return;
    }
    root.innerHTML = '<div class="promo-track">' + slides.map((slide, slideIndex) => {
      const details = promoDetails(slide);
      const image = details.image || slide.image || ["assets/pub.jpg", "assets/pub3.jpg", "assets/pub2.jpg"][slideIndex % 3];
      const imageMarkup = details.product
        ? (details.image ? BG.productImage(details.product, "promo-photo") : BG.productPlaceholder(details.product))
        : '<img class="promo-photo" src="' + BG.esc(image) + '" alt="" loading="lazy" decoding="async">';
      const saving = details.oldPrice && details.price && details.price < details.oldPrice
        ? '<span class="promo-saving">−' + Math.round((1 - details.price / details.oldPrice) * 100) + ' %</span>'
        : "";
      const pricing = details.oldPrice
        ? '<div class="promo-pricing">' + (details.price < details.oldPrice ? '<s>' + BG.money(details.oldPrice) + '</s>' : '') +
          '<strong>' + BG.money(details.price) + '</strong></div>'
        : '<span class="promo-note">Pour les écoles, les bureaux et les entreprises</span>';
      return '<article class="promo-slide tone-' + BG.esc(slide.tone) + '" data-promo-index="' + slideIndex + '">' +
        '<div class="promo-image">' + imageMarkup + '</div><div class="promo-copy"><p class="eyebrow">' +
        BG.esc(slide.kicker) + '</p>' + saving + '<h3>' + BG.esc(details.title) + '</h3><p>' + BG.esc(details.text) +
        '</p>' + pricing + '<a class="btn btn-primary" href="' + BG.esc(details.href) + '">' +
        (details.product ? "Découvrir le produit" : "Découvrir l'offre") + ' <span aria-hidden="true">→</span></a></div></article>';
    }).join("") + '</div><button class="promo-arrow prev" type="button" aria-label="Offre précédente">‹</button><button class="promo-arrow next" type="button" aria-label="Offre suivante">›</button><div class="promo-dots">' +
      slides.map((_, dot) => '<button type="button" aria-label="Afficher l’offre ' + (dot + 1) + '"></button>').join("") + "</div>";

    index = index % slides.length;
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
    const resume = () => {
      clearInterval(timer);
      if (!reduced) timer = setInterval(() => go(index + 1), 6500);
    };
    root.onmouseenter = () => clearInterval(timer);
    root.onmouseleave = resume;
    root.onfocusin = () => clearInterval(timer);
    root.onfocusout = resume;
    resume();
  }

  function animateCounters() {
    const counters = document.querySelectorAll("[data-count]");
    if (!counters.length) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reveal = (node) => {
      const target = Number(node.dataset.count);
      if (reduced) {
        node.textContent = "+" + target.toLocaleString("fr-FR");
        return;
      }
      const start = performance.now();
      const duration = 850;
      const step = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        node.textContent = "+" + Math.round(target * eased).toLocaleString("fr-FR");
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if (!("IntersectionObserver" in window) || reduced) {
      counters.forEach(reveal);
      return;
    }
    if (counterObserver) counterObserver.disconnect();
    counterObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        counterObserver.unobserve(entry.target);
      });
    }, { threshold: 0.4 });
    counters.forEach((counter) => counterObserver.observe(counter));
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

    renderPromotions();
    animateCounters();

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
    renderPromotions();
  });

  BG.start(() => BG.pages.home());
})();
