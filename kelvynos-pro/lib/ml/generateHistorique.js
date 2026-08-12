"use strict";

/**
 * Génère un historique de prospects passés avec une issue connue (converti ou non).
 *
 * IMPORTANT — transparence : à ce stade, l'entreprise ne dispose pas encore d'un
 * historique CRM structuré sur plusieurs mois (cf. rapport de stage, chapitre 4.4).
 * Ce jeu de données est donc SYNTHÉTIQUE : il simule des relations statistiques
 * réalistes (un lead LinkedIn à gros budget convertit plus souvent qu'un lead
 * Instagram à budget faible, etc.) avec du bruit aléatoire, afin de pouvoir
 * entraîner un premier modèle et valider la mécanique de bout en bout.
 * DÈS QUE l'entreprise aura accumulé son propre historique réel (voir feuille de
 * route, phase 1), il suffira de remplacer ce générateur par une exportation de
 * la table `historique_prospects` à partir des vraies données du CRM, puis de
 * relancer `node scripts/train-model.js`.
 */

const CANAUX = ["LinkedIn", "Instagram", "Google Ads", "SEO organique"];
const SECTEURS = ["Commerce", "Services", "Digital", "Autre"];

// Poids "réels" (cachés) utilisés uniquement pour SIMULER un historique plausible.
// Le modèle entraîné ne les connaîtra pas : il devra les redécouvrir à partir des données.
const VRAIS_POIDS = {
  canal: { "LinkedIn": 1.1, "SEO organique": 0.7, "Google Ads": 0.4, "Instagram": -0.1 },
  secteur: { "Commerce": 0.3, "Services": 0.3, "Digital": 0.5, "Autre": -0.2 },
  budget: 0.0000012,     // par FCFA
  interactions: 0.28,
  delai: -0.09,
};

function sigmoid(x) { return 1 / (1 + Math.exp(-x)); }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function choice(arr) { return arr[randInt(0, arr.length - 1)]; }
function gaussianNoise(std) {
  // Approximation Box-Muller
  const u1 = Math.random() || 1e-9, u2 = Math.random();
  return std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function generateHistorique(n = 400) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const canal = choice(CANAUX);
    const secteur = choice(SECTEURS);
    const budgetEstime = randInt(50000, 1500000);
    const interactions = randInt(0, 8);
    const delaiReponseJours = randInt(0, 15);

    const z =
      -1.4 + // biais : conversion de base modeste
      VRAIS_POIDS.canal[canal] +
      VRAIS_POIDS.secteur[secteur] +
      VRAIS_POIDS.budget * budgetEstime +
      VRAIS_POIDS.interactions * interactions +
      VRAIS_POIDS.delai * delaiReponseJours +
      gaussianNoise(0.6); // bruit réaliste (facteurs non observés)

    const proba = sigmoid(z);
    const converti = Math.random() < proba ? 1 : 0;

    rows.push({ canal, secteur, budgetEstime, interactions, delaiReponseJours, converti });
  }
  return rows;
}

module.exports = { generateHistorique };
