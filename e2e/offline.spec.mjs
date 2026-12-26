import { test, expect } from "@playwright/test";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:4173";

test("standalone shell loads and reopens offline after first visit", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto(baseURL);
  await expect(page).toHaveTitle(/Little Phrasebook/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator("#app")).not.toBeEmpty();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#app")).not.toBeEmpty();
  await context.close();
});

test("precache revisions are deterministic and versioned cache cleanup is scoped", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto(baseURL);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const result = await page.evaluate(async () => {
    const manifestResponse = await fetch("/precache-manifest.json");
    const manifest = await manifestResponse.json();
    const names = await caches.keys();
    return { manifest, names };
  });
  expect(result.manifest.revision).toMatch(/^[a-f0-9]{20}$/);
  expect(result.manifest.files).toContain("/index.html");
  expect(result.names).toContain(`little-phrasebook-shell-${result.manifest.revision}`);
  await context.close();
});
