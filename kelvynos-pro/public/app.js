const API = "";

const NAV = [
  { id: "overview", label: "Vue d'ensemble", icon: "◆" },
  { id: "marketing", label: "Marketing & acquisition", icon: "◎" },
  { id: "vente", label: "Vente & conversion", icon: "▲" },
  { id: "accompagnement", label: "Accompagnement & formation", icon: "◐" },
  { id: "performance", label: "Performance & résultats", icon: "△" },
  { id: "pilotage", label: "Pilotage interne", icon: "☰" },
  { id: "admin", label: "Administration", icon: "⚙" },
];

let current = "overview";
let currentUser = null;

async function api(path, opts = {}) {
  const res = await fetch(API + path, { ...opts, credentials: "include" });
  if (res.status === 401) {
    window.location.href = "/login.html";
    throw new Error("Non authentifié");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Erreur API " + path);
  }
  return res.json();
}

async function checkAuth() {
  try {
    const data = await api("/api/auth/me");
    currentUser = data.user;
    document.getElementById("userBadge").textContent = `${currentUser.email} (${currentUser.role})`;
  } catch (e) {
    // api() redirige déjà vers /login.html en cas de 401
  }
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
  window.location.href = "/login.html";
}

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

function badgeClass(statut) {
  return {
    "Chaud": "badge badge-chaud",
    "Tiède": "badge badge-tiede",
    "Froid": "badge badge-froid",
    "En bonne voie": "badge badge-ok",
    "Alerte décrochage": "badge badge-alerte",
  }[statut] || "badge";
}

/* ---------------- Rendu navigation ---------------- */

function renderNav() {
  const nav = document.getElementById("nav");
  nav.innerHTML = "";
  NAV.forEach((item) => {
    const d = el("div", "nav-item" + (item.id === current ? " active" : ""), `<span>${item.icon}</span> ${item.label}`);
    d.onclick = () => { current = item.id; render(); };
    nav.appendChild(d);
  });
}

/* ---------------- KPI helper ---------------- */

function kpiCard(icon, value, label) {
  return `<div class="kpi-card">
    <div class="kpi-icon">${icon}</div>
    <div class="kpi-value">${value}</div>
    <div class="kpi-label">${label}</div>
  </div>`;
}

function barRow(label, value, max, opts = {}) {
  const pct = Math.min(100, (value / max) * 100);
  const cls = opts.warn ? "bar-fill warn" : opts.gold ? "bar-fill gold" : "bar-fill";
  return `<div class="bar-row">
    <div class="bar-label">${label}</div>
    <div class="bar-track"><div class="${cls}" style="width:${pct}%"></div></div>
    <div class="bar-value">${opts.suffix ? value + opts.suffix : Math.round(pct) + "%"}</div>
  </div>`;
}

/* Petit graphique en lignes (SVG) sans dépendance externe */
function lineChartSVG(data, keys, colors, w = 640, h = 220) {
  const pad = 30;
  const maxVal = Math.max(...data.flatMap((d) => keys.map((k) => d[k])));
  const stepX = (w - pad * 2) / (data.length - 1);
  const scaleY = (v) => h - pad - (v / maxVal) * (h - pad * 2);

  let svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">`;
  // grid
  for (let i = 0; i <= 4; i++) {
    const y = pad + ((h - pad * 2) / 4) * i;
    svg += `<line x1="${pad}" y1="${y}" x2="${w - pad}" y2="${y}" stroke="#eef0f7" stroke-width="1" />`;
  }
  keys.forEach((k, ki) => {
    const points = data.map((d, i) => `${pad + i * stepX},${scaleY(d[k])}`).join(" ");
    svg += `<polyline points="${points}" fill="none" stroke="${colors[ki]}" stroke-width="2.5" />`;
    data.forEach((d, i) => {
      svg += `<circle cx="${pad + i * stepX}" cy="${scaleY(d[k])}" r="3.5" fill="${colors[ki]}" />`;
    });
  });
  data.forEach((d, i) => {
    svg += `<text x="${pad + i * stepX}" y="${h - 6}" font-size="10" fill="#9aa0b4" text-anchor="middle">${d.mois}</text>`;
  });
  svg += `</svg>`;
  return svg;
}

function barChartSVG(data, key, labelKey, color = "#1e2761", w = 640, h = 200) {
  const pad = 30;
  const maxVal = Math.max(...data.map((d) => d[key]));
  const bw = (w - pad * 2) / data.length - 14;
  let svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">`;
  data.forEach((d, i) => {
    const barH = (d[key] / maxVal) * (h - pad * 2);
    const x = pad + i * ((w - pad * 2) / data.length) + 7;
    const y = h - pad - barH;
    svg += `<rect x="${x}" y="${y}" width="${bw}" height="${barH}" rx="4" fill="${color}" />`;
    svg += `<text x="${x + bw / 2}" y="${h - 10}" font-size="9.5" fill="#9aa0b4" text-anchor="middle">${d[labelKey]}</text>`;
    svg += `<text x="${x + bw / 2}" y="${y - 5}" font-size="10" fill="#3a3f52" text-anchor="middle">${d[key]}</text>`;
  });
  svg += `</svg>`;
  return svg;
}

/* ---------------- Vues ---------------- */

async function viewOverview(root) {
  const [ov, hist] = await Promise.all([api("/api/overview"), api("/api/historique")]);
  root.innerHTML = `
    <p class="section-sub">Synthèse consolidée des 5 modules — calculée en direct depuis les données de l'entreprise</p>
    <div class="kpi-grid">
      ${kpiCard("◎", ov.totalLeads, "Leads qualifiés (mois)")}
      ${kpiCard("▲", ov.leadsChauds, "Leads chauds (score ≥ 75)")}
      ${kpiCard("◐", ov.alertesDecrochage, "Clients en alerte décrochage")}
      ${kpiCard("△", (ov.roiMoyen >= 0 ? "+" : "") + ov.roiMoyen + " %", "ROI moyen client")}
    </div>
    <div class="panel">
      <h3>Évolution leads vs. clients convertis</h3>
      ${lineChartSVG(hist, ["leads", "clients"], ["#312e81", "#f2a93b"])}
      <div class="explain">● Bleu = leads générés &nbsp; ● Orange = clients convertis</div>
    </div>
    <div class="two-col">
      <div class="panel">
        <h3>⚠ Alertes actives</h3>
        <div style="font-size:13px; line-height:1.9;">
          ${ov.alertesDecrochage} client(s) en alerte décrochage à traiter en priorité.<br/>
          ${ov.surcharges.length ? "Surcharge détectée : " + ov.surcharges.join(", ") : "Aucune surcharge d'équipe détectée."}
        </div>
      </div>
      <div class="panel">
        <h3>✓ Meilleur canal d'acquisition</h3>
        <div style="font-size:22px; font-weight:800; color:var(--navy);">${ov.meilleurCanal}</div>
        <div class="explain">Canal générant le plus de leads ce mois-ci</div>
      </div>
    </div>
  `;
}

async function viewMarketing(root) {
  const prospects = await api("/api/prospects");
  const parCanal = {};
  prospects.forEach((p) => { parCanal[p.canal] = (parCanal[p.canal] || 0) + 1; });
  const canalData = Object.entries(parCanal).map(([canal, leads]) => ({ canal, leads }));

  root.innerHTML = `
    <p class="section-sub">Scoring automatique des prospects — modèle pondéré et explicable</p>
    <div class="panel">
      <h3>Leads par canal</h3>
      ${barChartSVG(canalData, "leads", "canal")}
    </div>
    <div class="panel">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <h3 style="margin:0;">Scoring des prospects</h3>
        <button class="btn" id="btnAdd">+ Ajouter un prospect</button>
      </div>
      <div id="addForm" style="display:none; margin-bottom:16px;">
        <div class="form-grid">
          <input id="f_nom" placeholder="Nom du prospect" />
          <select id="f_canal">
            <option>LinkedIn</option><option>Instagram</option><option>Google Ads</option><option>SEO organique</option><option>Autre</option>
          </select>
          <input id="f_budget" type="number" placeholder="Budget estimé (FCFA)" />
          <input id="f_interactions" type="number" placeholder="Nombre d'interactions" />
          <input id="f_delai" type="number" placeholder="Délai de réponse (jours)" />
          <select id="f_secteur">
            <option>Commerce</option><option>Services</option><option>Digital</option><option>Autre</option>
          </select>
        </div>
        <button class="btn" id="btnSave">Calculer le score et enregistrer</button>
      </div>
      <table>
        <thead><tr><th>Prospect</th><th>Canal</th><th>Score IA</th><th>Statut</th></tr></thead>
        <tbody>
          ${prospects.map((p) => `
            <tr>
              <td>${p.nom}</td>
              <td>${p.canal}</td>
              <td style="width:180px;">
                <div class="bar-row" style="margin:0;">
                  <div class="bar-track" style="width:90px;"><div class="bar-fill" style="width:${p.score}%"></div></div>
                  <div class="bar-value">${p.score}</div>
                </div>
              </td>
              <td><span class="${badgeClass(p.statut)}">${p.statut}</span></td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById("btnAdd").onclick = () => {
    document.getElementById("addForm").style.display = "block";
  };
  document.getElementById("btnSave").onclick = async () => {
    const payload = {
      nom: document.getElementById("f_nom").value,
      canal: document.getElementById("f_canal").value,
      budgetEstime: document.getElementById("f_budget").value,
      interactions: document.getElementById("f_interactions").value,
      delaiReponseJours: document.getElementById("f_delai").value,
      secteur: document.getElementById("f_secteur").value,
    };
    await api("/api/prospects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    viewMarketing(root);
  };
}

async function viewVente(root) {
  const prospects = await api("/api/prospects");
  const etapes = [
    { etape: "Total prospects", valeur: prospects.length },
    { etape: "Score ≥ 50 (qualifiés)", valeur: prospects.filter((p) => p.score >= 50).length },
    { etape: "Score ≥ 75 (chauds)", valeur: prospects.filter((p) => p.score >= 75).length },
  ];
  const risques = prospects
    .filter((p) => p.statut !== "Chaud")
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);

  root.innerHTML = `
    <p class="section-sub">Pipeline commercial et détection des risques de non-conversion</p>
    <div class="panel">
      <h3>Tunnel de conversion</h3>
      ${barChartSVG(etapes, "valeur", "etape", "#312e81")}
    </div>
    <div class="panel">
      <h3>⚠ Prospects à relancer en priorité (score faible)</h3>
      <table>
        <thead><tr><th>Prospect</th><th>Canal</th><th>Score</th><th>Recommandation</th></tr></thead>
        <tbody>
          ${risques.map((p) => `
            <tr>
              <td>${p.nom}</td><td>${p.canal}</td>
              <td>${p.score}</td>
              <td>${p.score < 35 ? "Relance ou désengagement" : "Relance sous 48h"}</td>
            </tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;
}

async function viewAccompagnement(root) {
  const clients = await api("/api/clients");
  root.innerHTML = `
    <p class="section-sub">Suivi de la progression et détection précoce du décrochage</p>
    <div class="kpi-grid">
      ${kpiCard("◐", clients.length, "Programmes actifs")}
      ${kpiCard("⚠", clients.filter((c) => c.churn.statut === "Alerte décrochage").length, "Alertes décrochage")}
      ${kpiCard("✓", Math.round(clients.reduce((s, c) => s + c.progression, 0) / clients.length) + " %", "Progression moyenne")}
    </div>
    <div class="panel">
      <h3>Suivi des clients accompagnés</h3>
      ${clients.map((c) => `
        <div class="bar-row">
          <div class="bar-label">${c.nom}<br/><span style="color:#9aa0b4; font-size:10.5px;">${c.programme}</span></div>
          <div class="bar-track"><div class="bar-fill ${c.churn.statut === "Alerte décrochage" ? "warn" : ""}" style="width:${c.progression}%"></div></div>
          <div class="bar-value">${c.progression}%</div>
          <div style="width:110px; text-align:right; font-size:11px; color:#9aa0b4;">${c.joursInactif} j. inactif</div>
          <div style="width:150px; text-align:right;"><span class="${badgeClass(c.churn.statut)}">${c.churn.statut}</span></div>
          ${c.churn.statut === "Alerte décrochage" ? `<button class="small-btn" data-id="${c.id}">Marquer contacté</button>` : ""}
        </div>
      `).join("")}
    </div>
  `;
  root.querySelectorAll(".small-btn").forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/clients/${btn.dataset.id}/activite`, { method: "POST" });
      viewAccompagnement(root);
    };
  });
}

async function viewPerformance(root) {
  const clients = await api("/api/clients");
  const data = clients.map((c) => ({ client: c.nom, roi: c.roi.variationPourcent }));
  root.innerHTML = `
    <p class="section-sub">Mesure d'impact réel des accompagnements (variation de CA)</p>
    <div class="kpi-grid">
      ${kpiCard("△", "+" + Math.round(clients.reduce((s, c) => s + c.roi.variationPourcent, 0) / clients.length) + " %", "ROI moyen")}
      ${kpiCard("✓", clients.filter((c) => c.roi.variationPourcent >= 40).length + " / " + clients.length, "Objectif +40% atteint")}
    </div>
    <div class="panel">
      <h3>Variation de chiffre d'affaires par client (%)</h3>
      ${barChartSVG(data, "roi", "client", "#f2a93b")}
    </div>
  `;
}

async function viewPilotage(root) {
  const [equipe, offres] = await Promise.all([api("/api/equipe"), api("/api/offres")]);
  root.innerHTML = `
    <p class="section-sub">Charge de l'équipe et rentabilité par type d'offre</p>
    <div class="two-col">
      <div class="panel">
        <h3>Charge de l'équipe</h3>
        ${equipe.map((m) => barRow(m.nom, m.chargePourcent, 100, { warn: m.surcharge, suffix: "%" })).join("")}
      </div>
      <div class="panel">
        <h3>Répartition du chiffre d'affaires par offre</h3>
        ${offres.map((o) => barRow(o.type, o.partCA, 100, { gold: true, suffix: "%" })).join("")}
      </div>
    </div>
  `;
}

async function viewAdmin(root) {
  let log = [];
  try { log = await api("/api/admin/alerts-log"); } catch (e) {}

  root.innerHTML = `
    <p class="section-sub">Import de données réelles, déclenchement des alertes, et journal d'activité</p>

    <div class="panel">
      <h3>Importer des prospects depuis un fichier CSV</h3>
      <p style="font-size:12.5px; color:var(--gray); margin-bottom:10px;">
        Colonnes attendues : <code>nom, canal, budget_estime, interactions, delai_reponse_jours, secteur</code>
      </p>
      <input type="file" id="csvFile" accept=".csv" />
      <button class="btn" id="btnImport" style="margin-left:10px;">Importer</button>
      <div id="importResult" style="margin-top:10px; font-size:12.5px;"></div>
    </div>

    <div class="panel">
      <h3>Déclencher la vérification des alertes (e-mail / SMS)</h3>
      <p style="font-size:12.5px; color:var(--gray); margin-bottom:10px;">
        Analyse tous les clients et envoie une alerte réelle si un e-mail/téléphone de destinataire est renseigné
        ci-dessous et que les identifiants SMTP/Twilio sont configurés dans le fichier <code>.env</code> du serveur.
      </p>
      <div class="form-grid">
        <input id="alertEmail" placeholder="E-mail du destinataire (ex: pdg@...)" />
        <input id="alertPhone" placeholder="Téléphone du destinataire (ex: +225...)" />
      </div>
      <button class="btn" id="btnRunAlerts">Lancer la vérification maintenant</button>
      <div id="alertResult" style="margin-top:10px; font-size:12.5px;"></div>
    </div>

    <div class="panel">
      <h3>Journal des alertes envoyées</h3>
      <table>
        <thead><tr><th>Date</th><th>Cible</th><th>Canal</th><th>Statut</th></tr></thead>
        <tbody>
          ${log.length ? log.map((l) => `
            <tr>
              <td>${new Date(l.created_at).toLocaleString("fr-FR")}</td>
              <td>${l.cible}</td>
              <td>${l.canal}</td>
              <td>${l.statut}</td>
            </tr>`).join("") : `<tr><td colspan="4" style="color:#9aa0b4;">Aucune alerte envoyée pour l'instant</td></tr>`}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById("btnImport").onclick = async () => {
    const fileInput = document.getElementById("csvFile");
    const resultEl = document.getElementById("importResult");
    if (!fileInput.files.length) { resultEl.textContent = "Choisissez un fichier CSV d'abord."; return; }
    const text = await fileInput.files[0].text();
    try {
      const r = await api("/api/import/prospects-csv", { method: "POST", headers: { "Content-Type": "text/csv" }, body: text });
      resultEl.textContent = `✓ ${r.importes} prospect(s) importé(s) et scoré(s) automatiquement.`;
    } catch (e) {
      resultEl.textContent = "Erreur : " + e.message;
    }
  };

  document.getElementById("btnRunAlerts").onclick = async () => {
    const email = document.getElementById("alertEmail").value.trim();
    const phone = document.getElementById("alertPhone").value.trim();
    const resultEl = document.getElementById("alertResult");
    resultEl.textContent = "Analyse en cours...";
    try {
      const r = await api("/api/admin/run-alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, phone }) });
      resultEl.innerHTML = r.resultats.length
        ? r.resultats.map((x) => `${x.client} → e-mail: ${x.emailStatut}, sms: ${x.smsStatut}`).join("<br/>")
        : "Aucune situation à risque détectée actuellement.";
      viewAdmin(root);
    } catch (e) {
      resultEl.textContent = "Erreur : " + e.message;
    }
  };
}

const VIEWS = {
  overview: { title: "Vue d'ensemble", render: viewOverview },
  marketing: { title: "Marketing & acquisition", render: viewMarketing },
  vente: { title: "Vente & conversion", render: viewVente },
  accompagnement: { title: "Accompagnement & formation", render: viewAccompagnement },
  performance: { title: "Performance & résultats", render: viewPerformance },
  pilotage: { title: "Pilotage interne", render: viewPilotage },
  admin: { title: "Administration", render: viewAdmin },
};

async function render() {
  renderNav();
  const view = VIEWS[current];
  document.getElementById("pageTitle").textContent = view.title;
  const root = document.getElementById("content");
  root.innerHTML = `<div class="section-title">${view.title}</div>`;
  try {
    await view.render(root);
  } catch (e) {
    root.innerHTML += `<div class="panel">Erreur de chargement : ${e.message}</div>`;
  }
}

checkAuth().then(() => { render(); loadChatHistory(); });

/* ---------------- Assistant conversationnel ---------------- */

let chatOpen = false;

function toggleChat() {
  chatOpen = !chatOpen;
  document.getElementById("chatPanel").style.display = chatOpen ? "flex" : "none";
  if (chatOpen) document.getElementById("chatInput").focus();
}

function appendChatMessage(text, who, source) {
  const box = document.getElementById("chatMessages");
  const div = document.createElement("div");
  div.className = "chat-msg " + who;
  div.innerHTML = text.replace(/\n/g, "<br/>") + (source ? `<span class="src">source : ${source}</span>` : "");
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function loadChatHistory() {
  try {
    const history = await api("/api/assistant/history");
    if (!history.length) {
      appendChatMessage("Bonjour 👋 Je suis l'assistant KELVYN OS, disponible en continu. Posez-moi une question sur vos leads, vos clients ou votre équipe — ou tapez « aide ».", "bot");
      return;
    }
    history.forEach((h) => {
      appendChatMessage(h.message, "user");
      appendChatMessage(h.reponse, "bot", h.source);
    });
  } catch (e) { /* pas grave si l'historique ne charge pas */ }
}

async function sendChat() {
  const input = document.getElementById("chatInput");
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  appendChatMessage(message, "user");
  document.getElementById("chatStatus").textContent = "● réflexion...";
  try {
    const r = await api("/api/assistant/chat", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
    });
    appendChatMessage(r.reponse, "bot", r.source);
  } catch (e) {
    appendChatMessage("Erreur : " + e.message, "bot");
  }
  document.getElementById("chatStatus").textContent = "● disponible";
}
