const { chromium } = require("/opt/freecode-tools/node_modules/playwright");
const BASE = "http://127.0.0.1:3000";

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.FREECODE_CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 940 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "artifacts/readme/01-seat-picker.png" });

  const seats = page.locator(".seat");
  if (await seats.count()) await seats.first().click();
  await page.waitForTimeout(250);
  const enter = page.locator("button").filter({ hasText: /Enter|Open|Sign in|Continue/i }).last();
  if (await enter.count()) await enter.click().catch(() => {});
  await page.waitForTimeout(1600);

  const shots = [
    ["", "02-dashboard"],
    ["alerts", "03-leakage-alerts"],
    ["diesel", "04-shift-log"],
    ["events", "05-events"],
    ["debtors", "06-credit-control"],
    ["team", "07-team"],
  ];
  for (const [hash, name] of shots) {
    await page.evaluate((h) => (window.location.hash = `#/${h}`), hash);
    await page.waitForTimeout(1100);
    await page.screenshot({ path: `artifacts/readme/${name}.png` });
  }

  /* Open a booking ledger to show the extras + signature flow. */
  await page.evaluate(() => (window.location.hash = "#/events"));
  await page.waitForTimeout(1000);
  const open = page.locator("button").filter({ hasText: /Open ledger/i }).first();
  if (await open.count()) {
    await open.click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: "artifacts/readme/08-booking-ledger.png" });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }

  /* Mobile: dashboard and the operator's shift logger. */
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await mobile.waitForTimeout(1600);
  await mobile.screenshot({ path: "artifacts/readme/09-mobile-seats.png" });
  const mSeats = mobile.locator(".seat");
  if (await mSeats.count()) {
    await mSeats.nth(3).click(); // generator operator
    await mobile.waitForTimeout(250);
    const mEnter = mobile.locator("button").filter({ hasText: /Enter|Open|Sign in|Continue/i }).last();
    if (await mEnter.count()) await mEnter.click().catch(() => {});
    await mobile.waitForTimeout(1600);
    await mobile.evaluate(() => (window.location.hash = "#/diesel"));
    await mobile.waitForTimeout(1300);
    await mobile.screenshot({ path: "artifacts/readme/10-mobile-shift-log.png" });
  }

  console.log(JSON.stringify({ errors: errors.slice(0, 10) }, null, 2));
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e.message);
  process.exit(1);
});
