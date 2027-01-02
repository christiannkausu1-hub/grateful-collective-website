import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PwaCacheIsolationTests(unittest.TestCase):
    def setUp(self):
        self.worker = (ROOT / "service-worker.js").read_text(encoding="utf-8")
        self.headers = (ROOT / "_headers").read_text(encoding="utf-8")
        self.package_workflow = (ROOT / ".github/workflows/website-pages-package.yml").read_text(encoding="utf-8")
        self.audit_workflow = (ROOT / ".github/workflows/website-audit-loop.yml").read_text(encoding="utf-8")

    def test_service_worker_uses_a_new_grateful_collective_cache_namespace(self):
        self.assertIn("grateful-collective-v158-origin-isolated", self.worker)

    def test_versioned_stylesheets_are_precached_and_cache_first(self):
        self.assertIn("'./gc-mobile-compact.css?v=2'", self.worker)
        self.assertIn("'./gc-mobile-native.css?v=6'", self.worker)
        self.assertIn("'./gc-app-v1.js?v=1'", self.worker)
        self.assertIn("'/gc-app-v1.js'", self.worker)
        self.assertIn("GC_CACHE_FIRST_PATHS.has(url.pathname)", self.worker)
        self.assertIn("const cached = await cache.match(request)", self.worker)

    def test_activation_removes_every_other_origin_cache(self):
        self.assertIn("keys.filter(key => key !== GC_CACHE)", self.worker)
        self.assertNotIn("key.startsWith('grateful-collective-')", self.worker)

    def test_navigation_fetch_bypasses_http_cache(self):
        self.assertIn("request.mode === 'navigate' ? { cache: 'no-store' } : undefined", self.worker)

    def test_navigation_responses_are_not_saved_as_offline_pages(self):
        self.assertIn("request.mode !== 'navigate'", self.worker)
        self.assertNotIn("const cached = await caches.match(request)", self.worker)
        self.assertIn("const cached = await cache.match(request)", self.worker)

    def test_headers_disable_stale_html_and_service_worker_caching(self):
        for path in ("/", "/index.html", "/service-worker.js"):
            with self.subTest(path=path):
                section = self.headers.split(path + chr(10), 1)[1].split(chr(10) + chr(10), 1)[0]
                self.assertIn("Cache-Control: no-store, no-cache, must-revalidate", section)

    def test_versioned_mobile_stylesheets_use_long_lived_immutable_http_cache(self):
        for path in ("/gc-mobile-compact.css", "/gc-mobile-native.css", "/gc-app-v1.js"):
            with self.subTest(path=path):
                section = self.headers.split(path + chr(10), 1)[1].split(chr(10) + chr(10), 1)[0]
                self.assertIn("Cache-Control: public, max-age=31536000, immutable", section)

    def test_recovery_zip_includes_the_external_bundle_and_runtime_stylesheets(self):
        self.assertIn('"gc-app-v1.js"', self.audit_workflow)
        self.assertIn("index.html gc-app-v1.js service-worker.js", self.audit_workflow)
        self.assertIn("gc-mobile-compact.css gc-mobile-native.css _headers", self.audit_workflow)

    def test_clean_pages_package_includes_the_cache_headers_file(self):
        self.assertIn('      - "_headers"', self.package_workflow)
        self.assertIn("service-worker.js search-bar-repair.js _headers deploy/", self.package_workflow)
        self.assertIn("gc-app-v1.js", self.package_workflow)
        self.assertIn("test -s deploy/_headers", self.package_workflow)


if __name__ == "__main__":
    unittest.main()
