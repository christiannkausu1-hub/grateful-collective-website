import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseUrl = process.env.GC_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ reducedMotion: "reduce" });
const origin = new URL(baseUrl).origin;
const pageErrors = [];
const consoleErrors = [];
const localFailures = [];

page.on("pageerror", error => pageErrors.push(error.message));
page.on("console", message => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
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
  const response = await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  assert(response?.ok(), "Website did not return a successful HTTP response.");
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);

  const structure = await page.evaluate(() => {
    const visible = element => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.visibility !== "hidden" && style.display !== "none" &&
        rect.width > 0 && rect.height > 0;
    };
    const controls = [...document.querySelectorAll("button, input, select, textarea, [role=button]")].filter(visible);
    const accessibleName = element => {
      const labelledBy = element.getAttribute("aria-labelledby");
      const labelled = labelledBy
        ? labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || "").join(" ")
        : "";
      const label = element.labels ? [...element.labels].map(item => item.textContent || "").join(" ") : "";
      return (element.getAttribute("aria-label") || labelled || label ||
        element.getAttribute("title") || element.textContent || element.getAttribute("placeholder") || "").trim();
    };
    const images = [...document.images].filter(visible);
    return {
      title: document.title,
      landmarks: {
        main: document.querySelectorAll("main, [role=main]").length,
        navigation: document.querySelectorAll("nav, [role=navigation]").length
      },
      visibleControls: controls.length,
      unnamedControls: controls.filter(element => !accessibleName(element)).map(element =>
        element.outerHTML.slice(0, 180)
      ),
      visibleImages: images.length,
      imagesMissingAlt: images.filter(image => !image.hasAttribute("alt")).map(image => image.src),
      sameOriginLinks: [...document.querySelectorAll("a[href]")].filter(anchor => {
        try { return new URL(anchor.href).origin === location.origin; } catch { return false; }
      }).length,
      searchAppScope: {
        input: document.querySelector("#gcGlobalSearchInput")?.dataset.gcAppScope || null,
        results: document.querySelector("#gcGlobalSearchResults")?.dataset.gcAppScope || null
      },
      crossAppMarkers: ["MY FINANCES", "my-finances", "my_finances", "rc-192.png", "rc-512.png"]
        .filter(marker => document.documentElement.innerHTML.toLowerCase().includes(marker.toLowerCase()))
    };
  });

  assert(structure.title.includes("THE GRATEFUL COLLECTIVE"), "Unexpected website title.");
  assert(structure.visibleControls > 0, "No visible interactive controls were found.");
  assert.equal(structure.landmarks.main, 1, "The page should expose exactly one main landmark.");
  assert.equal(structure.landmarks.navigation, 1, "The page should expose exactly one navigation landmark.");
  assert.deepEqual(structure.unnamedControls, [], "Visible interactive controls must have accessible names.");
  assert.deepEqual(structure.imagesMissingAlt, [], "Visible images must declare alternative text.");
  assert.equal(structure.searchAppScope.input, "the-grateful-collective", "The global search input must belong to THE GRATEFUL COLLECTIVE.");
  assert.equal(structure.searchAppScope.results, "the-grateful-collective", "Search results must belong to THE GRATEFUL COLLECTIVE.");
  assert.deepEqual(structure.crossAppMarkers, [], "Finance app branding or assets must never enter the Grateful Collective page.");

  const responsiveChecks = [];
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(80);
    const result = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));
    responsiveChecks.push(result);
    assert(
      result.document <= result.viewport + 2 && result.body <= result.viewport + 2,
      "Horizontal overflow at viewport " + width + "px: " + JSON.stringify(result)
    );
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Tab");
  const keyboard = await page.evaluate(() => ({
    focusedTag: document.activeElement?.tagName || "",
    focusedText: (document.activeElement?.getAttribute("aria-label") ||
      document.activeElement?.textContent || document.activeElement?.getAttribute("title") || "").trim().slice(0, 100),
    focusVisible: Boolean(document.activeElement && document.activeElement !== document.body)
  }));
  assert(keyboard.focusVisible, "Keyboard Tab did not move focus to an interactive element.");

  assert.deepEqual(pageErrors, [], "Uncaught browser exceptions: " + pageErrors.join(" | "));
  assert.deepEqual(localFailures, [], "Failed same-origin resources: " + localFailures.join(" | "));

  console.log(JSON.stringify({
    status: "passed",
    title: structure.title,
    structure,
    responsiveChecks,
    keyboard,
    consoleErrors,
    pageErrors,
    localResourceFailures: localFailures
  }, null, 2));
} finally {
  await browser.close();
}
