const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("ERREUR JS:", e.message));
  page.on("console", (msg) => { if (msg.type() === "error") console.log("CONSOLE ERROR:", msg.text()); });

  console.log("→ Ouverture de la page d'accueil (doit rediriger vers le login)...");
  await page.goto("http://localhost:4000/index.html");
  await page.waitForTimeout(500);
  console.log("URL actuelle:", page.url());
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-1-login.png" });

  console.log("→ Connexion...");
  await page.fill("#email", "pdg@miloetkelvyn.com");
  await page.fill("#password", "MotDePasse123!");
  await page.click("#submit");
  await page.waitForTimeout(800);
  console.log("URL après connexion:", page.url());
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-2-overview.png" });

  console.log("→ Navigation vers Marketing...");
  await page.click("text=Marketing & acquisition");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-3-marketing.png" });

  console.log("→ Navigation vers Accompagnement...");
  await page.click("text=Accompagnement & formation");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-4-accompagnement.png" });

  console.log("→ Navigation vers Administration...");
  await page.click("text=Administration");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-5-admin.png" });

  console.log("→ Test de l'assistant conversationnel...");
  await page.click("#chatBubble");
  await page.waitForTimeout(400);
  await page.fill("#chatInput", "Quels sont les leads chauds ?");
  await page.click(".chat-input-row button");
  await page.waitForTimeout(700);
  const chatContent = await page.locator("#chatMessages").innerText();
  console.log("--- Contenu du chat ---");
  console.log(chatContent);
  await page.screenshot({ path: "/home/claude/kelvynos-pro/tests/shot-6-chat.png" });

  await browser.close();
  console.log("✓ Terminé");
})();
