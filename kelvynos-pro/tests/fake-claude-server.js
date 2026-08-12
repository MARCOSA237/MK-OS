"use strict";
const https = require("https");
const fs = require("fs");
const path = require("path");

const options = {
  key: fs.readFileSync(path.join(__dirname, "key.pem")),
  cert: fs.readFileSync(path.join(__dirname, "cert.pem")),
};

const server = https.createServer(options, (req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const parsed = JSON.parse(body);
    console.log("Faux Claude a reçu — headers x-api-key présent:", !!req.headers["x-api-key"]);
    console.log("Message utilisateur reçu:", parsed.messages[0].content);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      content: [{ type: "text", text: "Réponse simulée de Claude à: " + parsed.messages[0].content }],
    }));
  });
});

server.listen(9443, () => console.log("Faux serveur Claude en écoute sur le port 9443"));
module.exports = { server };
