window.BG = window.BG || {};

(function () {
  const root = document.getElementById("order-root");
  let orderSubmitted = false;

  function draw(preserve) {
    const previous = {};
    const oldForm = root.querySelector("#order-form");
    if (preserve && oldForm) {
      Array.from(oldForm.querySelectorAll("[name]")).forEach((field) => { previous[field.name] = field.value; });
    }
    const lines = BG.cartLines();
    if (!lines.length) {
      root.innerHTML = '<div class="empty"><h2>Votre panier est vide</h2><p>Ajoutez des produits pour passer commande.</p><a class="btn btn-navy" href="catalogue.html">Voir le catalogue</a></div>';
      return;
    }
    const totals = BG.computeTotals(lines, BG.promo.get());
    root.innerHTML = '<div class="order-layout"><form id="order-form" class="panel form"><h2>Vos coordonnées</h2>' +
      '<label>Nom complet ou structure<input name="name" required maxlength="120"></label>' +
      '<label>E-mail<input name="email" type="email" required maxlength="160"></label>' +
      '<label>Téléphone<input name="phone" type="tel" required maxlength="40"></label>' +
      '<label>Adresse de livraison<textarea name="address" required maxlength="500"></textarea></label>' +
      '<label>Note pour la commande (facultatif)<textarea name="note" maxlength="500"></textarea></label>' +
      '<p class="alert">La commande sera confirmée par notre équipe. Aucun paiement en ligne n’est prélevé sur cette page.</p>' +
      '<p id="order-error" class="stock out" role="alert"></p><button class="btn btn-gold" type="submit">Envoyer la commande</button></form>' +
      '<aside class="summary"><h2>Récapitulatif</h2>' +
      lines.map((line) => '<div><strong>' + BG.esc(line.name) + '</strong><span> × ' + line.qty + ' — ' + BG.money(line.unit * line.qty) + '</span></div>').join("") +
      BG.totalsHtml(totals) + '<a class="btn btn-ghost" href="panier.html">Retour au panier</a></aside></div>';
    const form = root.querySelector("#order-form");
    form.addEventListener("submit", submitOrder);
    Object.keys(previous).forEach((name) => {
      if (form.elements[name]) form.elements[name].value = previous[name];
    });
  }

  async function submitOrder(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    document.getElementById("order-error").textContent = "";
    try {
      const data = new FormData(form);
      const items = BG.cartLines();
      if (!items.length) throw new Error("Votre panier est vide.");
      const totals = BG.computeTotals(items, BG.promo.get());
      const order = await BG.store.placeOrder({
        customer: {
          name: String(data.get("name")).trim(),
          email: String(data.get("email")).trim(),
          phone: String(data.get("phone")).trim(),
          address: String(data.get("address")).trim()
        },
        note: String(data.get("note") || "").trim(),
        items: items,
        totals: totals
      });
      orderSubmitted = true;
      localStorage.setItem("bg_last_order", order.number);
      root.innerHTML = '<section class="panel stack"><p class="eyebrow">Demande enregistrée</p><h2>Merci, votre commande ' +
        BG.esc(order.number) + ' a bien été transmise.</h2><p>Notre équipe vous contactera pour confirmer la disponibilité, la livraison et les modalités de règlement.</p>' +
        '<p><strong>Total estimé : ' + BG.money(totals.total) + '</strong></p><div class="actions"><a class="btn btn-gold" href="paiement.html">Voir les informations de paiement</a>' +
        '<a class="btn btn-ghost" href="compte.html">Mes documents</a><a class="btn btn-navy" href="catalogue.html">Continuer mes achats</a></div></section>';
    } catch (error) {
      document.getElementById("order-error").textContent = error.message || "L’enregistrement de la commande a échoué.";
      submit.disabled = false;
    }
  }

  document.addEventListener("bg:data", () => { if (!orderSubmitted) draw(true); });
  BG.start(draw);
})();
