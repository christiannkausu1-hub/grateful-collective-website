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

  await page.locator("#gcGlobalSearchInput").fill("a");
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

  await page.locator("#gcGlobalSearchInput").fill("ab");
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

  await page.keyboard.press("Control+k");
  const keyboardSearchFocused = await page.evaluate(
    () => document.activeElement?.id === "gcGlobalSearchInput"
  );
  assert.equal(keyboardSearchFocused, true, "Ctrl+K did not focus global search.");
  await page.keyboard.press("Escape");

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
    oneCharacterSearch: searchState,
    twoCharacterSearch,
    clearedSearch,
    keyboardSearchFocused,
    mobileLayout,
    pageErrors,
    localResourceFailures: localFailures
  }, null, 2));
} finally {
  await browser.close();
}
