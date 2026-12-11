# Worker Cloudinary de BUROGRAPH

Cette Worker signe les envois et suppressions d’images Cloudinary après avoir vérifié le jeton Firebase et le rôle `admin` dans `users/{uid}`. Elle peut aussi envoyer le récapitulatif d’un devis par e-mail au client propriétaire avec Resend. Les secrets Cloudinary et Resend restent dans la Worker.

Pour `send-quote-email`, la Worker vérifie que le devis appartient au client connecté, puis envoie par Resend sa référence, sa date, les coordonnées client, les lignes de produits et les montants TTC. Aucun PDF de devis n’est téléversé ou joint. Le client peut imprimer le devis affiché sur le site ou l’enregistrer en PDF depuis la boîte de dialogue d’impression du navigateur.

## Configuration et déploiement

1. Créez dans Firebase Authentication le compte `mariambane78@gmail.com` avec Email/Mot de passe.
2. Depuis la racine du site, déployez d'abord les règles :

   ```powershell
   firebase deploy --only firestore:rules --project buro-graph
   ```

3. Connectez ce compte à `/admin.html`. Si son adresse n'est pas encore vérifiée, le site envoie un lien de vérification. Après vérification et reconnexion, le site crée automatiquement `users/{uid}` avec `role: "admin"`. Aucun autre compte ne peut s'attribuer ce rôle.
4. Dans Cloudinary, notez le **Cloud name**, l'**API Key** et l'**API Secret**. Modifiez `wrangler.toml` : renseignez `CLOUDINARY_CLOUD_NAME` pour les images produits et vérifiez `FIREBASE_PROJECT_ID`.
5. Depuis ce dossier, utilisez Wrangler puis enregistrez les secrets :

   ```powershell
   npx wrangler secret put CLOUDINARY_API_KEY
   npx wrangler secret put CLOUDINARY_API_SECRET
   ```

6. Dans Resend, vérifiez un domaine expéditeur, renseignez `RESEND_FROM_EMAIL` dans `wrangler.toml`, puis ajoutez la clé API comme secret Worker :

   ```powershell
   npx wrangler secret put RESEND_API_KEY
   npx wrangler deploy
   ```

   La clé API est saisie à l'invite Wrangler; ne la placez jamais dans `config.js` ni dans le dépôt.
7. Copiez l'URL de la Worker publiée dans `public/js/config.js`, dans `BG.config.cloudinary.workerUrl`, et mettez le même Cloud name dans `BG.config.cloudinary.cloudName`.
8. Depuis la racine du projet, déployez le site :

   ```powershell
   firebase deploy --only hosting --project buro-graph
   ```

Si le provisionnement automatique échoue, le document peut être créé manuellement dans Firestore : collection `users`, document ID égal au UID Firebase Auth, champ chaîne `role: "admin"`. Ne rendez jamais ce document modifiable par d'autres comptes.

Les appels du navigateur envoient le jeton d'identité Firebase à la Worker. La Worker vérifie sa signature et relit le document utilisateur avec les règles Firestore. N'ajoutez pas l'API Secret Cloudinary à `config.js` ni au dépôt.
