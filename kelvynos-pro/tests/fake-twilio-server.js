"use strict";
const https = require("https");
const fs = require("fs");
const path = require("path");

const options = {
  key: fs.readFileSync(path.join(__dirname, "key.pem")),
  cert: fs.readFileSync(path.join(__dirname, "cert.pem")),
};

let lastRequest = null;

const server = https.createServer(options, (req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    lastRequest = { url: req.url, headers: req.headers, body };
    console.log("Faux Twilio a reçu :", decodeURIComponent(body));
    res.writeHead(201, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ sid: "SMxxxxfakefake", status: "queued" }));
  });
});

server.listen(8443, () => console.log("Faux serveur Twilio en écoute sur le port 8443"));

module.exports = { server, getLastRequest: () => lastRequest };
