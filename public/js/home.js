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

  function renderPromotions() {
    const root = document.getElementById("promo-root");
    if (!root) return;
    clearInterval(timer);
    const activeProducts = BG.store.products().filter((product) => product.active !== false);
    const promotedProducts = activeProducts.filter((product) => product.promotion === true);
    const isPromotionFallback = promotedProducts.length === 0;
    const slides = isPromotionFallback
      ? activeProducts.slice().sort((first, second) =>
        (Number(second.sales) || 0) - (Number(first.sales) || 0) ||
        (Number(second.views) || 0) - (Number(first.views) || 0)
      ).slice(0, 4)
      : promotedProducts;
    if (!slides.length) {
      root.innerHTML = '<div class="promo-empty"><strong>Offres BUROGRAPH</strong><span>Découvrez les produits disponibles au catalogue.</span>' +
        '<a class="btn btn-primary" href="catalogue.html">Voir le catalogue</a></div>';
      return;
    }
    root.innerHTML = '<div class="promo-track">' + slides.map((product, slideIndex) => {
      const currentPrice = BG.priceOf(product);
      const oldPrice = Number(product.oldPrice) > currentPrice ? Number(product.oldPrice) : Number(product.price);
      const discountPercent = Number(product.discountPercent) ||
        (oldPrice > currentPrice ? Math.round((1 - currentPrice / oldPrice) * 100) : 0);
      const description = String(product.description || "Découvrez ce produit dans notre catalogue.")
        .trim().replace(/\s+/g, " ");
      const shortDescription = description.length > 150 ? description.slice(0, 147).trimEnd() + "…" : description;
      const category = BG.categoryLabel(product.category);
      const stock = BG.stockMeta(product.stock);
      const saving = !isPromotionFallback && discountPercent > 0
        ? '<span class="promo-saving" aria-label="Réduction de ' + discountPercent + ' pour cent"><strong>−' +
          discountPercent + ' %</strong><small>OFFRE</small></span>'
        : '<span class="promo-saving promo-saving-popular"><strong>TOP</strong><small>VENTE</small></span>';
      const pricing = '<div class="promo-pricing">' +
        (!isPromotionFallback && oldPrice > currentPrice
          ? '<div class="promo-old-price"><span>Ancien prix</span><s>' + BG.money(oldPrice) + '</s></div>'
          : '<span class="promo-price-label">Prix à découvrir</span>') +
        '<strong>' + BG.money(currentPrice) + '</strong></div>';
      const imageMarkup = BG.productImages(product).length
        ? BG.productImage(product, "promo-photo")
        : BG.productPlaceholder(product);
      return '<article class="promo-slide" data-promo-index="' + slideIndex + '">' +
        '<div class="promo-copy"><p class="promo-kicker"><span class="promo-kicker-mark"></span>' +
        (isPromotionFallback ? "Les plus populaires" : "Offre du moment") + '<span class="promo-kicker-divider"></span>' +
        BG.esc(category) + '</p><h3>' + BG.esc(product.name) + '</h3><p class="promo-description">' +
        BG.esc(shortDescription) + '</p>' + pricing + '<div class="promo-actions">' +
        '<a class="btn promo-discover" href="produit.html?id=' + encodeURIComponent(product.id) +
        '">Découvrir <span aria-hidden="true">↗</span></a>' +
        '<button class="btn promo-add" type="button" data-add="' + BG.esc(product.id) +
        (stock.canBuy ? "" : " disabled") + '"><span aria-hidden="true">＋</span> ' +
        (stock.canBuy ? "Ajouter au panier" : "Rupture de stock") + '</button></div></div>' +
        '<div class="promo-visual"><span class="promo-orbit promo-orbit-one"></span><span class="promo-orbit promo-orbit-two"></span>' +
        saving + '<div class="promo-product">' + imageMarkup + '</div><span class="promo-visual-caption">BUROGRAPH <i>•</i> ' +
        (isPromotionFallback ? "SÉLECTION CLIENTS" : "SÉLECTION SPÉCIALE") + '</span></div></article>';
    }).join("") + '</div><button class="promo-arrow prev" type="button" aria-label="Offre précédente">‹</button><button class="promo-arrow next" type="button" aria-label="Offre suivante">›</button><div class="promo-dots">' +
      slides.map((_, dot) => '<button type="button" aria-label="Afficher le produit ' + (dot + 1) + '"></button>').join("") + "</div>";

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
    let touchStartX = null;
    root.onpointerdown = (event) => {
      touchStartX = event.pointerType === "touch" ? event.clientX : null;
    };
    root.onpointerup = (event) => {
      if (touchStartX === null) return;
      const distance = event.clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(distance) < 45 || event.target.closest("a, button")) return;
      go(index + (distance < 0 ? 1 : -1));
    };
    root.onpointercancel = () => { touchStartX = null; };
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
