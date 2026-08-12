"use strict";

/**
 * Implémentation "from scratch" d'une régression logistique entraînée par
 * descente de gradient, avec régularisation L2. Aucune librairie de ML externe :
 * les calculs (sigmoïde, gradients, mise à jour des poids) sont écrits explicitement,
 * afin que le modèle soit auditable ligne par ligne — important dans un rapport
 * académique où l'on doit pouvoir expliquer ce que fait réellement le système.
 */

const CANAUX = ["LinkedIn", "Instagram", "Google Ads", "SEO organique"];
const SECTEURS = ["Commerce", "Services", "Digital", "Autre"];

function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }

/** Transforme un prospect brut en vecteur de features numériques (one-hot + normalisation). */
function encodeFeatures(row, norm) {
  const oneHotCanal = CANAUX.map((c) => (row.canal === c ? 1 : 0));
  const oneHotSecteur = SECTEURS.map((s) => (row.secteur === s ? 1 : 0));
  const budgetNorm = (row.budgetEstime - norm.budget.mean) / norm.budget.std;
  const interactionsNorm = (row.interactions - norm.interactions.mean) / norm.interactions.std;
  const delaiNorm = (row.delaiReponseJours - norm.delai.mean) / norm.delai.std;
  return [1, ...oneHotCanal, ...oneHotSecteur, budgetNorm, interactionsNorm, delaiNorm]; // 1 = biais
}

function computeNorm(rows) {
  const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const std = (arr, m) => Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length) || 1;

  const budgets = rows.map((r) => r.budgetEstime);
  const interactions = rows.map((r) => r.interactions);
  const delais = rows.map((r) => r.delaiReponseJours);

  const bMean = mean(budgets), iMean = mean(interactions), dMean = mean(delais);
  return {
    budget: { mean: bMean, std: std(budgets, bMean) },
    interactions: { mean: iMean, std: std(interactions, iMean) },
    delai: { mean: dMean, std: std(delais, dMean) },
  };
}

/** Entraîne la régression logistique par descente de gradient (batch). */
function trainLogisticRegression(X, y, { epochs = 800, lr = 0.15, l2 = 0.01 } = {}) {
  const n = X.length;
  const dim = X[0].length;
  let weights = new Array(dim).fill(0);
  const lossHistory = [];

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradients = new Array(dim).fill(0);
    let loss = 0;

    for (let i = 0; i < n; i++) {
      const z = X[i].reduce((sum, xij, j) => sum + xij * weights[j], 0);
      const pred = sigmoid(z);
      const error = pred - y[i];
      for (let j = 0; j < dim; j++) gradients[j] += error * X[i][j];
      loss += -(y[i] * Math.log(pred + 1e-9) + (1 - y[i]) * Math.log(1 - pred + 1e-9));
    }

    for (let j = 0; j < dim; j++) {
      const reg = j === 0 ? 0 : l2 * weights[j]; // pas de régularisation sur le biais
      weights[j] -= (lr * (gradients[j] / n + reg));
    }

    if (epoch % 100 === 0 || epoch === epochs - 1) {
      lossHistory.push({ epoch, loss: +(loss / n).toFixed(4) });
    }
  }

  return { weights, lossHistory };
}

function evaluateAccuracy(X, y, weights) {
  let correct = 0;
  for (let i = 0; i < X.length; i++) {
    const z = X[i].reduce((sum, xij, j) => sum + xij * weights[j], 0);
    const pred = sigmoid(z) >= 0.5 ? 1 : 0;
    if (pred === y[i]) correct++;
  }
  return correct / X.length;
}

function trainModel(historique) {
  const norm = computeNorm(historique);
  const X = historique.map((r) => encodeFeatures(r, norm));
  const y = historique.map((r) => r.converti);

  // Split entraînement (80%) / test (20%) pour valider que le modèle généralise
  const shuffled = X.map((x, i) => [x, y[i]]).sort(() => Math.random() - 0.5);
  const splitIdx = Math.floor(shuffled.length * 0.8);
  const trainX = shuffled.slice(0, splitIdx).map((r) => r[0]);
  const trainY = shuffled.slice(0, splitIdx).map((r) => r[1]);
  const testX = shuffled.slice(splitIdx).map((r) => r[0]);
  const testY = shuffled.slice(splitIdx).map((r) => r[1]);

  const { weights, lossHistory } = trainLogisticRegression(trainX, trainY);
  const trainAccuracy = evaluateAccuracy(trainX, trainY, weights);
  const testAccuracy = evaluateAccuracy(testX, testY, weights);

  return {
    weights,
    norm,
    canaux: CANAUX,
    secteurs: SECTEURS,
    lossHistory,
    trainAccuracy: +trainAccuracy.toFixed(3),
    testAccuracy: +testAccuracy.toFixed(3),
    trainedAt: new Date().toISOString(),
    nSamples: historique.length,
  };
}

module.exports = { trainModel, encodeFeatures, sigmoid, CANAUX, SECTEURS };
