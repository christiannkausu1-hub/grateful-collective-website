import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseUrl = process.env.GC_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const pageErrors = [];
const localFailures = [];
const origin = new URL(baseUrl).origin;

page.on("pageerror", error => pageErrors.push(error.message));
page.on("requestfailed", request => {
  if (new URL(request.url()).origin === origin) {
    localFailures.push(request.url() + ": " + (request.failure()?.errorText || "request failed"));
  }
});
page.on("response", response => {
  if (new URL(response.url()).origin === origin && response.status() >= 400) {
    localFailures.push(response.status() + " " + response.url());
  }
});

try {
  const response = await page.goto(baseUrl, {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });

  assert(response && response.ok(), "Website did not return a successful HTTP response.");
  await page.waitForTimeout(1000);

  const shell = await page.evaluate(() => ({
    title: document.title,
    searchInput: Boolean(document.querySelector("#gcGlobalSearchInput")),
    searchResults: Boolean(document.querySelector("#gcGlobalSearchResults"))
  }));

  assert(shell.title.includes("THE GRATEFUL COLLECTIVE"), "Website title was not rendered.");
  assert(shell.searchInput, "Global search input is missing.");
  assert(shell.searchResults, "Global search results container is missing.");

  const pwaState = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) {
      throw new Error("Service workers are not supported in the browser context.");
    }

    const registration = await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("The app service worker did not become ready within 15 seconds.")),
        15000
      );
      navigator.serviceWorker.ready.then(
        value => {
          clearTimeout(timeout);
          resolve(value);
        },
        error => {
          clearTimeout(timeout);
          reject(error);
        }
      );
    });

    const workerResponse = await fetch(
      new URL("./service-worker.js", document.baseURI),
      { cache: "no-store" }
    );
    if (!workerResponse.ok) {
      throw new Error("Could not read the deployed service worker source.");
    }

    const workerSource = await workerResponse.text();
    const cacheMatch = workerSource.match(/\bconst\s+GC_CACHE\s*=\s*(['"])(.*?)\1/);
    const assetsMatch = workerSource.match(/\bconst\s+GC_ASSETS\s*=\s*\[([\s\S]*?)\]/);
    if (!cacheMatch || !assetsMatch) {
      throw new Error("Service worker cache declarations could not be inspected.");
    }

    const cacheName = cacheMatch[2];
    const assetPaths = [...assetsMatch[1].matchAll(/(['"])(.*?)\1/g)]
      .map(match => match[2]);
    const cacheNames = await caches.keys();
    if (!cacheNames.includes(cacheName)) {
      throw new Error("The service worker activated without creating its declared cache.");
    }

    const cache = await caches.open(cacheName);
    const assets = await Promise.all(assetPaths.map(async path => ({
      path,
      cached: Boolean(await cache.match(new URL(path, registration.scope).href))
    })));

    return {
      activeWorker: Boolean(registration.active),
      scope: registration.scope,
      cacheName,
      assets
    };
  });

  assert(pwaState.activeWorker, "The app service worker is not active.");
  assert(
    pwaState.assets.length > 0 && pwaState.assets.every(asset => asset.cached),
    "The service worker did not precache every declared asset: " + JSON.stringify(pwaState.assets)
  );

  await page.evaluate(() => {
    const input = document.querySelector("#gcGlobalSearchInput");
    input.value = "a";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(350);

  const searchState = await page.evaluate(() => {
    const input = document.querySelector("#gcGlobalSearchInput");
    const results = document.querySelector("#gcGlobalSearchResults");
    return {
      value: input.value,
      expanded: input.getAttribute("aria-expanded"),
      hidden: results.hidden,
      resultCount: results.children.length
    };
  });

  assert.equal(searchState.value, "a", "One-character query was not retained.");
  assert.equal(searchState.expanded, "true", "One-character query did not expand search results.");
  assert.equal(searchState.hidden, false, "One-character query left search results hidden.");

  // Simulate records arriving after the user has already typed a one-letter query.
  // The open query must refresh from the new index without requiring another keystroke.
  await page.evaluate(() => {
    userRole = "administrator";
    pupils = [{ id: "gc-search-smoke-1", full_name: "Ada Smoke", class_name: "Grade 1" }];
    window.dispatchEvent(new Event("gcWorkingCapitalSourcesUpdated"));
  });
  const searchAfterDataLoad = await page.locator("#gcGlobalSearchResults").evaluate(root => ({
    resultCount: root.querySelectorAll(".gc-search-result").length,
    text: root.textContent
  }));
  assert.equal(searchAfterDataLoad.resultCount, 1, "One-character search did not refresh after records finished loading.");
  assert.match(searchAfterDataLoad.text, /Ada Smoke/, "One-character search did not show the newly loaded pupil without another keystroke.");

  await page.evaluate(() => {
    const input = document.querySelector("#gcGlobalSearchInput");
    input.value = "ab";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(180);
  const twoCharacterSearch = await page.evaluate(() => ({
    value: document.querySelector("#gcGlobalSearchInput").value,
    expanded: document.querySelector("#gcGlobalSearchInput").getAttribute("aria-expanded"),
    hidden: document.querySelector("#gcGlobalSearchResults").hidden
  }));
  assert.equal(twoCharacterSearch.value, "ab", "Two-character query was not retained.");
  assert.equal(twoCharacterSearch.expanded, "true", "Two-character query did not open search results.");
  assert.equal(twoCharacterSearch.hidden, false, "Two-character query left search results hidden.");

  await page.evaluate(() => {
    const input = document.querySelector("#gcGlobalSearchInput");
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(180);

  const clearedSearch = await page.evaluate(() => ({
    expanded: document.querySelector("#gcGlobalSearchInput").getAttribute("aria-expanded"),
    hidden: document.querySelector("#gcGlobalSearchResults").hidden,
    resultCount: document.querySelector("#gcGlobalSearchResults").children.length
  }));

  assert.equal(clearedSearch.expanded, "false", "Clearing search did not collapse its results.");
  assert.equal(clearedSearch.hidden, true, "Clearing search left the results panel visible.");

  // Exercise the custom searchable selects independently of account data.
  // A one-character query must populate options immediately, not wait for a second key.
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "gcSmokeSearchSelect";
    const select = document.createElement("select");
    select.innerHTML = [
      '<option value="">Choose an item</option>',
      '<option value="apple">Apple</option>',
      '<option value="apricot">Apricot</option>',
      '<option value="banana">Banana</option>',
      '<option value="grape">Grape</option>',
      '<option value="avocado">Avocado</option>',
      '<option value="date">Date</option>'
    ].join("");
    host.append(select);
    document.body.append(host);
  });

  const selectSearch = page.locator("#gcSmokeSearchSelect .gc-search-select-input");
  await selectSearch.waitFor({ state: "attached", timeout: 5000 });
  await selectSearch.fill("a");
  const oneLetterSelectState = await page.locator("#gcSmokeSearchSelect").evaluate(host => ({
    expanded: host.querySelector(".gc-search-select-input")?.getAttribute("aria-expanded"),
    optionCount: host.querySelectorAll(".gc-search-select-option").length,
    options: [...host.querySelectorAll(".gc-search-select-option")].map(option => option.textContent)
  }));
  assert.equal(oneLetterSelectState.expanded, "true", "One-character select query did not open its options.");
  assert.equal(oneLetterSelectState.optionCount, 6, "One-character select query did not show every matching option immediately.");

  await selectSearch.fill("ap");
  const twoLetterSelectState = await page.locator("#gcSmokeSearchSelect").evaluate(host => ({
    optionCount: host.querySelectorAll(".gc-search-select-option").length,
    options: [...host.querySelectorAll(".gc-search-select-option")].map(option => option.textContent)
  }));
  assert.deepEqual(twoLetterSelectState.options, ["Apple", "Apricot", "Grape"], "Two-character select filtering returned unexpected options.");

  await page.locator("#gcSmokeSearchSelect .gc-search-select-option").first().click();
  const selectedEntryState = await page.locator("#gcSmokeSearchSelect").evaluate(host => ({
    value: host.querySelector("select")?.value,
    label: host.querySelector(".gc-search-select-input")?.value
  }));
  assert.deepEqual(selectedEntryState, { value: "apple", label: "Apple" }, "Selecting a searchable option did not update the underlying select.");
  await page.locator("#gcSmokeSearchSelect").evaluate(host => host.remove());
  await page.waitForTimeout(80);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);
  const mobileLayout = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth
  }));
  assert(
    mobileLayout.documentWidth <= mobileLayout.viewportWidth + 2,
    "Mobile page overflows horizontally: " + JSON.stringify(mobileLayout)
  );

  assert.deepEqual(pageErrors, [], "Uncaught browser JavaScript errors: " + pageErrors.join(" | "));
  assert.deepEqual(localFailures, [], "Failed local website resources: " + localFailures.join(" | "));

  console.log(JSON.stringify({
    status: "passed",
    title: shell.title,
    pwaServiceWorker: pwaState,
    oneCharacterSearch: searchState,
    twoCharacterSearch,
    clearedSearch,
    mobileLayout,
    pageErrors,
    localResourceFailures: localFailures
  }, null, 2));
} finally {
  await browser.close();
}
