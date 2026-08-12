"use strict";

const { db } = require("./db");
const { computeChurnRisk } = require("./scoring");
const { sendMail } = require("./mailer");
const { sendSMS } = require("./sms");

const HEURES_ENTRE_RAPPELS = 24;

function logAlert({ type, cible, canal, statut, detail }) {
  db.prepare(`INSERT INTO alerts_log (type, cible, canal, statut, detail) VALUES (?,?,?,?,?)`)
    .run(type, cible, canal, statut, detail || "");
}

function dejaAlerteRecemment(clientId) {
  const client = db.prepare(`SELECT derniere_alerte FROM clients WHERE id = ?`).get(clientId);
  if (!client || !client.derniere_alerte) return false;
  const heuresEcoulees = (Date.now() - new Date(client.derniere_alerte).getTime()) / 3_600_000;
  return heuresEcoulees < HEURES_ENTRE_RAPPELS;
}

/**
 * Analyse tous les clients accompagnés et envoie une alerte réelle
 * (e-mail + SMS si configuré) pour chaque situation à risque non encore
 * signalée dans les dernières 24h.
 *
 * Fonctionne même sans configuration e-mail/SMS : dans ce cas, l'alerte est
 * simplement journalisée dans la base (table alerts_log) avec le statut
 * "non_configure", pour que l'on voie ce qui AURAIT dû partir dès que les
 * identifiants seront renseignés dans .env.
 */
async function runAlertCheck({ notifyEmail, notifyPhone } = {}) {
  const resultats = [];
  const clients = db.prepare(`SELECT * FROM clients`).all();

  for (const client of clients) {
    const churn = computeChurnRisk(client);
    if (churn.statut !== "Alerte décrochage") continue;
    if (dejaAlerteRecemment(client.id)) continue;

    const sujet = `Alerte décrochage — ${client.nom}`;
    const message = `Le client "${client.nom}" (programme : ${client.programme}) est inactif depuis ${client.jours_inactif} jours, ce qui dépasse le seuil de ${churn.seuilJours} jours. Risque de décrochage estimé à ${churn.risque}%.\n\nAction recommandée : reprendre contact rapidement.`;

    let emailStatut = "non_configure", smsStatut = "non_configure";

    if (notifyEmail && process.env.SMTP_HOST) {
      try {
        await sendMail({ to: notifyEmail, subject: sujet, text: message });
        emailStatut = "envoye";
      } catch (e) {
        emailStatut = "echec: " + e.message;
      }
      logAlert({ type: "decrochage", cible: client.nom, canal: "email", statut: emailStatut, detail: message });
    }

    if (notifyPhone && process.env.TWILIO_ACCOUNT_SID) {
      try {
        await sendSMS({ to: notifyPhone, body: `${sujet} - ${client.nom}: ${client.jours_inactif}j inactif (risque ${churn.risque}%)` });
        smsStatut = "envoye";
      } catch (e) {
        smsStatut = "echec: " + e.message;
      }
      logAlert({ type: "decrochage", cible: client.nom, canal: "sms", statut: smsStatut, detail: message });
    }

    db.prepare(`UPDATE clients SET derniere_alerte = ? WHERE id = ?`).run(new Date().toISOString(), client.id);
    resultats.push({ client: client.nom, emailStatut, smsStatut });
  }

  return resultats;
}

module.exports = { runAlertCheck, logAlert };
