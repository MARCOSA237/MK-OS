"use strict";

const https = require("https");

/**
 * Appelle le modèle Google Gemini via son API HTTPS native (REST
 * generateContent), sans SDK. Nécessite GEMINI_API_KEY dans .env. Si
 * absente, le module appelant (assistant.js) se rabat automatiquement sur
 * les réponses par règles.
 *
 * Doc officielle : https://ai.google.dev/api/generate-content
 * Clé API gratuite : https://aistudio.google.com/apikey
 * Modèle configurable via GEMINI_MODEL. Par défaut : "gemini-flash-latest",
 * un alias toujours à jour maintenu par Google (évite de casser le code
 * quand une génération de modèle est retirée, comme "gemini-2.5-flash" qui
 * n'est plus disponible pour les nouvelles clés). Sinon, utilisez un nom
 * explicite type "gemini-3.6-flash".
 *
 * Le paramètre `overrides` permet de rediriger l'appel vers un faux serveur
 * local pendant les tests (voir tests/fake-claude-server.js).
 */
function askAssistant({ system, message }, overrides = {}) {
  return new Promise((resolve, reject) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return reject(new Error("GEMINI_API_KEY absente de .env"));

    const model = process.env.GEMINI_MODEL || "gemini-flash-latest";

    const payload = JSON.stringify({
      contents: [
        { role: "user", parts: [{ text: message }] },
      ],
      systemInstruction: {
        parts: [{ text: system }],
      },
      generationConfig: {
        maxOutputTokens: 400,
      },
    });

    const options = {
      hostname: overrides.host || "generativelanguage.googleapis.com",
      port: overrides.port || 443,
      path: overrides.path || `/v1beta/models/${model}:generateContent`,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
        "Content-Length": Buffer.byteLength(payload),
      },
      rejectUnauthorized: overrides.rejectUnauthorized !== false,
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const err = new Error(`API Gemini a répondu ${res.statusCode} : ${data}`);
          err.statusCode = res.statusCode;
          let status;
          try {
            const parsedErr = JSON.parse(data);
            status = parsedErr && parsedErr.error && parsedErr.error.status;
          } catch (_) {
            // corps d'erreur non JSON, on garde status undefined
          }
          // Gemini renvoie 429 / RESOURCE_EXHAUSTED quand le quota gratuit
          // ou le budget est dépassé, et 400/403 en cas de clé invalide.
          err.quotaExceeded = res.statusCode === 429 || status === "RESOURCE_EXHAUSTED";
          err.authError = res.statusCode === 400 || res.statusCode === 403;
          return reject(err);
        }
        try {
          const parsed = JSON.parse(data);
          const text =
            (parsed.candidates &&
              parsed.candidates[0] &&
              parsed.candidates[0].content &&
              parsed.candidates[0].content.parts &&
              parsed.candidates[0].content.parts[0] &&
              parsed.candidates[0].content.parts[0].text) ||
            "";
          resolve(text.trim() || "(réponse vide)");
        } catch (e) {
          reject(new Error("Réponse API illisible : " + data));
        }
      });
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

module.exports = { askAssistant };