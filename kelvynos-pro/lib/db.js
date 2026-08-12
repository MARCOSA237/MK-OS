"use strict";

const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const fs = require("fs");

const DB_FILE = path.join(__dirname, "..", "data", "kelvynos.db");
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const isNewDatabase = !fs.existsSync(DB_FILE);
const db = new DatabaseSync(DB_FILE);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'consultant',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS prospects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    canal TEXT NOT NULL,
    budget_estime INTEGER DEFAULT 0,
    interactions INTEGER DEFAULT 0,
    delai_reponse_jours INTEGER DEFAULT 0,
    secteur TEXT DEFAULT 'Autre',
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    programme TEXT NOT NULL,
    progression INTEGER DEFAULT 0,
    jours_inactif INTEGER DEFAULT 0,
    ca_avant INTEGER DEFAULT 100,
    ca_apres INTEGER DEFAULT 100,
    derniere_alerte TEXT
  );

  CREATE TABLE IF NOT EXISTS equipe (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nom TEXT NOT NULL,
    heures_planifiees INTEGER DEFAULT 0,
    heures_capacite INTEGER DEFAULT 40,
    marge_moyenne INTEGER DEFAULT 30
  );

  CREATE TABLE IF NOT EXISTS offres (
    type TEXT PRIMARY KEY,
    part_ca INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS historique_mensuel (
    mois TEXT PRIMARY KEY,
    leads INTEGER,
    clients INTEGER,
    ordre INTEGER
  );

  CREATE TABLE IF NOT EXISTS alerts_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    cible TEXT NOT NULL,
    canal TEXT NOT NULL,
    statut TEXT NOT NULL,
    detail TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Journal des échanges avec l'assistant conversationnel
  CREATE TABLE IF NOT EXISTS assistant_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    message TEXT NOT NULL,
    reponse TEXT NOT NULL,
    source TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  );

  -- Historique d'entraînement pour le modèle de Machine Learning
  -- (leads passés dont on connaît déjà l'issue : converti ou non)
  CREATE TABLE IF NOT EXISTS historique_prospects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    canal TEXT NOT NULL,
    budget_estime INTEGER NOT NULL,
    interactions INTEGER NOT NULL,
    delai_reponse_jours INTEGER NOT NULL,
    secteur TEXT NOT NULL,
    converti INTEGER NOT NULL
  );
`);

function seedIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) as n FROM prospects").get().n;
  if (count > 0) return;

  const insP = db.prepare(`INSERT INTO prospects (nom, canal, budget_estime, interactions, delai_reponse_jours, secteur) VALUES (?,?,?,?,?,?)`);
  [
    ["Atelier Nova Déco", "LinkedIn", 900000, 5, 1, "Commerce"],
    ["Chez Fatou Traiteur", "Instagram", 400000, 6, 0, "Services"],
    ["K. Diallo Consulting", "SEO organique", 600000, 2, 3, "Services"],
    ["Boutique Lumina", "Google Ads", 300000, 1, 6, "Commerce"],
    ["Studio Yann Photo", "Instagram", 150000, 1, 9, "Autre"],
    ["Ferme Bio Coulibaly", "SEO organique", 100000, 0, 12, "Autre"],
  ].forEach((r) => insP.run(...r));

  const insC = db.prepare(`INSERT INTO clients (nom, programme, progression, jours_inactif, ca_avant, ca_apres) VALUES (?,?,?,?,?,?)`);
  [
    ["Sarah M.", "Branding & Visibilité", 82, 2, 100, 155],
    ["Ent. Koffi & Fils", "Vente en ligne", 45, 21, 100, 111],
    ["Aïssatou Beauty Corner", "Marketing digital", 91, 1, 100, 168],
    ["TechRepair CI", "Vente en ligne", 33, 26, 100, 104],
    ["L'Atelier du Cuir", "Branding & Visibilité", 68, 5, 100, 142],
  ].forEach((r) => insC.run(...r));

  const insE = db.prepare(`INSERT INTO equipe (nom, heures_planifiees, heures_capacite, marge_moyenne) VALUES (?,?,?,?)`);
  [
    ["Awa (Formatrice)", 35, 40, 34],
    ["Moussa (Consultant)", 29, 40, 41],
    ["Fatim (Coach)", 38, 40, 29],
    ["Ibrahim (Consultant)", 23, 40, 47],
  ].forEach((r) => insE.run(...r));

  const insO = db.prepare(`INSERT INTO offres (type, part_ca) VALUES (?,?)`);
  [["Coaching individuel", 38], ["Formation collective", 34], ["Accompagnement digital", 28]].forEach((r) => insO.run(...r));

  const insH = db.prepare(`INSERT INTO historique_mensuel (mois, leads, clients, ordre) VALUES (?,?,?,?)`);
  [["Mars", 62, 9, 1], ["Avril", 74, 11, 2], ["Mai", 81, 13, 3], ["Juin", 90, 15, 4], ["Juillet", 103, 19, 5], ["Août", 118, 24, 6]]
    .forEach((r) => insH.run(...r));
}

seedIfEmpty();

module.exports = { db, isNewDatabase };
