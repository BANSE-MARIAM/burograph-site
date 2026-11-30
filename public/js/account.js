window.BG = window.BG || {};

BG.start(function () {
  const root = document.getElementById("account-root");
  if (BG.store.mode === "firebase") {
    root.innerHTML = '<section class="panel stack"><h2>Historique client</h2><p>Les comptes clients et l’historique individuel nécessitent une authentification client, qui n’est pas encore activée. Vos commandes sont enregistrées avec les coordonnées fournies et restent consultables par l’équipe BUROGRAPH.</p>' +
      '<a class="btn btn-navy" href="catalogue.html">Continuer mes achats</a></section>';
    return;
  }
  const orders = BG.store.orders();
  const quotes = BG.store.quotes();
  const quoteRows = quotes.map((quote) => '<article class="panel"><h2>Devis ' + BG.esc(quote.number) + '</h2><p>' +
    BG.formatDateTime(quote.createdAt) + ' · ' + BG.money(quote.totals.total) + '</p><p>' + BG.esc(quote.customer.company) +
    '</p><a class="btn btn-ghost" href="devis.html?quote=' + encodeURIComponent(quote.number) + '">Afficher / imprimer</a></article>');
  const orderRows = orders.map((order) => '<article class="panel"><h2>Commande ' + BG.esc(order.number) + '</h2><p>' +
    BG.formatDateTime(order.createdAt) + ' · ' + BG.money(order.totals.total) + '</p><p>Statut : ' + BG.esc(order.status || "en attente") + '</p></article>');
  root.innerHTML = '<div class="panel stack"><h2>Mes devis</h2>' + (quoteRows.join("") || '<p>Aucun devis enregistré sur cet appareil.</p>') +
    '</div><div class="panel stack"><h2>Mes commandes</h2>' + (orderRows.join("") || '<p>Aucune commande enregistrée sur cet appareil.</p>') +
    '</div><p class="muted">Ces données sont conservées dans le stockage local de ce navigateur en mode démonstration. Évitez les appareils partagés.</p>';
});
