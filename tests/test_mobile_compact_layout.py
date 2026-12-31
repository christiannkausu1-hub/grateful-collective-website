import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class MobileCompactLayoutTests(unittest.TestCase):
    def test_mobile_stylesheet_is_loaded_after_legacy_inline_styles(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        marker = '<link href="gc-mobile-compact.css?v=1" rel="stylesheet"/>'
        self.assertIn(marker, html)
        self.assertLess(html.index(marker), html.lower().rindex("</head>"))

    def test_layout_uses_detected_mobile_mode_not_only_css_width(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn('html[data-gc-device="mobile"]', css)
        self.assertIn("#page-dashboard.gc-dashboard-desktop-layout:not(.hidden)", css)

    def test_dashboard_has_compact_two_column_minicards(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn("grid-template-columns:repeat(2,minmax(0,1fr))!important", css)
        self.assertIn(".gc-dashboard-extra > .card:nth-child(3)", css)
        self.assertIn(".gc-dashboard-financial-summary > .card:nth-child(3)", css)

    def test_chart_and_attention_panels_cannot_keep_desktop_minimum_heights(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn(".gc-dashboard-chart-panel", css)
        self.assertIn("min-height:0!important", css)
        self.assertIn(".gc-dashboard-attention-panel .gc-attention-list:empty::before", css)

    def test_mobile_quick_actions_and_filters_wrap_instead_of_squeezing(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn(".gc-quick-toolbar-actions", css)
        self.assertIn(".gc-dash-filter", css)
        self.assertIn("grid-template-columns:repeat(2,minmax(0,1fr))!important", css)


if __name__ == "__main__":
    unittest.main()
