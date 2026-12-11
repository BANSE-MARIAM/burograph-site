window.BG = window.BG || {};

BG.start(function () {
  renderContactDetails();
  document.addEventListener("bg:data", renderContactDetails);
});

const contactForm = document.getElementById("contact-form");
const contactStatus = document.getElementById("contact-status");
const contactSubmit = contactForm.querySelector('[type="submit"]');

contactForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!contactForm.reportValidity()) return;

  const data = new FormData(contactForm);
  const firstName = String(data.get("firstName") || "").trim();
  const lastName = String(data.get("lastName") || "").trim();
  const controls = Array.from(contactForm.elements).filter((control) => control !== contactSubmit);
  contactSubmit.disabled = true;
  contactSubmit.textContent = "Envoi en cours…";
  controls.forEach((control) => { control.disabled = true; });
  contactStatus.hidden = true;

  try {
    await BG.store.init();
    if (BG.store.mode !== "firebase") {
      showContactStatus("error", "L’envoi est momentanément indisponible. Merci de réessayer plus tard.");
      return;
    }

    await BG.store.addMessage({
      firstName: firstName,
      lastName: lastName,
      name: [firstName, lastName].filter(Boolean).join(" "),
      phone: data.get("phone"),
      email: data.get("email"),
      subject: data.get("subject"),
      message: data.get("message"),
      source: "contact-form"
    });
    contactForm.reset();
    showContactStatus("success", "Merci, votre demande a bien été envoyée. Notre équipe vous répondra dès que possible.");
  } catch (error) {
    console.error("Impossible d’enregistrer la demande de contact dans Firestore.", error);
    showContactStatus("error", "Votre demande n’a pas pu être envoyée. Vérifiez votre connexion et réessayez.");
  } finally {
    contactSubmit.disabled = false;
    contactSubmit.textContent = "Envoyer ma demande";
    controls.forEach((control) => { control.disabled = false; });
  }
});

function showContactStatus(type, message) {
  contactStatus.className = "contact-status contact-status--" + type;
  contactStatus.textContent = message;
  contactStatus.hidden = false;
}

function renderContactDetails() {
  const company = BG.config.company || {};
  const phone = String(company.phone || "").trim();
  const phoneDigits = phone.replace(/\D/g, "");
  const phoneHref = phoneDigits ? (phone.startsWith("+") ? "+" : "") + phoneDigits : "";
  const whatsapp = String(company.whatsapp || "").replace(/\D/g, "");
  const email = String(company.email || "").trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const details = document.getElementById("contact-details");
  const actions = document.getElementById("contact-actions");
  const hours = document.getElementById("contact-hours");

  if (!details || !actions || !hours) return;

  const contactItems = [];
  if (phone) {
    contactItems.push(contactDetail("Téléphone", phoneHref
      ? '<a href="tel:' + BG.esc(phoneHref) + '">' + BG.esc(phone) + "</a>"
      : BG.esc(phone)));
  }
  if (whatsapp) {
    contactItems.push(contactDetail("WhatsApp", '<a href="https://wa.me/' + BG.esc(whatsapp) +
      '" target="_blank" rel="noopener noreferrer">Écrivez-nous sur WhatsApp</a>'));
  }
  if (email) {
    contactItems.push(contactDetail("Email", emailValid
      ? '<a href="mailto:' + BG.esc(email) + '">' + BG.esc(email) + "</a>"
      : BG.esc(email)));
  }
  if (company.address) contactItems.push(contactDetail("Adresse", BG.esc(company.address)));
  details.innerHTML = contactItems.length
    ? contactItems.join("")
    : '<p class="contact-empty">Nos coordonnées directes seront bientôt disponibles. En attendant, utilisez le formulaire.</p>';

  const quickActions = [];
  if (phone && phoneHref) {
    quickActions.push('<a class="btn btn-outline" href="tel:' + BG.esc(phoneHref) + '">Appeler</a>');
  }
  if (whatsapp) {
    quickActions.push('<a class="btn btn-outline" href="https://wa.me/' + BG.esc(whatsapp) +
      '?text=' + encodeURIComponent("Bonjour BUROGRAPH, je souhaite obtenir des informations.") +
      '" target="_blank" rel="noopener noreferrer">WhatsApp</a>');
  }
  if (emailValid) {
    quickActions.push('<a class="btn btn-outline" href="mailto:' + BG.esc(email) +
      '?subject=' + encodeURIComponent("Demande d’information — BUROGRAPH") + '">Envoyer un email</a>');
  }
  if (!quickActions.length) {
    quickActions.push('<a class="btn btn-outline" href="#contact-form">Écrire un message</a>');
  }
  actions.innerHTML = quickActions.join("");
  hours.textContent = company.hours || "Horaires à confirmer";
}

function contactDetail(label, value) {
  return '<div class="contact-detail"><span>' + BG.esc(label) + "</span>" +
    (value ? '<strong>' + value + '</strong>' : '<strong class="contact-unavailable">Informations à venir</strong>') +
    "</div>";
}
