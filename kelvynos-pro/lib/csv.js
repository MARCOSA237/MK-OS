"use strict";

/**
 * Parseur CSV minimal (gère les guillemets et les virgules), sans dépendance
 * externe. Suffisant pour importer un export de CRM/Excel/Google Sheets.
 */
function parseCSV(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];

  function parseLine(line) {
    const cells = [];
    let current = "", inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (c === "," && !inQuotes) {
        cells.push(current); current = "";
      } else current += c;
    }
    cells.push(current);
    return cells.map((c) => c.trim());
  }

  const headers = parseLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, i) => (row[h] = values[i] ?? ""));
    return row;
  });
}

/**
 * Importe des prospects depuis un CSV. Colonnes attendues (insensible à la casse) :
 * nom, canal, budget_estime, interactions, delai_reponse_jours, secteur
 */
function importProspectsCSV(db, csvText) {
  const rows = parseCSV(csvText);
  const insert = db.prepare(`INSERT INTO prospects (nom, canal, budget_estime, interactions, delai_reponse_jours, secteur) VALUES (?,?,?,?,?,?)`);
  let count = 0;
  for (const r of rows) {
    if (!r.nom) continue;
    insert.run(
      r.nom,
      r.canal || "Autre",
      Number(r.budget_estime) || 0,
      Number(r.interactions) || 0,
      Number(r.delai_reponse_jours) || 0,
      r.secteur || "Autre"
    );
    count++;
  }
  return count;
}

module.exports = { parseCSV, importProspectsCSV };
