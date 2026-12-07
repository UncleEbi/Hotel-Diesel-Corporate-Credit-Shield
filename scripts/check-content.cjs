const { chromium } = require("/opt/freecode-tools/node_modules/playwright");
const BASE = "http://127.0.0.1:3000";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.FREECODE_CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(BASE, { waitUntil: "networkidle" });
  const seats = page.locator(".seat");
  if (await seats.count()) await seats.first().click();
  await page.waitForTimeout(300);
  const enter = page.locator("button").filter({ hasText: /Enter|Open|Sign in|Continue/i }).last();
  if (await enter.count()) await enter.click().catch(() => {});
  await page.waitForTimeout(1500);

  const grab = async (hash) => {
    await page.evaluate((h) => (window.location.hash = `#/${h}`), hash);
    await page.waitForTimeout(900);
    return (await page.locator("body").innerText()).replace(/\n{2,}/g, "\n").slice(0, 1400);
  };

  const dash = await grab("");
  const alerts = await grab("alerts");
  const events = await grab("events");

  // Exercise the operator's form validation path in the browser.
  await page.evaluate(() => (window.location.hash = "#/diesel"));
  await page.waitForTimeout(900);
  const dieselForm = await page.locator("form").first().innerText();

  console.log("=== DASHBOARD ===\n" + dash);
  console.log("\n=== ALERTS ===\n" + alerts.slice(0, 700));
  console.log("\n=== EVENTS ===\n" + events.slice(0, 700));
  console.log("\n=== SHIFT FORM FIELDS ===\n" + dieselForm.slice(0, 500));
  console.log("\n=== PAGE ERRORS ===", JSON.stringify(errors));
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e.message);
  process.exit(1);
});
