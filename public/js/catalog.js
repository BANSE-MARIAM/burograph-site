window.BG = window.BG || {};

(function () {
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get("q") || "",
    cat: params.get("cat") || "tous",
    sort: "sales",
    availability: "all",
    brand: "",
    minPrice: "",
    maxPrice: "",
    ready: false
  };

  function syncUrl() {
    const url = new URL(location.href);
    if (state.q) url.searchParams.set("q", state.q);
    else url.searchParams.delete("q");
    if (state.cat && state.cat !== "tous") url.searchParams.set("cat", state.cat);
    else url.searchParams.delete("cat");
    history.replaceState({}, "", url);
  }

  function render() {
    let list = BG.store.products().filter((product) => {
      const brand = BG.brandOf(product);
      if (!BG.matchesSearch(product, state.q)) return false;
      if (state.cat !== "tous" && product.category !== state.cat) return false;
      if (state.availability === "stock" && product.stock <= 0) return false;
      if (state.availability === "low" && (product.stock <= 0 || product.stock > BG.config.lowStock)) return false;
      if (state.brand && brand !== state.brand) return false;
      if (state.minPrice !== "" && BG.priceOf(product) < Number(state.minPrice)) return false;
      if (state.maxPrice !== "" && BG.priceOf(product) > Number(state.maxPrice)) return false;
      return true;
    });
    const sorters = {
      sales: (a, b) => (b.sales || 0) - (a.sales || 0),
      views: (a, b) => (b.views || 0) - (a.views || 0),
      new: (a, b) => Number(b.isNew) - Number(a.isNew) || (b.views || 0) - (a.views || 0),
      "price-asc": (a, b) => BG.priceOf(a) - BG.priceOf(b),
      "price-desc": (a, b) => BG.priceOf(b) - BG.priceOf(a),
      name: (a, b) => a.name.localeCompare(b.name, "fr")
    };
    list.sort(sorters[state.sort] || sorters.sales);
    const title = state.cat === "tous" ? "Catalogue" : BG.categoryLabel(state.cat);
    document.getElementById("cat-title").textContent = title;
    document.title = title + " — BUROGRAPH";
    document.getElementById("result-count").textContent = list.length + " produit" + (list.length > 1 ? "s" : "");
    document.getElementById("catalog-grid").innerHTML = list.map(BG.card).join("");
    document.getElementById("catalog-empty").hidden = list.length > 0;
    document.querySelectorAll("#chips a").forEach((link) => {
      link.setAttribute("aria-current", link.dataset.cat === state.cat ? "page" : "false");
    });
  }

  function renderChips() {
    const chips = document.getElementById("chips");
    const categories = [["tous", "Tout"]].concat(BG.store.categories().map((category) => [category.id, category.name]));
    chips.innerHTML = categories.map(([id, label]) => {
      const url = new URL("catalogue.html", location.href);
      if (id !== "tous") url.searchParams.set("cat", id);
      if (state.q) url.searchParams.set("q", state.q);
      return '<a class="chip" data-cat="' + BG.esc(id) + '" href="' + url.pathname.split("/").pop() + url.search + '">' + BG.esc(label) + "</a>";
    }).join("");
  }

  function renderBrands() {
    const select = document.getElementById("brand");
    const selected = state.brand;
    const brands = Array.from(new Set(BG.store.products().map(BG.brandOf).filter(Boolean))).sort((a, b) => a.localeCompare(b, "fr"));
    select.innerHTML = '<option value="">Toutes les marques</option>' +
      brands.map((brand) => '<option value="' + BG.esc(brand) + '">' + BG.esc(brand) + "</option>").join("");
    if (brands.includes(selected)) select.value = selected;
    else state.brand = "";
  }

  BG.onCatalogSearch = function (value) {
    state.q = value;
    if (!state.ready) return;
    syncUrl();
    render();
  };

  BG.pages = BG.pages || {};
  BG.pages.catalog = function () {
    state.ready = true;
    renderChips();
    document.getElementById("sort").addEventListener("change", (event) => {
      state.sort = event.target.value;
      render();
    });
    document.getElementById("availability").addEventListener("change", (event) => {
      state.availability = event.target.value;
      render();
    });
    renderBrands();
    document.getElementById("brand").addEventListener("change", (event) => {
      state.brand = event.target.value;
      render();
    });
    document.getElementById("min-price").addEventListener("input", (event) => {
      state.minPrice = event.target.value;
      render();
    });
    document.getElementById("max-price").addEventListener("input", (event) => {
      state.maxPrice = event.target.value;
      render();
    });
    render();
  };

  document.addEventListener("bg:data", () => {
    if (!state.ready) return;
    renderChips();
    renderBrands();
    render();
  });

  BG.start(() => BG.pages.catalog());
})();
