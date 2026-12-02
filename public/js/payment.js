window.BG = window.BG || {};

function renderPayment() {
  const root = document.getElementById("payment-root");
  const number = localStorage.getItem("bg_last_order") || "";
  const phone = BG.config.company.phone;
  const email = BG.config.company.email;
  const contact = [phone, email].filter(Boolean).join(" · ");
  root.innerHTML = '<h2>Règlement de votre commande</h2>' +
    (number ? '<p>Dernière commande : <strong>' + BG.esc(number) + '</strong></p>' : '<p>Aucune commande récente n’est enregistrée sur ce navigateur.</p>') +
    '<p>Le paiement par carte ou portefeuille mobile n’est pas encore activé sur cette boutique. Ne saisissez pas vos coordonnées bancaires ici.</p>' +
    '<p>Notre équipe vous confirmera le montant final et les moyens de règlement disponibles avant tout paiement.</p>' +
    (contact ? '<p>Contact BUROGRAPH : ' + BG.esc(contact) + '</p>' : '<p>Utilisez les coordonnées communiquées par BUROGRAPH lors de la confirmation de votre commande.</p>') +
    '<div class="actions"><a class="btn btn-navy" href="compte.html">Consulter mes documents</a><a class="btn btn-ghost" href="catalogue.html">Retour au catalogue</a></div>';
}

document.addEventListener("bg:data", renderPayment);
BG.start(renderPayment);
