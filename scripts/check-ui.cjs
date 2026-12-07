const { chromium } = require("/opt/freecode-tools/node_modules/playwright");

const BASE = "http://127.0.0.1:3000";
const ROUTES = [
  ["", "Command view"],
  ["diesel", "Shift log"],
  ["deliveries", "Diesel deliveries"],
  ["events", "Events & extras"],
  ["debtors", "Credit control"],
  ["alerts", "Leakage alerts"],
  ["reports", "Reports"],
  ["audit", "Audit trail"],
  ["team", "Team & access"],
];

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.FREECODE_CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

  await page.goto(BASE, { waitUntil: "networkidle" });

  const bodyAfterLoad = (await page.locator("body").innerText()).slice(0, 600);
  const seats = page.locator(".seat");
  const seatCount = await seats.count();

  if (seatCount > 0) {
    await seats.first().click();
    await page.waitForTimeout(250);
  }
  const enter = page.locator("button").filter({ hasText: /Enter|Open|Sign in|Continue/i }).last();
  if (await enter.count()) {
    await enter.click().catch(() => {});
  }
  await page.waitForTimeout(1500);

  const results = [];
  for (const [path, expected] of ROUTES) {
    await page.evaluate((p) => (window.location.hash = `#/${p}`), path);
    await page.waitForTimeout(750);
    const h1 = (await page.locator("h1").first().textContent().catch(() => null))?.trim() ?? null;
    const text = await page.locator("body").innerText();
    const notFound = /Page not found|Not built yet/.test(text);
    results.push({ path: path || "/", expected, h1, ok: !notFound && !!h1 });
  }

  await page.evaluate(() => (window.location.hash = "#/"));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "artifacts/dashboard-owner.png" });
  await page.evaluate(() => (window.location.hash = "#/diesel"));
  await page.waitForTimeout(1000);
  await page.screenshot({ path: "artifacts/shift-log.png" });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(`${BASE}/#/`, { waitUntil: "networkidle" });
  await mobile.waitForTimeout(1500);
  await mobile.screenshot({ path: "artifacts/mobile-gate.png" });

  console.log(
    JSON.stringify(
      { seatCount, bodyAfterLoad, results, errors: errors.slice(0, 12) },
      null,
      2,
    ),
  );
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e.message);
  process.exit(1);
});
