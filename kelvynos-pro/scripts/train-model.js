"use strict";

/**
 * Entraîne (ou ré-entraîne) le modèle de scoring des prospects.
 *
 * Usage :
 *   node scripts/train-model.js
 *
 * Par défaut, utilise l'historique stocké dans la base (table historique_prospects).
 * Si cette table est vide, génère un historique synthétique de démonstration
 * (voir lib/ml/generateHistorique.js) pour permettre un premier entraînement,
 * en attendant que l'entreprise ait accumulé ses propres données réelles.
 */

const fs = require("fs");
const path = require("path");
const { db } = require("../lib/db");
const { trainModel } = require("../lib/ml/train");
const { generateHistorique } = require("../lib/ml/generateHistorique");

function main() {
  let historique = db.prepare(`SELECT canal, budget_estime as budgetEstime, interactions, delai_reponse_jours as delaiReponseJours, secteur, converti FROM historique_prospects`).all();

  let source = "réel (base de données)";
  if (historique.length < 50) {
    console.log("⚠ Historique réel insuffisant dans la base (< 50 lignes).");
    console.log("→ Génération d'un historique SYNTHÉTIQUE de démonstration (400 lignes)...");
    historique = generateHistorique(400);

    const insert = db.prepare(`INSERT INTO historique_prospects (canal, budget_estime, interactions, delai_reponse_jours, secteur, converti) VALUES (?,?,?,?,?,?)`);
    db.exec("BEGIN");
    for (const r of historique) insert.run(r.canal, r.budgetEstime, r.interactions, r.delaiReponseJours, r.secteur, r.converti);
    db.exec("COMMIT");
    source = "synthétique (démonstration)";
  }

  console.log(`\nEntraînement sur ${historique.length} exemples historiques (source : ${source})`);
  const model = trainModel(historique);

  const outPath = path.join(__dirname, "..", "lib", "ml", "model.json");
  fs.writeFileSync(outPath, JSON.stringify(model, null, 2));

  console.log("\n--- Résultats de l'entraînement ---");
  console.log("Précision (données d'entraînement) :", (model.trainAccuracy * 100).toFixed(1) + "%");
  console.log("Précision (données de test, jamais vues) :", (model.testAccuracy * 100).toFixed(1) + "%");
  console.log("Évolution de la perte :", model.lossHistory.map((l) => l.loss).join(" → "));
  console.log(`\nModèle sauvegardé dans lib/ml/model.json`);
  console.log("Le serveur utilisera automatiquement ce modèle au prochain démarrage (ou immédiatement si déjà lancé, via /api/admin/reload-model).\n");
}

main();
