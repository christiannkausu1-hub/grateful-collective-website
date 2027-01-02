import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PaymentNavigationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.source = cls.html + "\n" + (ROOT / "gc-app-v1.js").read_text(encoding="utf-8")

    def test_payment_editors_and_database_support(self):
        for kind in ("rent", "receivable", "shop", "liability", "test"):
            self.assertIn("gcPaymentEditButton('" + kind + "'", self.source)
        self.assertIn("gcEditRecordedPayment(\u0027supplier\u0027", self.source)
        self.assertIn("gc_update_recorded_payment_v1", self.source)
        migrations = ROOT / "supabase" / "migrations"
        sql = (migrations / "20270102070833_guard_recorded_payment_links.sql").read_text(encoding="utf-8")
        self.assertIn("auth.uid()", sql)
        self.assertIn("for update", sql.lower())
        self.assertIn("scheduled_daily", sql)

    def test_school_operations_expands_to_three_sections(self):
        toggle = re.search(r'<button[^>]+id="gcSchoolNavToggle"[^>]*>', self.html)
        self.assertIsNotNone(toggle)
        self.assertIn('aria-expanded="false"', toggle.group())
        items = re.search(r'<div class="nav-sub" id="gcSchoolNavItems" hidden>(.*?)</div>', self.html, re.S)
        self.assertIsNotNone(items)
        self.assertEqual(re.findall(r'data-page="([^"]+)"', items.group(1)),
                         ["pupils", "tests", "school-expenses"])

    def test_only_napsa_csv_download_remains(self):
        downloads = re.findall(r'\b(?:a|anchor|link)\.download\s*=([\s\S]{0,300}?)\b(?:a|anchor|link)\.click\(\)', self.source)
        csv_downloads = [entry for entry in downloads if ".csv" in entry.lower()]
        self.assertEqual(len(csv_downloads), 1)
        self.assertIn("workers-napsa-returns.csv", csv_downloads[0])
        worker_head = self.html.index('class="gc-worker-register-head"')
        napsa = self.html.index('id="gcNapsaExport"')
        self.assertLess(worker_head, napsa)
        self.assertLess(napsa, self.html.index('id="workerRows"'))


if __name__ == "__main__":
    unittest.main()
