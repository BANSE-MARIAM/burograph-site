window.BG = window.BG || {};

(function () {
  // CATALOGUE INITIAL : modifiez les informations d'un produit ici.
  // Placez les photos dans public/assets. Utilisez image pour une photo, ou images pour une galerie :
  // images: ["assets/photo-1.jpg", "assets/photo 2.jpg"].
  const raw = [
    { id: "cahier-etudiant-200", name: "Cahier étudiant 200 pages", ref: "SCO-CAH-200", category: "scolaire", price: 1800, promoPrice: 1500, stock: 240, sales: 860, views: 2400, isNew: false, image: "assets/A4%20200P.jpg", description: "Cahier grands carreaux, 200 pages, couverture cartonnée. Format A4 adapté à l'école primaire et au collège. Vendu à l'unité, disponible en volume pour les établissements." },
    { id: "cahier-etudiant-288", name: "Cahier étudiant 288 pages", ref: "SCO-ETU-288", category: "scolaire", price: 2800, stock: 500, sales: 0, views: 0, isNew: true, image: "assets/etu%20300p.webp", description: "Cahier étudiant Privilège+ de 288 pages, couverture bleue." },
    { id: "stylo-bic-bleu-50", name: "Stylo BIC Cristal bleu — boîte de 50", ref: "SCO-BIC-50", category: "scolaire", price: 5000, stock: 500, sales: 540, views: 1200, isNew: false, image: "assets/bic%20bleu.webp", description: "Boîte de 50 stylos bille bleu à pointe moyenne. Écriture régulière pour les classes, les secrétariats et les examens." },
    { id: "kit-geometrie", name: "Kit de géométrie 4 pièces", ref: "SCO-GEO-04", category: "scolaire", price: 1500, stock: 35, sales: 120, views: 400, isNew: true, image: "assets/geo.webp", description: "Règle 30 cm, équerre, rapporteur et compas dans une trousse souple. Pour le collège et le lycée." },
    { id: "ardoise-ecolier", name: "Ardoise d'écolier avec craies", ref: "SCO-ARD-01", category: "scolaire", price: 1800, stock: 4, sales: 90, views: 300, isNew: false, image: "assets/ardoise.jpg", description: "Ardoise double face, cadre bois, livrée avec un lot de craies blanches. Usage scolaire quotidien." },
    { id: "cartable-primaire", name: "Cartable primaire renforcé", ref: "SCO-CAR-01", category: "scolaire", price: 12500, stock: 18, sales: 70, views: 500, isNew: false, image: "assets/cartable.jpg", description: "Cartable 38 cm, dos rembourré, bretelles réglables et poche intérieure. Conçu pour le primaire." },
    { id: "crayons-couleur-12", name: "Crayons de couleur — boîte de 12", ref: "SCO-CRY-12", category: "scolaire", price: 1500, stock: 0, sales: 210, views: 800, isNew: false, image: "assets/crayons.jpg", description: "Boîte de 12 crayons de couleur, mine tendre, pour les activités artistiques et le primaire." },
    { id: "ramette-a4-80", name: "Ramette papier A4 80 g — 500 feuilles", ref: "BUR-A4-80", category: "bureautique", price: 4500, stock: 150, sales: 640, views: 1900, isNew: false, image: "assets/a4%2080g.jpg", description: "Papier blanc 80 g/m² pour impression et photocopie. Ramette de 500 feuilles, conditionnement bureau et administration." },
    { id: "classeur-levier", name: "Classeur à levier dos 80 mm", ref: "BUR-CLA-80", category: "bureautique", price: 2200, stock: 60, sales: 200, views: 700, isNew: false, description: "Classeur à levier, dos 80 mm, mécanisme métal, couverture polypropylène. Pour archives et dossiers clients." },
    { id: "agrafeuse-metal", name: "Agrafeuse de bureau métal", ref: "BUR-AGR-01", category: "bureautique", price: 3500, stock: 5, sales: 80, views: 260, isNew: false, description: "Agrafeuse pleine charge, corps métal, capacité 25 feuilles. Livrée avec une bande d'agrafes 24/6." },
    { id: "chemises-100", name: "Chemises cartonnées — lot de 100", ref: "BUR-CHE-100", category: "bureautique", price: 6000, stock: 40, sales: 110, views: 340, isNew: false, description: "Lot de 100 chemises cartonnées 24 × 32 cm pour le classement des copies, factures et courriers." },
    { id: "calculatrice-bureau", name: "Calculatrice de bureau 12 chiffres", ref: "BUR-CAL-12", category: "bureautique", price: 8500, stock: 22, sales: 60, views: 280, isNew: true, description: "Calculatrice de bureau 12 chiffres, grand affichage, alimentation solaire et pile. Pour caisse et comptabilité." },
    { id: "papier-a3", name: "Ramette papier A3 80 g", ref: "BUR-A3-80", category: "bureautique", price: 9000, stock: 25, sales: 40, views: 190, isNew: false, description: "Papier A3 80 g/m², 500 feuilles. Plans, affiches internes et impressions grand format." },
    { id: "hp-250-g9", name: "Ordinateur HP 250 G9", ref: "INF-HP-250G9", category: "informatique", price: 350000, stock: 8, sales: 15, views: 960, isNew: false, description: "PC portable 15,6 pouces pour l'administration, les salles informatiques et les entreprises. Processeur Intel Core i5, 8 Go de mémoire, SSD 512 Go, Windows prêt à l'emploi." },
    { id: "imprimante-hp-laser", name: "Imprimante HP LaserJet", ref: "INF-HP-LJ", category: "informatique", price: 210000, promoPrice: 185000, stock: 6, sales: 12, views: 740, isNew: false, description: "Imprimante laser monochrome, recto verso, réseau. Volume mensuel adapté aux bureaux, écoles et administrations." },
    { id: "imprimante-canon", name: "Imprimante Canon PIXMA", ref: "INF-CN-PIX", category: "informatique", price: 85000, stock: 10, sales: 18, views: 620, isNew: false, description: "Imprimante jet d'encre couleur pour documents, supports pédagogiques et photos. Connexion USB." },
    { id: "cartouche-hp-305", name: "Cartouche HP 305 noire", ref: "INF-HP-305N", category: "informatique", price: 12000, stock: 3, sales: 300, views: 1500, isNew: false, description: "Cartouche d'encre noire HP 305 d'origine. À tenir en stock pour les imprimantes de secrétariat." },
    { id: "ram-ddr4-8", name: "Mémoire RAM DDR4 8 Go", ref: "INF-RAM-8", category: "informatique", price: 22000, stock: 14, sales: 40, views: 410, isNew: true, description: "Barrette DDR4 8 Go pour poste de travail. Idéale pour accélérer un ordinateur de bureau existant." },
    { id: "onduleur-650", name: "Onduleur 650 VA", ref: "INF-OND-650", category: "informatique", price: 45000, stock: 7, sales: 11, views: 220, isNew: false, description: "Onduleur 650 VA avec prises protégées. Protège ordinateurs et caisses enregistreuses contre les coupures." },
    { id: "cle-usb-64", name: "Clé USB 64 Go", ref: "INF-USB-64", category: "informatique", price: 6000, stock: 50, sales: 95, views: 380, isNew: false, description: "Clé USB 3.0, 64 Go, pour l'échange de fichiers entre services, classes et prestataires." },
    { id: "pack-clavier-souris", name: "Pack clavier et souris USB", ref: "INF-KS-01", category: "informatique", price: 9000, stock: 0, sales: 55, views: 290, isNew: false, description: "Ensemble clavier AZERTY et souris filaires USB. Remplacement simple pour les postes collectifs." }
  ];

  // Prépare les produits utilisés par le catalogue et ajoute les valeurs par défaut.
  // La propriété image est conservée pour afficher la photo définie plus haut.
  BG.seed = raw.map(function (product) {
    const imageUrls = Array.isArray(product.images) ? product.images.slice() : (product.image ? [product.image] : []);
    return {
      id: product.id,
      name: product.name,
      ref: product.ref,
      category: product.category,
      price: product.price,
      promoPrice: product.promoPrice || null,
      stock: product.stock,
      sales: product.sales,
      views: product.views,
      brand: /\bHP\b/i.test(product.name) ? "HP" : /\bCanon\b/i.test(product.name) ? "Canon" : /\bBIC\b/i.test(product.name) ? "BIC" : "",
      isNew: !!product.isNew,
      description: product.description,
      imageUrl: product.image || imageUrls[0] || "",
      imageUrls: imageUrls,
      active: true,
      createdAt: "2026-11-01T08:00:00.000Z",
      updatedAt: "2026-11-01T08:00:00.000Z",
      stockHistory: [{ t: "2026-11-01T08:00:00.000Z", stock: product.stock }]
    };
  });

  // Catégories initiales importées dans Firestore lors du premier accès administrateur.
  BG.seedCategories = [
    { id: "scolaire", name: "Scolaire" },
    { id: "bureautique", name: "Bureautique" },
    { id: "informatique", name: "Informatique" }
  ];

  // OFFRES DE LA PAGE D'ACCUEIL : modifiez le texte, le lien et le style de chaque promotion.
  BG.promos = [
    { kicker: "Rentrée scolaire", title: "Offre sur le cahier étudiant 200 pages", text: "Consultez le prix actuel dans le catalogue.", productId: "cahier-etudiant-200", href: "produit.html?id=cahier-etudiant-200", tone: "gold" },
    { kicker: "Informatique", title: "Promotion sur les imprimantes HP", text: "Découvrez les prix disponibles dans notre catalogue.", productId: "imprimante-hp-laser", href: "produit.html?id=imprimante-hp-laser", tone: "navy" },
    { kicker: "Livraison", title: "Livraison offerte", text: "Pour les écoles, les bureaux et les entreprises, sur toute l'étendue du territoire.", freeShipping: true, href: "catalogue.html", tone: "navy" },
    { kicker: "Saison", title: "Offres spéciales rentrée scolaire", text: "Cahiers, stylos, cartables et kits de géométrie disponibles en volume.", href: "catalogue.html?cat=scolaire", tone: "gold" }
  ];
})();
