import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseUrl = process.env.GC_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const pageErrors = [];

page.on("pageerror", error => pageErrors.push(error.message));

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
  assert.deepEqual(pageErrors, [], "Uncaught browser JavaScript errors: " + pageErrors.join(" | "));

  console.log(JSON.stringify({
    status: "passed",
    title: shell.title,
    oneCharacterSearch: searchState
  }, null, 2));
} finally {
  await browser.close();
}
