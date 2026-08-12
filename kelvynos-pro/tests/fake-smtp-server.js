"use strict";
const net = require("net");
const tls = require("tls");
const fs = require("fs");
const path = require("path");

const tlsOptions = {
  key: fs.readFileSync(path.join(__dirname, "key.pem")),
  cert: fs.readFileSync(path.join(__dirname, "cert.pem")),
};

let receivedMail = null;

const server = net.createServer((socket) => {
  socket.write("220 fake-smtp.local ESMTP\r\n");
  let inData = false;
  let dataBuffer = "";
  let authStep = 0;
  let plainSocket = socket;

  function attach(sock) {
    sock.on("data", (chunk) => {
      const line = chunk.toString("utf-8").trim();

      if (inData) {
        dataBuffer += chunk.toString("utf-8");
        if (dataBuffer.endsWith("\r\n.\r\n")) {
          inData = false;
          receivedMail = dataBuffer.slice(0, -5);
          sock.write("250 OK: message accepté\r\n");
        }
        return;
      }

      if (/^EHLO/i.test(line)) {
        sock.write("250-fake-smtp.local\r\n250-STARTTLS\r\n250 AUTH LOGIN\r\n");
      } else if (/^STARTTLS/i.test(line)) {
        sock.write("220 Prêt à démarrer TLS\r\n");
        const secureSocket = new tls.TLSSocket(sock, { isServer: true, ...tlsOptions });
        attach(secureSocket);
      } else if (/^AUTH LOGIN/i.test(line)) {
        authStep = 1;
        sock.write("334 VXNlcm5hbWU6\r\n"); // "Username:"
      } else if (authStep === 1) {
        authStep = 2;
        sock.write("334 UGFzc3dvcmQ6\r\n"); // "Password:"
      } else if (authStep === 2) {
        authStep = 0;
        sock.write("235 Authentification réussie\r\n");
      } else if (/^MAIL FROM/i.test(line)) {
        sock.write("250 OK\r\n");
      } else if (/^RCPT TO/i.test(line)) {
        sock.write("250 OK\r\n");
      } else if (/^DATA/i.test(line)) {
        inData = true;
        dataBuffer = "";
        sock.write("354 Envoyez le contenu, terminez par <CRLF>.<CRLF>\r\n");
      } else if (/^QUIT/i.test(line)) {
        sock.write("221 Bye\r\n");
        sock.end();
      } else {
        sock.write("250 OK\r\n");
      }
    });
  }

  attach(plainSocket);
});

server.listen(2525, () => {
  console.log("Faux serveur SMTP en écoute sur le port 2525");
});

process.on("SIGTERM", () => server.close());

module.exports = { server, getReceivedMail: () => receivedMail };
