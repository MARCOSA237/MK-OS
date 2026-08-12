"use strict";

const https = require("https");
const querystring = require("querystring");

/**
 * Envoie un SMS réel via l'API REST de Twilio, en HTTPS natif (module "https"
 * de Node), sans passer par le SDK "twilio". Nécessite dans .env :
 * TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER.
 *
 * Le paramètre `apiHost`/`apiPort` permet de rediriger les appels vers un
 * faux serveur local pendant les tests (voir tests/fake-twilio-server.js).
 */
function sendSMS({ to, body }, overrides = {}) {
  return new Promise((resolve, reject) => {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM_NUMBER;

    if (!accountSid || !authToken || !from) {
      return reject(new Error("Configuration Twilio manquante dans .env (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER)"));
    }

    const payload = querystring.stringify({ To: to, From: from, Body: body });
    const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

    const options = {
      hostname: overrides.host || "api.twilio.com",
      port: overrides.port || 443,
      path: `/2010-04-01/Accounts/${accountSid}/Messages.json`,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(payload),
        "Authorization": `Basic ${auth}`,
      },
      rejectUnauthorized: overrides.rejectUnauthorized !== false,
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ ok: true, status: res.statusCode, body: data });
        } else {
          reject(new Error(`Twilio a répondu ${res.statusCode} : ${data}`));
        }
      });
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

module.exports = { sendSMS };
