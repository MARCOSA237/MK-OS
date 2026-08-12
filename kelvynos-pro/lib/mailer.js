"use strict";

const net = require("net");
const tls = require("tls");

/**
 * Client SMTP minimal mais réel : parle directement le protocole SMTP
 * (EHLO, STARTTLS, AUTH LOGIN, MAIL FROM, RCPT TO, DATA) sur le socket TCP,
 * sans passer par une librairie comme Nodemailer. Compatible avec la plupart
 * des fournisseurs (Gmail, Outlook/Office365, OVH, etc.) en fournissant les
 * bons identifiants dans le fichier .env.
 */

function readResponse(socket) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onData = (chunk) => {
      buffer += chunk.toString("utf-8");
      // Une réponse SMTP se termine par une ligne "CODE " (espace, pas tiret)
      const lines = buffer.split("\r\n").filter(Boolean);
      const last = lines[lines.length - 1];
      if (last && /^\d{3} /.test(last)) {
        cleanup();
        resolve({ code: Number(last.slice(0, 3)), raw: buffer });
      }
    };
    const onError = (err) => { cleanup(); reject(err); };
    function cleanup() {
      socket.removeListener("data", onData);
      socket.removeListener("error", onError);
    }
    socket.on("data", onData);
    socket.on("error", onError);
  });
}

function send(socket, line) {
  socket.write(line + "\r\n");
}

async function converse(socket, cmd, expectedCode) {
  if (cmd !== null) send(socket, cmd);
  const res = await readResponse(socket);
  if (expectedCode && !String(res.code).startsWith(String(expectedCode))) {
    throw new Error(`Réponse SMTP inattendue à "${cmd}" : ${res.raw.trim()}`);
  }
  return res;
}

/**
 * Envoie un e-mail réel via un serveur SMTP.
 * Nécessite dans .env : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 * SMTP_SECURE=true pour une connexion TLS implicite (port 465),
 * sinon STARTTLS est utilisé automatiquement si le serveur le propose (port 587/25).
 */
async function sendMail({ to, subject, text }) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const implicitTLS = process.env.SMTP_SECURE === "true";

  if (!host || !user || !pass) {
    throw new Error("Configuration SMTP manquante dans .env (SMTP_HOST / SMTP_USER / SMTP_PASS)");
  }

  // SMTP_INSECURE_TLS=true ne doit servir qu'en test local (certificat auto-signé).
  // En production, avec un vrai fournisseur (Gmail, Outlook...), laisser à false.
  const rejectUnauthorized = process.env.SMTP_INSECURE_TLS !== "true";

  let socket = implicitTLS
    ? tls.connect({ host, port, rejectUnauthorized })
    : net.connect({ host, port });

  await new Promise((resolve, reject) => {
    socket.once(implicitTLS ? "secureConnect" : "connect", resolve);
    socket.once("error", reject);
  });

  await converse(socket, null, 220); // bannière du serveur
  await converse(socket, `EHLO kelvynos.local`, 250);

  if (!implicitTLS) {
    await converse(socket, "STARTTLS", 220);
    socket = tls.connect({ socket, host, rejectUnauthorized });
    await new Promise((resolve, reject) => {
      socket.once("secureConnect", resolve);
      socket.once("error", reject);
    });
    await converse(socket, `EHLO kelvynos.local`, 250);
  }

  await converse(socket, "AUTH LOGIN", 334);
  await converse(socket, Buffer.from(user).toString("base64"), 334);
  await converse(socket, Buffer.from(pass).toString("base64"), 235);

  await converse(socket, `MAIL FROM:<${from}>`, 250);
  await converse(socket, `RCPT TO:<${to}>`, 250);
  await converse(socket, "DATA", 354);

  const message = [
    `From: KELVYN OS <${from}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Content-Type: text/plain; charset=utf-8`,
    ``,
    text,
    `.`,
  ].join("\r\n");

  await converse(socket, message, 250);
  await converse(socket, "QUIT", 221);
  socket.end();

  return { ok: true };
}

module.exports = { sendMail, _internal: { converse, readResponse, send } };
