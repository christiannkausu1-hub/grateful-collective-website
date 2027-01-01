import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const baseUrl = process.env.GC_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ reducedMotion: "reduce" });
const origin = new URL(baseUrl).origin;
const pageErrors = [];
const consoleErrors = [];
const localFailures = [];
const httpErrors = [];
const visualWarnings = [];
let activeViewport = { width: 0, height: 0 };
let loginInteractionEvidence = { status: "not-run" };

function safeUrl(raw) {
  try {
    const url = new URL(raw);
    return url.origin + url.pathname;
  } catch {
    return "(unparseable URL)";
  }
}

async function writeBrowserEvidence(status, error = null) {
  const directory = process.env.GC_DIAGNOSTIC_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  const report = {
    status,
    page: safeUrl(page.url()),
    title: await page.title().catch(() => ""),
    viewport: activeViewport,
    pageErrors,
    consoleErrors,
    failedRequests: localFailures,
    httpErrors,
    visualWarnings,
    loginInteraction: loginInteractionEvidence,
    failure: error ? { name: error.name || "Error", message: String(error.message || error) } : null,
    authenticatedTesting: false
  };
  await writeFile(join(directory, "browser-diagnostics.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  if (status === "failed" && !page.isClosed()) {
    await page.screenshot({
      path: join(directory, "browser-failure.png"),
      fullPage: true,
      animations: "disabled"
    }).catch(() => {});
  }
}

page.on("pageerror", error => pageErrors.push({ message: error.message, stack: error.stack || "" }));
page.on("console", message => {
  if (message.type() === "error") {
    consoleErrors.push({ message: message.text(), location: message.location() });
  }
});
page.on("requestfailed", request => {
  const item = {
    url: safeUrl(request.url()),
    method: request.method(),
    resourceType: request.resourceType(),
    failure: request.failure()?.errorText || "request failed",
    sameOrigin: new URL(request.url()).origin === origin
  };
  if (item.sameOrigin) localFailures.push(item);
});
page.on("response", response => {
  if (response.status() >= 400) {
    const item = {
      status: response.status(),
      url: safeUrl(response.url()),
      resourceType: response.request().resourceType(),
      sameOrigin: new URL(response.url()).origin === origin
    };
    httpErrors.push(item);
    if (item.sameOrigin) localFailures.push(item);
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
      formControlsMissingExplicitLabels: controls.filter(element => {
        if (!["INPUT", "SELECT", "TEXTAREA"].includes(element.tagName)) return false;
        if (element.tagName === "INPUT" && ["hidden", "submit", "button", "reset", "image"].includes(String(element.type || "").toLowerCase())) return false;
        return !(element.labels && element.labels.length) &&
          !element.getAttribute("aria-label") &&
          !element.getAttribute("aria-labelledby") &&
          !element.getAttribute("title");
      }).map(element => ({
        tag: element.tagName.toLowerCase(),
        id: element.id || "",
        placeholder: element.getAttribute("placeholder") || ""
      })),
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
  assert.deepEqual(structure.formControlsMissingExplicitLabels, [], "Visible form controls must have an associated label or explicit accessible name.");
  assert.deepEqual(structure.imagesMissingAlt, [], "Visible images must declare alternative text.");
  assert.equal(structure.searchAppScope.input, "the-grateful-collective", "The global search input must belong to THE GRATEFUL COLLECTIVE.");
  assert.equal(structure.searchAppScope.results, "the-grateful-collective", "Search results must belong to THE GRATEFUL COLLECTIVE.");
  assert.deepEqual(structure.crossAppMarkers, [], "Finance app branding or assets must never enter the Grateful Collective page.");

  // A fresh Playwright context is unauthenticated. Exercise only the local login
  // visibility control; never submit credentials or start an authenticated journey.
  const loginForm = page.locator("#authForm");
  assert(await loginForm.isVisible(), "A new unauthenticated browser context must show the login form.");
  const emailLabel = page.locator('label[for="email"]');
  const passwordLabel = page.locator('label[for="password"]');
  const revealLabel = page.locator('label:has(#showLoginPassword)');
  const password = page.locator("#password");
  const reveal = page.locator("#showLoginPassword");
  assert.equal(await emailLabel.count(), 1, "Email input needs exactly one explicit label.");
  assert.equal(await passwordLabel.count(), 1, "Password input needs exactly one explicit label.");
  assert.equal(await revealLabel.count(), 1, "Show-password checkbox needs one associated label.");
  assert.equal(await password.getAttribute("type"), "password", "Password must start hidden.");
  assert.equal(await reveal.isChecked(), false, "Password visibility checkbox must start unchecked.");

  await revealLabel.click();
  assert.equal(await reveal.isChecked(), true, "Clicking the full Show Password label must check its checkbox.");
  assert.equal(await password.getAttribute("type"), "text", "Clicking Show Password must reveal the password field.");
  await revealLabel.click();
  assert.equal(await reveal.isChecked(), false, "Clicking the label again must uncheck its checkbox.");
  assert.equal(await password.getAttribute("type"), "password", "Clicking Show Password again must hide the password.");

  await reveal.focus();
  await page.keyboard.press("Space");
  assert.equal(await reveal.isChecked(), true, "Space must activate the Show Password checkbox.");
  assert.equal(await password.getAttribute("type"), "text", "Keyboard activation must reveal the password.");
  await page.keyboard.press("Space");
  assert.equal(await reveal.isChecked(), false, "A second Space must deactivate the Show Password checkbox.");
  assert.equal(await password.getAttribute("type"), "password", "A second Space must hide the password again.");
  loginInteractionEvidence = {
    status: "passed",
    emailLabel: "associated",
    passwordLabel: "associated",
    pointerLabelToggle: "passed",
    keyboardSpaceToggle: "passed",
    passwordHiddenAfterTest: await password.getAttribute("type") === "password",
    credentialsSubmitted: false,
    authenticatedFlowEntered: false
  };

  const responsiveChecks = [];
  for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440]) {
    activeViewport = { width, height: 900 };
    await page.setViewportSize(activeViewport);
    await page.waitForTimeout(80);
    const result = await page.evaluate(() => {
      const visible = element => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.visibility !== "hidden" && style.display !== "none" &&
          rect.width > 0 && rect.height > 0;
      };
      const controls = [...document.querySelectorAll("button, input:not([type=hidden]), select, textarea, [role=button]")].filter(visible);
      const touchTargets = controls.map(element => {
        const nativeToggle = ["checkbox", "radio"].includes(String(element.type || "").toLowerCase());
        const associatedLabel = nativeToggle && element.labels
          ? [...element.labels].find(visible)
          : null;
        const hitArea = associatedLabel || element;
        const rect = hitArea.getBoundingClientRect();
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id || "",
          label: (element.getAttribute("aria-label") ||
            associatedLabel?.textContent || element.textContent ||
            element.getAttribute("placeholder") || "").trim().slice(0, 70),
          measuredAs: associatedLabel ? "associated-label" : "control",
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
      }).filter(item => item.width < 32 || item.height < 32).slice(0, 20);
      const smallText = [...document.querySelectorAll("h1,h2,h3,p,label,button,a,small,span")]
        .filter(element => visible(element) && (element.textContent || "").trim().length >= 4)
        .map(element => {
          const rect = element.getBoundingClientRect();
          return {
            tag: element.tagName.toLowerCase(),
            text: (element.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 60),
            fontSize: Math.round(parseFloat(getComputedStyle(element).fontSize) * 10) / 10,
            width: Math.round(rect.width)
          };
        }).filter(item => item.fontSize < 10).slice(0, 20);
      const cardsOutside = [...document.querySelectorAll(
        ".gc-liab-kpi,.gc-liab-component,.mini-card,.stat-card,.summary-card,.dashboard-card,[class*=mini-card],[class*=stat-card]"
      )].filter(visible).map(element => {
        const rect = element.getBoundingClientRect();
        return {
          className: String(element.className || "").toString().slice(0, 100),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width)
        };
      }).filter(item => item.left < -1 || item.right > window.innerWidth + 1).slice(0, 20);
      return {
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        visibleControls: controls.length,
        touchTargetsBelow32px: touchTargets,
        textBelow10px: smallText,
        cardsOutsideViewport: cardsOutside
      };
    });
    responsiveChecks.push(result);
    if (result.touchTargetsBelow32px.length) {
      visualWarnings.push({ category: "small-touch-targets", viewport: width, count: result.touchTargetsBelow32px.length, samples: result.touchTargetsBelow32px });
    }
    if (result.textBelow10px.length) {
      visualWarnings.push({ category: "very-small-text", viewport: width, count: result.textBelow10px.length, samples: result.textBelow10px });
    }
    if (result.cardsOutsideViewport.length) {
      visualWarnings.push({ category: "cards-outside-viewport", viewport: width, count: result.cardsOutsideViewport.length, samples: result.cardsOutsideViewport });
    }
    assert(
      result.document <= result.viewport + 2 && result.body <= result.viewport + 2,
      "Horizontal overflow at viewport " + width + "px: " + JSON.stringify(result)
    );
  }

  activeViewport = { width: 390, height: 844 };
  await page.setViewportSize(activeViewport);
  await page.keyboard.press("Tab");
  const keyboard = await page.evaluate(() => ({
    focusedTag: document.activeElement?.tagName || "",
    focusedText: (document.activeElement?.getAttribute("aria-label") ||
      document.activeElement?.textContent || document.activeElement?.getAttribute("title") || "").trim().slice(0, 100),
    focusVisible: Boolean(document.activeElement && document.activeElement !== document.body)
  }));
  assert(keyboard.focusVisible, "Keyboard Tab did not move focus to an interactive element.");

  assert.deepEqual(pageErrors, [], "Uncaught browser exceptions: " + pageErrors.map(item => item.message).join(" | "));
  assert.deepEqual(localFailures, [], "Failed same-origin resources: " + JSON.stringify(localFailures));

  const report = {
    status: "passed",
    title: structure.title,
    structure,
    responsiveChecks,
    visualWarnings,
    loginInteraction: loginInteractionEvidence,
    keyboard,
    consoleErrors,
    pageErrors,
    localResourceFailures: localFailures,
    httpErrors
  };
  console.log(JSON.stringify(report, null, 2));
  await writeBrowserEvidence("passed");
} catch (error) {
  await writeBrowserEvidence("failed", error);
  throw error;
} finally {
  await browser.close();
}
