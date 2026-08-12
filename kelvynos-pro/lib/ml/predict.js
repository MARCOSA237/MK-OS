"use strict";

const fs = require("fs");
const path = require("path");
const { encodeFeatures, sigmoid } = require("./train");

const MODEL_PATH = path.join(__dirname, "model.json");

let cachedModel = null;

function loadModel() {
  if (cachedModel) return cachedModel;
  if (!fs.existsSync(MODEL_PATH)) {
    throw new Error(
      "Aucun modèle entraîné trouvé (lib/ml/model.json). Lancez d'abord : node scripts/train-model.js"
    );
  }
  cachedModel = JSON.parse(fs.readFileSync(MODEL_PATH, "utf-8"));
  return cachedModel;
}

function reloadModel() {
  cachedModel = null;
  return loadModel();
}

/**
 * Prédit la probabilité de conversion (0 à 1) d'un prospect à partir du
 * modèle de régression logistique entraîné, puis renvoie un score 0-100
 * et un statut, dans le même format que l'ancienne version à poids fixes
 * (pour rester compatible avec le reste de l'application).
 */
function predictLeadScore(prospect) {
  const model = loadModel();
  const features = encodeFeatures(
    {
      canal: prospect.canal,
      secteur: prospect.secteur,
      budgetEstime: prospect.budgetEstime || 0,
      interactions: prospect.interactions || 0,
      delaiReponseJours: prospect.delaiReponseJours || 0,
    },
    model.norm
  );
  const z = features.reduce((sum, xij, j) => sum + xij * model.weights[j], 0);
  const proba = sigmoid(z);
  const score = Math.round(proba * 100);

  let statut = "Froid";
  if (score >= 70) statut = "Chaud";
  else if (score >= 45) statut = "Tiède";

  return { score, statut, probabilite: +proba.toFixed(3) };
}

module.exports = { loadModel, reloadModel, predictLeadScore };
