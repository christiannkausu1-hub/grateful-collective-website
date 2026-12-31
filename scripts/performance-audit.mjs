import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseUrl = process.env.GC_BASE_URL || "http://127.0.0.1:4173/";
const origin = new URL(baseUrl).origin;
const browser = await chromium.launch({ headless: true });
const results = [];

try {
  for (const width of [390, 1365]) {
    const page = await browser.newPage({
      viewport: { width, height: width < 600 ? 844 : 900 },
      deviceScaleFactor: 1
    });
    const pageErrors = [];
    const localFailures = [];
    const sameOriginResponses = [];

    await page.addInitScript(() => {
      window.__gcPerformance = { lcp: 0, cls: 0, longTasks: 0, longTaskMs: 0 };
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            window.__gcPerformance.lcp = entry.startTime;
          }
        }).observe({ type: "largest-contentful-paint", buffered: true });
      } catch {}
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__gcPerformance.cls += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch {}
      try {
        new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            window.__gcPerformance.longTasks += 1;
            window.__gcPerformance.longTaskMs += entry.duration;
          }
        }).observe({ type: "longtask", buffered: true });
      } catch {}
    });

    page.on("pageerror", error => pageErrors.push(error.message));
    page.on("response", async response => {
      let responseOrigin = "";
      try { responseOrigin = new URL(response.url()).origin; } catch {}
      if (responseOrigin !== origin) return;
      const status = response.status();
      const headers = response.headers();
      sameOriginResponses.push({
        url: response.url(),
        status,
        contentLength: Number(headers["content-length"] || 0),
        contentEncoding: headers["content-encoding"] || "",
        cacheControl: headers["cache-control"] || ""
      });
      if (status >= 400) localFailures.push(status + " " + response.url());
    });
    page.on("requestfailed", request => {
      let requestOrigin = "";
      try { requestOrigin = new URL(request.url()).origin; } catch {}
      if (requestOrigin === origin) {
        localFailures.push(request.url() + ": " + (request.failure()?.errorText || "request failed"));
      }
    });

    const startedAt = Date.now();
    const response = await page.goto(baseUrl, { waitUntil: "load", timeout: 60000 });
    assert(response?.ok(), "Website returned an unsuccessful HTTP response at viewport " + width);
    await page.waitForTimeout(1500);

    const browserMetrics = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      const byType = {};
      for (const entry of resources) {
        const type = entry.initiatorType || "other";
        byType[type] ||= { count: 0, transferBytes: 0, durationMs: 0 };
        byType[type].count += 1;
        byType[type].transferBytes += entry.transferSize || 0;
        byType[type].durationMs += entry.duration || 0;
      }
      return {
        title: document.title,
        navigation: nav ? {
          responseStartMs: Math.round(nav.responseStart),
          domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
          loadEventMs: Math.round(nav.loadEventEnd),
          documentTransferBytes: nav.transferSize || 0,
          documentEncodedBytes: nav.encodedBodySize || 0,
          documentDecodedBytes: nav.decodedBodySize || 0
        } : null,
        firstContentfulPaintMs: Math.round(
          performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0
        ),
        resources: {
          count: resources.length,
          totalTransferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
          byInitiator: byType,
          largest: resources
            .map(entry => ({
              url: entry.name,
              transferBytes: entry.transferSize || 0,
              durationMs: Math.round(entry.duration),
              initiatorType: entry.initiatorType
            }))
            .sort((a, b) => b.transferBytes - a.transferBytes)
            .slice(0, 12)
        },
        layout: {
          viewportWidth: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth
        },
        vitals: window.__gcPerformance
      };
    });

    assert.deepEqual(pageErrors, [], "Uncaught JavaScript exceptions: " + pageErrors.join(" | "));
    assert.deepEqual(localFailures, [], "Failed same-origin requests: " + localFailures.join(" | "));

    const warnings = [];
    if (browserMetrics.navigation?.documentDecodedBytes > 2_000_000) warnings.push("HTML document exceeds 2 MB decoded");
    if (browserMetrics.resources.totalTransferBytes > 8_000_000) warnings.push("Resource transfer exceeds 8 MB");
    if (browserMetrics.vitals.lcp > 4000) warnings.push("Largest Contentful Paint exceeds 4 seconds");
    if (browserMetrics.vitals.cls > 0.25) warnings.push("Cumulative Layout Shift exceeds 0.25");
    if (browserMetrics.layout.documentWidth > width + 2) warnings.push("Horizontal overflow detected");

    results.push({
      viewport: width,
      elapsedMs: Date.now() - startedAt,
      metrics: browserMetrics,
      sameOriginResponses: sameOriginResponses.length,
      sameOriginResponsesWithoutCacheHeader: sameOriginResponses
        .filter(item => !item.cacheControl).length,
      pageErrors,
      localFailures,
      warnings
    });
    await page.close();
  }

  console.log(JSON.stringify({
    status: "passed",
    baseUrl,
    viewports: results
  }, null, 2));
} finally {
  await browser.close();
}
