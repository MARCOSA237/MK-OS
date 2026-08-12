"use strict";

const crypto = require("crypto");
const { db } = require("./db");

const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 heures

/* ------------------------- Hachage des mots de passe (scrypt) ------------------------- */
/* On utilise le module natif "crypto" de Node : pas de dépendance externe,
   et scrypt est un algorithme reconnu, résistant au cassage par force brute. */

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  // Comparaison en temps constant pour éviter les attaques par timing
  return crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(hash, "hex"));
}

/* ------------------------------------ Utilisateurs ------------------------------------ */

function createUser(email, password, role = "consultant") {
  const { hash, salt } = hashPassword(password);
  const stmt = db.prepare(`INSERT INTO users (email, password_hash, salt, role) VALUES (?,?,?,?)`);
  const info = stmt.run(email.toLowerCase().trim(), hash, salt, role);
  return { id: Number(info.lastInsertRowid), email, role };
}

function findUserByEmail(email) {
  return db.prepare(`SELECT * FROM users WHERE email = ?`).get(email.toLowerCase().trim());
}

function countUsers() {
  return db.prepare(`SELECT COUNT(*) n FROM users`).get().n;
}

/* -------------------------------------- Sessions --------------------------------------- */

function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
  db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)`).run(token, userId, expiresAt);
  return { token, expiresAt };
}

function getSession(token) {
  if (!token) return null;
  const session = db.prepare(`SELECT * FROM sessions WHERE token = ?`).get(token);
  if (!session) return null;
  if (new Date(session.expires_at) < new Date()) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    return null;
  }
  const user = db.prepare(`SELECT id, email, role FROM users WHERE id = ?`).get(session.user_id);
  return user ? { ...session, user } : null;
}

function destroySession(token) {
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

/* ------------------------------- Lecture du cookie de session ------------------------------- */

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  header.split(";").forEach((part) => {
    const [k, ...v] = part.trim().split("=");
    if (k) cookies[k] = decodeURIComponent(v.join("="));
  });
  return cookies;
}

function requireAuth(req, res) {
  const cookies = parseCookies(req);
  const session = getSession(cookies.kelvyn_session);
  if (!session) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Non authentifié" }));
    return null;
  }
  return session.user;
}

module.exports = {
  hashPassword,
  verifyPassword,
  createUser,
  findUserByEmail,
  countUsers,
  createSession,
  getSession,
  destroySession,
  parseCookies,
  requireAuth,
};
