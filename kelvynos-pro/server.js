"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

require("./lib/env").loadEnv();

const { db } = require("./lib/db");
const auth = require("./lib/auth");
const { computeChurnRisk, computeROI, computeChargeEquipe } = require("./lib/scoring");
const { predictLeadScore, reloadModel } = require("./lib/ml/predict");
const { runAlertCheck } = require("./lib/alerts");
const { importProspectsCSV } = require("./lib/csv");
const assistant = require("./lib/assistant");

const PORT = process.env.PORT || 4000;
const PUBLIC_DIR = path.join(__dirname, "public");

/* ------------------------------------- Utilitaires ------------------------------------- */

function sendJSON(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...extraHeaders });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch (e) { resolve({ __raw: data }); }
    });
    req.on("error", reject);
  });
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };

function serveStatic(req, res, pathname) {
  let filePath = pathname === "/" ? "/index.html" : pathname;
  filePath = path.join(PUBLIC_DIR, filePath);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.readFile(filePath, (err, content) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
}

/* -------------------------------------- Routes API -------------------------------------- */

async function handleApi(req, res, pathname) {
  /* ---------- Authentification (routes publiques) ---------- */

  if (pathname === "/api/auth/setup" && req.method === "POST") {
    // Ne fonctionne qu'une seule fois : crée le tout premier compte administrateur.
    if (auth.countUsers() > 0) return sendJSON(res, 403, { error: "Un compte administrateur existe déjà." });
    const body = await readBody(req);
    if (!body.email || !body.password || body.password.length < 8) {
      return sendJSON(res, 400, { error: "Email et mot de passe (8 caractères minimum) requis." });
    }
    const user = auth.createUser(body.email, body.password, "admin");
    return sendJSON(res, 201, { ok: true, user });
  }

  if (pathname === "/api/auth/login" && req.method === "POST") {
    const body = await readBody(req);
    const user = auth.findUserByEmail(body.email || "");
    if (!user || !auth.verifyPassword(body.password || "", user.password_hash, user.salt)) {
      return sendJSON(res, 401, { error: "Email ou mot de passe incorrect." });
    }
    const session = auth.createSession(user.id);
    return sendJSON(res, 200, { ok: true, user: { id: user.id, email: user.email, role: user.role } }, {
      "Set-Cookie": `kelvyn_session=${session.token}; HttpOnly; Path=/; Max-Age=${12 * 3600}; SameSite=Lax`,
    });
  }

  if (pathname === "/api/auth/logout" && req.method === "POST") {
    const cookies = auth.parseCookies(req);
    if (cookies.kelvyn_session) auth.destroySession(cookies.kelvyn_session);
    return sendJSON(res, 200, { ok: true }, { "Set-Cookie": "kelvyn_session=; HttpOnly; Path=/; Max-Age=0" });
  }

  if (pathname === "/api/auth/me" && req.method === "GET") {
    const cookies = auth.parseCookies(req);
    const session = auth.getSession(cookies.kelvyn_session);
    if (!session) return sendJSON(res, 401, { error: "Non authentifié" });
    return sendJSON(res, 200, { user: session.user });
  }

  if (pathname === "/api/auth/needs-setup" && req.method === "GET") {
    return sendJSON(res, 200, { needsSetup: auth.countUsers() === 0 });
  }

  /* ---------- Tout ce qui suit nécessite d'être connecté ---------- */
  const user = auth.requireAuth(req, res);
  if (!user) return; // requireAuth a déjà envoyé la réponse 401

  if (pathname === "/api/overview" && req.method === "GET") {
    const prospects = db.prepare(`SELECT * FROM prospects`).all();
    const scored = prospects.map((p) => predictLeadScore({ canal: p.canal, secteur: p.secteur, budgetEstime: p.budget_estime, interactions: p.interactions, delaiReponseJours: p.delai_reponse_jours }));
    const clients = db.prepare(`SELECT * FROM clients`).all();
    const equipe = db.prepare(`SELECT * FROM equipe`).all();

    const leadsChauds = scored.filter((s) => s.statut === "Chaud").length;
    const clientsScored = clients.map((c) => ({ ...c, churn: computeChurnRisk(c), roi: computeROI(c) }));
    const alertesDecrochage = clientsScored.filter((c) => c.churn.statut === "Alerte décrochage").length;
    const roiMoyen = Math.round(clientsScored.reduce((s, c) => s + c.roi.variationPourcent, 0) / (clientsScored.length || 1));
    const surcharges = equipe.map((m) => ({ ...m, ...computeChargeEquipe(m) })).filter((m) => m.surcharge).map((m) => m.nom);

    const parCanal = {};
    prospects.forEach((p) => (parCanal[p.canal] = (parCanal[p.canal] || 0) + 1));
    const meilleurCanal = Object.entries(parCanal).sort((a, b) => b[1] - a[1])[0]?.[0];

    return sendJSON(res, 200, { totalLeads: prospects.length, leadsChauds, alertesDecrochage, roiMoyen, meilleurCanal, surcharges });
  }

  if (pathname === "/api/prospects" && req.method === "GET") {
    const prospects = db.prepare(`SELECT * FROM prospects ORDER BY id DESC`).all();
    const scored = prospects.map((p) => {
      const ml = predictLeadScore({ canal: p.canal, secteur: p.secteur, budgetEstime: p.budget_estime, interactions: p.interactions, delaiReponseJours: p.delai_reponse_jours });
      return { id: p.id, nom: p.nom, canal: p.canal, secteur: p.secteur, budgetEstime: p.budget_estime, ...ml };
    }).sort((a, b) => b.score - a.score);
    return sendJSON(res, 200, scored);
  }

  if (pathname === "/api/prospects" && req.method === "POST") {
    const body = await readBody(req);
    const stmt = db.prepare(`INSERT INTO prospects (nom, canal, budget_estime, interactions, delai_reponse_jours, secteur) VALUES (?,?,?,?,?,?)`);
    const info = stmt.run(body.nom || "Sans nom", body.canal || "Autre", Number(body.budgetEstime) || 0, Number(body.interactions) || 0, Number(body.delaiReponseJours) || 0, body.secteur || "Autre");
    const ml = predictLeadScore({ canal: body.canal, secteur: body.secteur, budgetEstime: Number(body.budgetEstime), interactions: Number(body.interactions), delaiReponseJours: Number(body.delaiReponseJours) });
    return sendJSON(res, 201, { id: Number(info.lastInsertRowid), ...body, ...ml });
  }

  if (pathname === "/api/clients" && req.method === "GET") {
    const clients = db.prepare(`SELECT * FROM clients`).all();
    return sendJSON(res, 200, clients.map((c) => ({
      id: c.id, nom: c.nom, programme: c.programme, progression: c.progression, joursInactif: c.jours_inactif,
      churn: computeChurnRisk(c), roi: computeROI(c),
    })));
  }

  const activiteMatch = pathname.match(/^\/api\/clients\/(\d+)\/activite$/);
  if (activiteMatch && req.method === "POST") {
    const id = Number(activiteMatch[1]);
    db.prepare(`UPDATE clients SET jours_inactif = 0 WHERE id = ?`).run(id);
    const client = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id);
    if (!client) return sendJSON(res, 404, { error: "Client introuvable" });
    return sendJSON(res, 200, { id: client.id, nom: client.nom, churn: computeChurnRisk(client), roi: computeROI(client) });
  }

  if (pathname === "/api/equipe" && req.method === "GET") {
    const equipe = db.prepare(`SELECT * FROM equipe`).all();
    return sendJSON(res, 200, equipe.map((m) => ({ id: m.id, nom: m.nom, ...computeChargeEquipe(m) })));
  }

  if (pathname === "/api/offres" && req.method === "GET") {
    return sendJSON(res, 200, db.prepare(`SELECT type, part_ca as partCA FROM offres`).all());
  }

  if (pathname === "/api/historique" && req.method === "GET") {
    return sendJSON(res, 200, db.prepare(`SELECT mois, leads, clients FROM historique_mensuel ORDER BY ordre`).all());
  }

  /* ---------- Import CSV réel ---------- */
  if (pathname === "/api/import/prospects-csv" && req.method === "POST") {
    const raw = await readRawBody(req);
    const count = importProspectsCSV(db, raw);
    return sendJSON(res, 200, { ok: true, importes: count });
  }

  /* ---------- Webhook générique (pour connecter un vrai outil externe) ---------- */
  if (pathname === "/api/webhook/lead" && req.method === "POST") {
    const secret = req.headers["x-webhook-secret"];
    if (!process.env.WEBHOOK_SECRET || secret !== process.env.WEBHOOK_SECRET) {
      return sendJSON(res, 401, { error: "Secret de webhook invalide" });
    }
    const body = await readBody(req);
    const stmt = db.prepare(`INSERT INTO prospects (nom, canal, budget_estime, interactions, delai_reponse_jours, secteur) VALUES (?,?,?,?,?,?)`);
    const info = stmt.run(body.nom || "Lead webhook", body.canal || "Autre", Number(body.budgetEstime) || 0, Number(body.interactions) || 0, Number(body.delaiReponseJours) || 0, body.secteur || "Autre");
    return sendJSON(res, 201, { ok: true, id: Number(info.lastInsertRowid) });
  }

  /* ---------- Assistant conversationnel (disponible en continu) ---------- */
  if (pathname === "/api/assistant/chat" && req.method === "POST") {
    const body = await readBody(req);
    if (!body.message || !body.message.trim()) {
      return sendJSON(res, 400, { error: "Message vide" });
    }
    const result = await assistant.answer(body.message.trim(), user.id);
    return sendJSON(res, 200, result);
  }

  if (pathname === "/api/assistant/history" && req.method === "GET") {
    const history = db.prepare(`SELECT message, reponse, source, created_at FROM assistant_log WHERE user_id = ? ORDER BY id DESC LIMIT 20`).all(user.id);
    return sendJSON(res, 200, history.reverse());
  }

  /* ---------- Administration ---------- */
  if (pathname === "/api/admin/reload-model" && req.method === "POST") {
    if (user.role !== "admin") return sendJSON(res, 403, { error: "Réservé aux administrateurs" });
    reloadModel();
    return sendJSON(res, 200, { ok: true });
  }

  if (pathname === "/api/admin/run-alerts" && req.method === "POST") {
    if (user.role !== "admin") return sendJSON(res, 403, { error: "Réservé aux administrateurs" });
    const body = await readBody(req);
    const resultats = await runAlertCheck({ notifyEmail: body.email, notifyPhone: body.phone });
    return sendJSON(res, 200, { ok: true, resultats });
  }

  if (pathname === "/api/admin/alerts-log" && req.method === "GET") {
    return sendJSON(res, 200, db.prepare(`SELECT * FROM alerts_log ORDER BY id DESC LIMIT 50`).all());
  }

  return sendJSON(res, 404, { error: "Route API inconnue" });
}

/* ------------------------------------- Serveur HTTP ------------------------------------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, url.pathname);
    } catch (err) {
      console.error(err);
      sendJSON(res, 500, { error: "Erreur serveur", details: err.message });
    }
    return;
  }
  serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`KELVYN OS Pro — serveur démarré sur http://localhost:${PORT}`);
  if (auth.countUsers() === 0) {
    console.log("Aucun compte utilisateur : rendez-vous sur /setup.html pour créer le premier compte administrateur.");
  }
});

module.exports = server;
