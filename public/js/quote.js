window.BG = window.BG || {};

(function () {
  const root = document.getElementById("quote-root");
  let displayingQuote = false;

  function drawForm(preserve) {
    const previous = {};
    const oldForm = root.querySelector("#quote-form");
    if (preserve && oldForm) {
      Array.from(oldForm.querySelectorAll("[name]")).forEach((field) => { previous[field.name] = field.value; });
    }
    const lines = BG.cartLines();
    if (!lines.length) {
      root.innerHTML = '<div class="empty"><h2>Votre panier est vide</h2><p>Ajoutez des produits avant de créer un devis.</p><p><a class="btn btn-navy" href="catalogue.html">Voir le catalogue</a></p></div>';
      return;
    }
    const totals = BG.computeTotals(lines, BG.promo.get());
    root.innerHTML = '<div class="quote-layout"><form id="quote-form" class="panel form">' +
      '<h2>Coordonnées du client</h2><label>Nom de la structure<input name="company" required maxlength="120"></label>' +
      '<label>Nom du responsable<input name="contact" required maxlength="120"></label><label>Téléphone<input name="phone" type="tel" required maxlength="40"></label>' +
      '<label>E-mail<input name="email" type="email" required maxlength="160"></label><label>Adresse<textarea name="address" required maxlength="500"></textarea></label>' +
      '<label>RCCM (facultatif)<input name="rccm" maxlength="80"></label><label>NIF (facultatif)<input name="nif" maxlength="80"></label>' +
      '<p class="muted">Les informations sont utilisées pour établir votre facture proforma.</p><button class="btn btn-gold" type="submit">Générer le devis</button>' +
      '<p id="quote-error" class="stock out" role="alert"></p></form><aside class="summary"><h2>Votre sélection</h2>' +
      lines.map((line) => '<div><strong>' + BG.esc(line.name) + '</strong><span> × ' + line.qty + ' — ' + BG.money(line.unit * line.qty) + '</span></div>').join("") +
      BG.totalsHtml(totals) + '<a class="btn btn-ghost" href="panier.html">Modifier le panier</a></aside></div>';
    const form = root.querySelector("#quote-form");
    form.addEventListener("submit", createQuote);
    Object.keys(previous).forEach((name) => {
      if (form.elements[name]) form.elements[name].value = previous[name];
    });
  }

  async function createQuote(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    const errorNode = document.getElementById("quote-error");
    submit.disabled = true;
    errorNode.textContent = "";
    try {
      const data = new FormData(form);
      const items = BG.cartLines();
      if (!items.length) throw new Error("Votre panier est vide.");
      const totals = BG.computeTotals(items, BG.promo.get());
      const quote = await BG.store.createQuote({
        customer: {
          company: String(data.get("company")).trim(),
          contact: String(data.get("contact")).trim(),
          phone: String(data.get("phone")).trim(),
          email: String(data.get("email")).trim(),
          address: String(data.get("address")).trim(),
          rccm: String(data.get("rccm") || "").trim(),
          nif: String(data.get("nif") || "").trim()
        },
        items: items,
        totals: totals,
        status: "en_attente"
      });
      renderQuote(quote);
    } catch (error) {
      errorNode.textContent = error.message || "La création du devis a échoué.";
      submit.disabled = false;
    }
  }

  function renderQuote(quote) {
    displayingQuote = true;
    const customer = quote.customer;
    const totals = quote.totals;
    root.innerHTML = '<div class="actions no-print"><button type="button" class="btn btn-navy" id="quote-print">Imprimer / enregistrer en PDF</button>' +
      '<a class="btn btn-gold" id="quote-email">Préparer un e-mail</a><a class="btn btn-ghost" href="compte.html">Mes documents</a></div>' +
      '<article class="sheet" id="quote-sheet"><div class="sheet-head"><div><p class="eyebrow">BUROGRAPH · ' + BG.esc(BG.config.company.tagline) +
      '</p><h2>FACTURE PROFORMA</h2><p>Référence : <strong>' + BG.esc(quote.number) + '</strong></p><p>Date : ' + BG.formatDate(quote.createdAt) +
      '</p></div><img src="assets/logo-mark.jpg" alt="Logo BUROGRAPH"></div><div class="sheet-parties"><div><strong>BUROGRAPH</strong><p>' +
      BG.esc(BG.config.company.address || "Fournitures scolaires, bureautiques et informatiques") + '</p><p>' + BG.esc(BG.config.company.phone || "") +
      '</p><p>' + BG.esc(BG.config.company.email || "") + '</p></div><div><strong>Client</strong><p>' + BG.esc(customer.company) + '</p><p>' +
      BG.esc(customer.contact) + '</p><p>' + BG.esc(customer.phone) + '</p><p>' + BG.esc(customer.email) + '</p><p>' + BG.esc(customer.address) +
      '</p><p>RCCM : ' + BG.esc(customer.rccm || "—") + ' · NIF : ' + BG.esc(customer.nif || "—") + '</p>' +
      (customer.logo ? '<img class="client-logo" src="' + BG.esc(customer.logo) + '" alt="Logo client">' : "") + '</div></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Référence</th><th>Désignation</th><th class="num">Qté</th><th class="num">Prix unitaire</th><th class="num">Total</th></tr></thead><tbody>' +
      quote.items.map((line) => '<tr><td>' + BG.esc(line.ref) + '</td><td>' + BG.esc(line.name) + '</td><td class="num">' + line.qty +
      '</td><td class="num">' + BG.money(line.unit) + '</td><td class="num">' + BG.money(line.unit * line.qty) + '</td></tr>').join("") +
      '</tbody></table></div><div class="sheet-totals">' + BG.totalsHtml(totals) + '</div><p class="sheet-note">Devis valable ' +
      BG.config.quoteValidityDays + ' jours. Prix TTC en FCFA. Document proforma, non acquitté.</p></article>';
    document.title = quote.number + " — BUROGRAPH";
    document.getElementById("quote-print").addEventListener("click", () => window.print());
    const subject = encodeURIComponent("Facture proforma " + quote.number + " — BUROGRAPH");
    const body = encodeURIComponent("Bonjour " + customer.contact + ",\n\nVeuillez trouver les détails du devis " + quote.number +
      " dans la page BUROGRAPH. Total : " + BG.money(totals.total) + ".\nPour joindre le PDF, utilisez l'impression/enregistrement PDF de votre navigateur.\n\nBUROGRAPH");
    document.getElementById("quote-email").href = "mailto:" + encodeURIComponent(customer.email) + "?subject=" + subject + "&body=" + body;
  }

  document.addEventListener("bg:data", () => {
    if (!displayingQuote) drawForm(true);
  });

  BG.start(() => {
    const quoteNumber = new URLSearchParams(location.search).get("quote");
    if (quoteNumber) {
      BG.store.getCustomerQuote(quoteNumber).then(renderQuote).catch((error) => {
        root.innerHTML = '<section class="panel stack"><p class="stock out" role="alert">' +
          BG.esc(error.message || "Impossible de charger ce devis.") + '</p><a class="btn btn-navy" href="account.html">Retour à mon compte</a></section>';
      });
      return;
    }
    drawForm(false);
  });
})();
