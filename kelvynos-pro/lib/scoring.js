"use strict";

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

const SEUIL_INACTIVITE = {
  "Vente en ligne": 14,
  "Marketing digital": 16,
  "Branding & Visibilité": 20,
};
const SEUIL_INACTIVITE_DEFAUT = 18;

function computeChurnRisk(client) {
  const seuil = SEUIL_INACTIVITE[client.programme] ?? SEUIL_INACTIVITE_DEFAUT;
  const risque = clamp(Math.round(((client.jours_inactif || 0) / seuil) * 100), 0, 100);
  const statut = risque >= 70 ? "Alerte décrochage" : "En bonne voie";
  return { risque, statut, seuilJours: seuil };
}

function computeROI(client) {
  const avant = client.ca_avant || 100;
  const apres = client.ca_apres || avant;
  return { variationPourcent: Math.round(((apres - avant) / avant) * 100) };
}

function computeChargeEquipe(membre) {
  const taux = clamp(Math.round(((membre.heures_planifiees || 0) / (membre.heures_capacite || 1)) * 100), 0, 150);
  return { chargePourcent: taux, surcharge: taux >= 90 };
}

module.exports = { computeChurnRisk, computeROI, computeChargeEquipe };
