1-Entraîner le modèle de Machine Learning

Avant le tout premier démarrage :
```bash
node scripts/train-model.js

2-Démarrer le système
bash
node server.js
```
Ouvrez ensuite **http://localhost:4000** dans votre navigateur.

La première fois, vous serez invité à **créer le compte administrateur** (votre e-mail + un mot de passe d'au moins 8 caractères). Ce compte pourra ensuite créer d'autres comptes si besoin.

3-Activer les vraies alertes e-mail / SMS

Ouvrez `.env` et remplissez :
- **E-mail** : `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` — avec un compte Gmail (mot de passe d'application) ou tout autre fournisseur SMTP.
- **SMS** : `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` — créez un compte gratuit sur twilio.com.

Redémarrez le serveur (`Ctrl+C` puis `node server.js`), puis dans l'onglet **Administration** de l'interface, renseignez un e-mail/téléphone destinataire et cliquez sur "Lancer la vérification maintenant". Un e-mail/SMS réel partira si un client est en alerte de décrochage.

4-L'assistant conversationnel (disponible en continu)

Une bulle de chat 💬 est présente en bas à droite sur toutes les pages. Elle répond directement,
sans configuration, à de nombreuses questions grâce à un moteur de règles branché sur vos vraies données :
- « Quels sont les leads chauds ? »
- « Y a-t-il des clients en risque de décrochage ? »
- « Quel est le ROI moyen ? »
- « Qui est en surcharge dans l'équipe ? »
- « Quel est le meilleur canal ? »
- « Aide » (pour voir toutes les questions reconnues)

Pour qu'il réponde aussi à des questions plus ouvertes (« que penses-tu de... », « comment améliorer... »),
ajoutez une clé `ANTHROPIC_API_KEY` dans `.env` (créez un compte sur https://console.anthropic.com). Sans cette
clé, ces questions plus générales reçoivent un message clair invitant à reformuler — le système ne bloque jamais,
il journalise même les questions sans réponse pour que vous voyiez ce qui manque.

L'historique de conversation de chaque utilisateur est conservé (table `assistant_log`) et rechargé automatiquement.

5- Connecter vos vraies données

**Option A — Import CSV (le plus simple, disponible tout de suite)**
Dans l'onglet Administration, importez un fichier CSV avec les colonnes :
`nom, canal, budget_estime, interactions, delai_reponse_jours, secteur`

**Option B — Webhook temps réel**
Configurez `WEBHOOK_SECRET` dans `.env`, puis n'importe quel outil capable d'envoyer une requête HTTP (Zapier, Make, Google Forms via un script, votre site web...) peut créer un prospect en temps réel :
```
POST http://votre-serveur:4000/api/webhook/lead
Header: X-Webhook-Secret: <votre secret>
Body JSON: { "nom": "...", "canal": "...", "budgetEstime": 500000, "interactions": 2, "delaiReponseJours": 1, "secteur": "Commerce" }
```

**Option C — Ré-entraîner le modèle sur vos vraies données**
Dès que vous avez accumulé de vrais prospects avec une issue connue (converti ou non), ajoutez-les dans la table `historique_prospects` de la base, puis relancez :
```bash
node scripts/train-model.js
```
Le modèle se ré-entraînera sur vos vraies données au lieu des données synthétiques de démonstration.
