window.BG = window.BG || {};

BG.chatbot = {
  mount: function () {
    document.body.insertAdjacentHTML("beforeend",
      '<button class="chat-launcher" type="button" aria-expanded="false" aria-controls="chat-panel">BUROBOT</button>' +
      '<section id="chat-panel" class="chat-panel" hidden><header class="chat-head"><div><strong>BUROBOT</strong><span>Assistant BUROGRAPH</span></div>' +
      '<button class="chat-close" type="button" aria-label="Fermer">×</button></header><div class="chat-log" role="log" aria-live="polite"></div>' +
      '<div class="chat-quick"><button type="button">Comment obtenir un devis ?</button><button type="button">Quels sont vos horaires ?</button>' +
      '<button type="button">Livrez-vous partout ?</button></div><form class="chat-form"><label class="sr-only" for="chat-input">Votre message</label>' +
      '<details class="chat-contact"><summary>Coordonnées (facultatif)</summary><input class="chat-contact-name" maxlength="120" placeholder="Nom">' +
      '<input class="chat-contact-phone" maxlength="40" type="tel" placeholder="Téléphone"><input class="chat-contact-email" maxlength="160" type="email" placeholder="E-mail"></details>' +
      '<input id="chat-input" maxlength="500" placeholder="Écrire un message…" autocomplete="off"><button type="submit">Envoyer</button></form></section>');

    const launcher = document.querySelector(".chat-launcher");
    const panel = document.getElementById("chat-panel");
    const log = panel.querySelector(".chat-log");
    const form = panel.querySelector(".chat-form");
    const input = document.getElementById("chat-input");
    const contact = {
      name: panel.querySelector(".chat-contact-name"),
      phone: panel.querySelector(".chat-contact-phone"),
      email: panel.querySelector(".chat-contact-email")
    };
    this.history = readHistory();
    this.history.forEach((entry) => append(log, entry.role, entry.text));
    if (!this.history.length) this.push(log, "bot", "Bonjour, je suis BUROBOT. Je peux vous aider pour un devis, les horaires ou la livraison.");

    launcher.addEventListener("click", () => this.toggle());
    panel.querySelector(".chat-close").addEventListener("click", () => this.close());
    panel.querySelectorAll(".chat-quick button").forEach((button) => {
      button.addEventListener("click", () => this.ask(log, button.textContent));
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      this.ask(log, text, {
        name: contact.name.value,
        phone: contact.phone.value,
        email: contact.email.value
      });
    });
    this.nodes = { launcher: launcher, panel: panel, log: log, input: input };
  },

  toggle: function () {
    const open = this.nodes.panel.hidden;
    this.nodes.panel.hidden = !open;
    this.nodes.launcher.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) this.nodes.input.focus();
  },

  close: function () {
    if (!this.nodes) return;
    this.nodes.panel.hidden = true;
    this.nodes.launcher.setAttribute("aria-expanded", "false");
  },

  ask: async function (log, text, contact) {
    this.push(log, "user", text);
    const reply = matchFaq(text);
    if (reply) {
      this.push(log, "bot", reply);
      return;
    }
    this.push(log, "bot", "Je n'ai pas trouvé de réponse à votre demande.\nVotre message a été transmis à notre équipe.");
    try {
      await BG.store.addMessage(Object.assign({}, contact, {
        message: text,
        subject: "Message BUROBOT",
        source: "contact"
      }));
    } catch (error) {
      console.error(error);
      this.push(log, "bot", "L'enregistrement du message a échoué. Réessayez dans un instant.");
    }
  },

  push: function (log, role, text) {
    append(log, role, text);
    this.history.push({ role: role, text: text, at: new Date().toISOString() });
    this.history = this.history.slice(-40);
    localStorage.setItem("bg_chat", JSON.stringify(this.history));
  }
};

function append(log, role, text) {
  const bubble = document.createElement("div");
  bubble.className = "bubble " + role;
  bubble.textContent = text;
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
}

function readHistory() {
  try {
    const parsed = JSON.parse(localStorage.getItem("bg_chat") || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    return [];
  }
}

function matchFaq(text) {
  const value = BG.norm(text);
  if (/^(bonjour|bonsoir|salut|hello|merci)\b/.test(value) && value.split(/\s+/).length < 4) {
    return "Bonjour. Choisissez une question fréquente, ou décrivez votre besoin.";
  }
  const company = BG.config.company;
  const contact = [company.phone, company.email, company.address].filter(Boolean).join(" — ");
  const faq = [
    { keys: ["devis", "proforma"], answer: 'Ajoutez les produits à votre panier puis cliquez sur « Créer mon devis ».' },
    { keys: ["horaire", "ouvert", "heure", "fermeture"], answer: "Nous sommes ouverts du lundi au vendredi de 8h à 18h." },
    { keys: ["livraison", "livrez", "territoire", "expedition"], answer: "Oui, nous livrons sur toute l'étendue du territoire." },
    { keys: ["paiement", "payer", "virement", "espece"], answer: "Le règlement s'organise avec notre équipe après validation du devis ou de la commande." },
    { keys: ["commander", "commande", "panier"], answer: "Ajoutez les produits au panier, vérifiez les quantités, puis cliquez sur « Passer commande »." },
    { keys: ["stock", "disponible", "rupture"], answer: "Chaque fiche indique « En stock », « Stock faible » ou « Rupture de stock ». Un produit en rupture reste visible, mais il ne peut pas être ajouté au panier." },
    { keys: ["contact", "telephone", "email", "e-mail", "adresse"], answer: (contact ? contact + ". " : "") + "Horaires : " + company.hours + "." }
  ];
  let best = null;
  let score = 0;
  faq.forEach((item) => {
    const hits = item.keys.reduce((count, key) => count + (value.includes(BG.norm(key)) ? 1 : 0), 0);
    if (hits > score) {
      score = hits;
      best = item;
    }
  });
  return score > 0 ? best.answer : null;
}
