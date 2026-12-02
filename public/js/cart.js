window.BG = window.BG || {};

(function () {
  const root = () => document.getElementById("cart-root");

  function draw() {
    const lines = BG.cartLines();
    if (!lines.length) {
      root().innerHTML = '<div class="empty"><h2>Votre panier est vide</h2><p>Parcourez le catalogue pour équiper une classe, un bureau ou un service informatique.</p><p><a class="btn btn-navy" href="catalogue.html">Voir le catalogue</a></p></div>';
      return;
    }
    const totals = BG.computeTotals(lines, BG.promo.get());
    root().innerHTML = '<div class="cart-layout"><div class="panel">' + lines.map((line) =>
      '<article class="line"><div class="line-visual">' + BG.visual(line) + '</div><div><h3><a href="produit.html?id=' + encodeURIComponent(line.id) + '">' +
      BG.esc(line.name) + '</a></h3><p class="ref">Réf. ' + BG.esc(line.ref) + "</p><p>" + BG.money(line.unit) +
      '</p><div class="qty"><button type="button" data-dec="' + BG.esc(line.id) + '" aria-label="Diminuer">−</button><input data-qty="' +
      BG.esc(line.id) + '" value="' + line.qty + '" inputmode="numeric" aria-label="Quantité pour ' + BG.esc(line.name) + '"><button type="button" data-inc="' +
      BG.esc(line.id) + '" aria-label="Augmenter">+</button></div></div><div class="line-end"><strong>' + BG.money(line.unit * line.qty) +
      '</strong><br><button class="linkish" type="button" data-remove="' + BG.esc(line.id) + '">Supprimer</button></div></article>'
    ).join("") + '</div><aside class="summary"><h2>Total</h2><label>Code promo<input id="promo-code" value="' + BG.esc(BG.promo.get()) +
      '" autocomplete="off"></label><p id="promo-msg" class="muted">' + BG.esc(BG.promoMessage(totals)) + '</p><div id="totals">' +
      BG.totalsHtml(totals) + '</div><p class="muted" id="ship-hint">' + BG.esc(BG.shippingHint(totals)) +
      '</p><a class="btn btn-gold" href="devis.html">Créer mon devis</a><a class="btn btn-navy" href="commande.html">Passer commande</a>' +
      '<p class="muted">Le devis ne valide pas la commande. Les prix sont TTC.</p></aside></div>';
  }

  function refreshTotals() {
    const lines = BG.cartLines();
    const totals = BG.computeTotals(lines, BG.promo.get());
    const totalsNode = document.getElementById("totals");
    if (!totalsNode) return;
    totalsNode.innerHTML = BG.totalsHtml(totals);
    document.getElementById("promo-msg").textContent = BG.promoMessage(totals);
    document.getElementById("ship-hint").textContent = BG.shippingHint(totals);
  }

  BG.pages = BG.pages || {};
  BG.pages.cart = function () {
    const host = root();
    host.addEventListener("click", (event) => {
      const dec = event.target.closest("[data-dec]");
      const inc = event.target.closest("[data-inc]");
      const remove = event.target.closest("[data-remove]");
      try {
        if (dec) BG.store.setQty(dec.dataset.dec, currentQty(dec.dataset.dec) - 1);
        if (inc) BG.store.setQty(inc.dataset.inc, currentQty(inc.dataset.inc) + 1);
        if (remove) BG.store.remove(remove.dataset.remove);
      } catch (error) {
        BG.toast(error.message);
      }
    });
    host.addEventListener("change", (event) => {
      if (!event.target.matches("[data-qty]")) return;
      try { BG.store.setQty(event.target.dataset.qty, Number(event.target.value)); }
      catch (error) { BG.toast(error.message); draw(); }
    });
    host.addEventListener("input", (event) => {
      if (event.target.id !== "promo-code") return;
      BG.promo.set(event.target.value);
      refreshTotals();
    });
    document.addEventListener("bg:cart", draw);
    document.addEventListener("bg:data", draw);
    draw();
  };

  function currentQty(id) {
    const line = BG.store.cart().find((item) => item.id === id);
    return line ? line.qty : 1;
  }

  BG.start(() => BG.pages.cart());
})();
