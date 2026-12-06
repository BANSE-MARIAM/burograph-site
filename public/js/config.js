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
    whatsapp: "",
    email: "",
    address: "",
    socialNetworks: {},
    hours: "Lundi – vendredi, 8h – 18h",
    delivery: "Livraison sur toute l'étendue du territoire"
  },
  tvaRate: 0.18,
  lowStock: 5,
  freeShippingFrom: 50000,
  shippingFee: 2500,
  currency: "FCFA",
  quoteValidityDays: 15,
  adminEmail: "mariambanse78@gmail.com",
  promoCodes: {
    RENTREE10: 0.1
  },
  firebase: {
    apiKey: "AIzaSyA9jeCYIT41Phx0OSfhXUt4s2eEXgcKZGQ",
    authDomain: "buro-graph.firebaseapp.com",
    projectId: "buro-graph",
    messagingSenderId: "456299695964",
    appId: "1:456299695964:web:86fa0a6219e7a03c2a3b99",
    measurementId: "G-TV5J32SJEF"
  },
 cloudinary: {
  cloudName: "eavfp9v4",
  workerUrl: "https://burograph-cloudinary.mariambanse877.workers.dev"
},
  emailjs: {
    publicKey: "",
    serviceId: "",
    templateId: ""
  }
};
