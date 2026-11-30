window.BG = window.BG || {};

/*
  Réglages BUROGRAPH.
  Laissez les clés Firebase et EmailJS vides pour le mode démonstration
  (données enregistrées dans le navigateur). Remplissez-les pour le cloud.
*/
BG.config = {
  company: {
    name: "BUROGRAPH",
    tagline: "Scolaire | Bureautique | Informatique",
    slogan: "Votre partenaire en fournitures scolaires, bureautiques et solutions informatiques.",
    phone: "",
    email: "",
    address: "",
    hours: "Lundi – vendredi, 8h – 18h",
    delivery: "Livraison sur toute l'étendue du territoire"
  },
  tvaRate: 0.18,
  lowStock: 5,
  freeShippingFrom: 50000,
  shippingFee: 2500,
  quoteValidityDays: 15,
  promoCodes: {
    RENTREE10: 0.1
  },
  demoAdmin: {
    email: "admin@burograph.com",
    password: "Burograph#2026"
  },
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  },
  emailjs: {
    publicKey: "",
    serviceId: "",
    templateId: ""
  }
};
