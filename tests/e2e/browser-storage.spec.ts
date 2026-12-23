import { test, expect, resetData, loginUI, waitForSignedOut } from "./fixtures";

type StorageSnapshot = {
  localStorageKeys: string[];
  sessionStorageKeys: string[];
  indexedDbNames: string[];
  cacheNames: string[];
  cachedApiRequests: string[];
  serviceWorkerScopes: string[];
};

async function storageSnapshot(page: import("@playwright/test").Page): Promise<StorageSnapshot> {
  return page.evaluate(async () => {
    const cacheNames = "caches" in window ? await caches.keys() : [];
    const cachedApiRequests: string[] = [];
    for (const name of cacheNames) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname.startsWith("/api/v1/")) cachedApiRequests.push(request.url);
      }
    }
    const databases = typeof indexedDB.databases === "function" ? await indexedDB.databases() : [];
    const registrations = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistrations() : [];
    return {
      localStorageKeys: Object.keys(localStorage).sort(),
      sessionStorageKeys: Object.keys(sessionStorage).sort(),
      indexedDbNames: databases.map((database) => database.name || "(unnamed)").sort(),
      cacheNames: cacheNames.sort(),
      cachedApiRequests,
      serviceWorkerScopes: registrations.map((registration) => registration.scope).sort(),
    };
  });
}

test.beforeEach(resetData);

test("Chrome DevTools storage and background service audit", async ({ page, context }) => {
  const consoleMessages: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => consoleMessages.push(message.text()));
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/u/portal/auth?faculty_login");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect.poll(() => consoleMessages.filter((message) => message.includes("Dev. Raghavan")).length).toBe(1);

  const before = await storageSnapshot(page);
  expect(before.localStorageKeys).not.toContain("token");
  expect(before.sessionStorageKeys).not.toContain("token");

  await loginUI(page, "faculty");
  const signedIn = await storageSnapshot(page);
  expect(signedIn.localStorageKeys).toContain("token");
  expect(signedIn.localStorageKeys).toContain("sessionId");

  const cookies = (await context.cookies()).map(({ name, httpOnly, secure, sameSite }) => ({
    name,
    httpOnly,
    secure,
    sameSite,
  }));
  expect(signedIn.cachedApiRequests).toEqual([]);

  const previewScope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register("/notification-preview-sw.js", {
      scope: "/notification-preview/",
    });
    const scope = registration.scope;
    await registration.unregister();
    return scope;
  });
  expect(previewScope).toContain("/notification-preview/");

  await page.getByRole("button", { name: /account menu/i }).click();
  await page.getByRole("menuitem", { name: /log ?out|sign ?out/i }).click();
  await waitForSignedOut(page);
  const signedOut = await storageSnapshot(page);
  expect(signedOut.localStorageKeys).not.toContain("token");
  expect(signedOut.localStorageKeys).not.toContain("sessionId");
  expect(signedOut.sessionStorageKeys).not.toContain("token");
  expect(signedOut.cachedApiRequests).toEqual([]);
  expect(pageErrors).toEqual([]);

  // Report names and flags only. Never print token, cookie, or IndexedDB values.
  console.log("Browser storage audit", JSON.stringify({ before, signedIn, signedOut, cookies, previewScope }));
});
