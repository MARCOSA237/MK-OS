"use strict";

const { db } = require("./db");
const { computeChurnRisk, computeROI, computeChargeEquipe } = require("./scoring");
const { predictLeadScore } = require("./ml/predict");
const { askAssistant } = require("./geminiClient");

/**
 * Assistant conversationnel de KELVYN OS.
 *
 * Fonctionne en deux couches :
 *  1) Un moteur de règles qui reconnaît des intentions fréquentes et répond
 *     en calculant une vraie réponse à partir des données de la base
 *     (toujours disponible, aucune dépendance externe, réponse instantanée).
 *  2) Si aucune règle ne correspond ET qu'une clé GEMINI_API_KEY est
 *     configurée, la question est transmise au modèle Google Gemini
 *     (gemini-2.5-flash par défaut) avec un résumé des données de
 *     l'entreprise en contexte, pour une réponse en langage naturel sur des
 *     questions plus ouvertes.
 *  Si aucune des deux ne peut répondre, un message clair guide l'utilisateur.
 */

function norm(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function getSnapshot() {
  const prospects = db.prepare(`SELECT * FROM prospects`).all();
  const scored = prospects.map((p) => ({
    ...p,
    ...predictLeadScore({ canal: p.canal, secteur: p.secteur, budgetEstime: p.budget_estime, interactions: p.interactions, delaiReponseJours: p.delai_reponse_jours }),
  }));
  const clients = db.prepare(`SELECT * FROM clients`).all().map((c) => ({ ...c, churn: computeChurnRisk(c), roi: computeROI(c) }));
  const equipe = db.prepare(`SELECT * FROM equipe`).all().map((m) => ({ ...m, ...computeChargeEquipe(m) }));
  return { prospects: scored, clients, equipe };
}

/* --------------------------- Moteur de règles --------------------------- */

const INTENTS = [
  {
    test: (m) => /leads? chauds?|prospects? chauds?/.test(m),
    handler: ({ prospects }) => {
      const chauds = prospects.filter((p) => p.statut === "Chaud").sort((a, b) => b.score - a.score);
      if (!chauds.length) return "Aucun prospect n'est actuellement classé « Chaud » (score >= 70).";
      return `Il y a ${chauds.length} prospect(s) chaud(s) : ${chauds.map((p) => `${p.nom} (score ${p.score})`).join(", ")}.`;
    },
  },
  {
    test: (m) => /combien.*leads?|nombre.*(leads?|prospects?)/.test(m),
    handler: ({ prospects }) => `Il y a actuellement ${prospects.length} prospect(s) enregistré(s) dans le système.`,
  },
  {
    test: (m) => /meilleur canal|quel canal/.test(m),
    handler: ({ prospects }) => {
      const parCanal = {};
      prospects.forEach((p) => (parCanal[p.canal] = (parCanal[p.canal] || 0) + 1));
      const best = Object.entries(parCanal).sort((a, b) => b[1] - a[1])[0];
      return best ? `Le canal générant le plus de leads est ${best[0]} (${best[1]} leads).` : "Pas assez de données pour déterminer un canal dominant.";
    },
  },
  {
    test: (m) => /decrocha|risque|alerte/.test(m),
    handler: ({ clients }) => {
      const risques = clients.filter((c) => c.churn.statut === "Alerte décrochage");
      if (!risques.length) return "Aucun client n'est actuellement en alerte de décrochage.";
      return `${risques.length} client(s) en alerte décrochage : ${risques.map((c) => `${c.nom} (inactif depuis ${c.jours_inactif} jours, risque ${c.churn.risque}%)`).join(", ")}.`;
    },
  },
  {
    test: (m) => /roi|rentabilit|performance|resultat/.test(m),
    handler: ({ clients }) => {
      const moyen = Math.round(clients.reduce((s, c) => s + c.roi.variationPourcent, 0) / (clients.length || 1));
      const meilleur = [...clients].sort((a, b) => b.roi.variationPourcent - a.roi.variationPourcent)[0];
      return `Le ROI moyen des clients accompagnés est de +${moyen}%. Le meilleur résultat est celui de ${meilleur.nom} avec +${meilleur.roi.variationPourcent}%.`;
    },
  },
  {
    test: (m) => /charge|surcharge|equipe|disponibilit/.test(m),
    handler: ({ equipe }) => {
      const surcharges = equipe.filter((e) => e.surcharge);
      if (!surcharges.length) return "Personne dans l'équipe n'est actuellement en surcharge (toutes les charges sont sous 90%).";
      return `Surcharge détectée pour : ${surcharges.map((e) => `${e.nom} (${e.chargePourcent}%)`).join(", ")}.`;
    },
  },
  {
    test: (m) => /aide|que peux tu faire|help|commandes?/.test(m),
    handler: () => "Je peux répondre à des questions comme : « quels sont les leads chauds ? », « quels clients sont en risque de décrochage ? », « quel est le ROI moyen ? », « qui est en surcharge ? ». Vous pouvez aussi me poser une question plus ouverte, elle sera transmise à l'IA si configurée.",
  },
];

function matchIntent(message) {
  const m = norm(message);
  for (const intent of INTENTS) {
    if (intent.test(m)) return intent;
  }
  return null;
}

/* ------------------------------ Point d'entrée ------------------------------ */

async function answer(message, userId) {
  const snapshot = getSnapshot();
  const intent = matchIntent(message);

  if (intent) {
    const reponse = intent.handler(snapshot);
    logExchange(userId, message, reponse, "regles");
    return { reponse, source: "regles" };
  }

  if (process.env.GEMINI_API_KEY) {
    const contexte = buildContextSummary(snapshot);
    try {
      const reponse = await askAssistant({
        system: `Tu es l'assistant intégré de MK OS, le système analytique de Milo & Kelvyn SARL. Réponds de façon utile et concrète, en français, à toute question posée — qu'elle porte sur l'entreprise ou sur un sujet général.\n\nTu as accès aux données actuelles de l'entreprise ci-dessous : utilise-les en priorité et sans inventer dès que la question porte sur les prospects, clients ou l'équipe. Pour toute autre question, réponds normalement avec tes connaissances générales.\n\nDonnées actuelles :\n${contexte}`,
        message,
      });
      logExchange(userId, message, reponse, "ia");
      return { reponse, source: "ia" };
    } catch (e) {
      let fallback;
      let source;
      if (e.quotaExceeded) {
        fallback = "L'assistant IA est temporairement indisponible : le quota Gemini du compte est épuisé (limite gratuite atteinte ou budget dépassé). Réessayez plus tard ou contactez l'administrateur. En attendant, tapez « aide » pour voir les questions auxquelles je peux répondre directement.";
        source = "quota_epuise";
      } else if (e.authError) {
        fallback = "L'assistant IA est temporairement indisponible : la clé GEMINI_API_KEY semble invalide ou expirée. Merci de contacter l'administrateur. En attendant, tapez « aide » pour voir les questions auxquelles je peux répondre directement.";
        source = "erreur";
      } else {
        fallback = "Je n'ai pas pu contacter l'assistant IA via Gemini (" + e.message + "). Essayez une question plus spécifique, ou tapez « aide » pour voir ce que je sais faire directement.";
        source = "erreur";
      }
      logExchange(userId, message, fallback, source);
      return { reponse: fallback, source };
    }
  }

  const fallback = "Je n'ai pas de réponse toute faite à cette question, et aucune clé d'API IA n'est configurée dans .env pour les questions ouvertes (GEMINI_API_KEY). Tapez « aide » pour voir les questions auxquelles je peux répondre directement.";
  logExchange(userId, message, fallback, "non_configure");
  return { reponse: fallback, source: "non_configure" };
}

function buildContextSummary(snapshot) {
  const lignes = [];
  lignes.push(`Prospects (${snapshot.prospects.length}) :`);
  snapshot.prospects.slice(0, 10).forEach((p) => lignes.push(`- ${p.nom} | canal ${p.canal} | score ${p.score} (${p.statut})`));
  lignes.push(`\nClients accompagnés (${snapshot.clients.length}) :`);
  snapshot.clients.forEach((c) => lignes.push(`- ${c.nom} | ${c.programme} | progression ${c.progression}% | ${c.churn.statut} | ROI ${c.roi.variationPourcent}%`));
  lignes.push(`\nÉquipe (${snapshot.equipe.length}) :`);
  snapshot.equipe.forEach((e) => lignes.push(`- ${e.nom} | charge ${e.chargePourcent}%`));
  return lignes.join("\n");
}

function logExchange(userId, message, reponse, source) {
  db.prepare(`INSERT INTO assistant_log (user_id, message, reponse, source) VALUES (?,?,?,?)`).run(userId || null, message, reponse, source);
}

module.exports = { answer };