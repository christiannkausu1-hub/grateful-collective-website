import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class MobileCompactLayoutTests(unittest.TestCase):
    def test_mobile_stylesheet_is_loaded_after_legacy_inline_styles(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        marker = '<link href="gc-mobile-compact.css?v=2" rel="stylesheet"/>'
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

    def test_v2_uses_readable_phone_sizing_and_overrides_desktop_grid(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn("@media (max-width:760px), (pointer:coarse) and (max-device-width:1000px)", css)
        self.assertIn("font-size:22px!important", css)
        self.assertIn("font-size:12px!important", css)
        self.assertIn("#gcQuickToolbar:has(#exportPupils:not([hidden])) .gc-quick-toolbar-actions", css)
        self.assertIn("html[data-gc-device] body #app #page-dashboard.gc-dashboard-desktop-layout:not(.hidden)", css)
        self.assertIn("height:105px!important", css)
        self.assertIn("> :not(.gc-dashboard-extra):not(.gc-dashboard-financial-summary)", css)

    def test_mobile_quick_actions_and_filters_wrap_instead_of_squeezing(self):
        css = (ROOT / "gc-mobile-compact.css").read_text(encoding="utf-8")
        self.assertIn(".gc-quick-toolbar-actions", css)
        self.assertIn(".gc-dash-filter", css)
        self.assertIn("grid-template-columns:repeat(2,minmax(0,1fr))!important", css)


    def test_native_mobile_stylesheet_is_loaded_after_all_inline_styles(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        marker = '<link href="gc-mobile-native.css?v=6" rel="stylesheet"/>'
        self.assertIn(marker, html)
        self.assertGreater(html.index(marker), html.rfind("<style"))
        self.assertGreater(html.index(marker), html.rfind("</script>"))
        self.assertLess(html.index(marker), html.lower().rindex("</body>"))

    def test_mobile_layout_does_not_force_every_page_into_flex(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        self.assertIn("#app .page:not(.hidden) {", css)
        self.assertIn("display:block!important", css)
        self.assertNotIn("#app .page:not(.hidden) {\n    display:flex!important", css)

    def test_mobile_dashboard_charts_stack_without_horizontal_clipping(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        self.assertIn("#app #page-dashboard .gc-term-column-chart", css)
        self.assertIn("grid-template-columns:minmax(0,1fr)!important", css)
        self.assertIn("overflow:visible!important", css)
        self.assertNotIn("grid-auto-columns:90%!important", css)

    def test_real_mobile_bottom_navigation_is_styled(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        self.assertIn("#app #gcBottomNav", css)
        self.assertIn("#app #gcBottomNav[hidden]", css)


    def test_quick_actions_toolbar_is_removed_only_on_mobile(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        marker = '<link href="gc-mobile-native.css?v=6" rel="stylesheet"/>'
        self.assertIn(marker, html)
        self.assertIn("@media (max-width:760px), (pointer:coarse) and (max-device-width:1000px)", css)
        self.assertIn("#app #gcQuickToolbar {\n    display:none!important;", css)
        self.assertIn('html[data-gc-device="mobile"] #app #gcQuickToolbar {\n  display:none!important;', css)
        self.assertIn("#gcQuickToolbar", html)


    def test_detected_phone_mode_uses_readable_mobile_layout_across_pages(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('gc-mobile-native.css?v=6', html)
        self.assertIn('html[data-gc-device="mobile"] body #app .page:not(.hidden)', css)
        self.assertIn('html[data-gc-device="mobile"] body #app#app .page.page:not(.hidden) .cards.cards:has(> .card:nth-child(5))', css)
        self.assertIn('> .card:last-child:nth-child(odd)', css)
        self.assertIn('grid-template-columns:repeat(2,minmax(0,1fr))!important', css)
        self.assertIn('font-size:20px!important', css)
        self.assertIn('font-size:13px!important', css)
        self.assertIn('min-height:44px!important', css)
        self.assertIn('grid-template-columns:minmax(0,1fr)!important', css)
        self.assertIn('html[data-gc-device="mobile"] body #app #gcQuickToolbar', css)


    def test_pupils_mobile_spacing_is_compact_and_scoped(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        self.assertIn("#app #page-pupils > .panel", css)
        self.assertIn("margin:0 0 8px!important", css)
        self.assertIn("#app #page-pupils #classPupilCounts", css)
        self.assertIn("grid-template-columns:repeat(4,minmax(0,1fr))!important", css)
        self.assertIn("#app #page-pupils .pupil-register-heading .bar", css)
        self.assertIn("#app #page-pupils .gc-pupil-arrears-filters", css)
        self.assertIn("html[data-gc-device=\"mobile\"] body #app #page-pupils", css)


    def test_all_mobile_mini_card_grids_use_even_two_column_alignment(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('gc-mobile-native.css?v=6', html)
        self.assertIn('.gc-payables-primary-cards', css)
        self.assertIn('.gc-payables-secondary-cards', css)
        self.assertIn('.gc-exp-grid', css)
        self.assertIn('.gc-receivable-summary', css)
        self.assertIn('.gc-term-history-kpis', css)
        self.assertIn('.napsa-grid', css)
        self.assertIn('.totals-grid', css)
        self.assertIn('grid-template-columns:repeat(2,minmax(0,1fr))!important', css)
        self.assertIn('grid-auto-rows:1fr!important', css)
        self.assertIn('justify-self:center!important', css)
        self.assertIn('html[data-gc-device="mobile"] body #app .page:not(.hidden)', css)

    def test_pupils_class_count_cards_are_even_two_column_items(self):
        css = (ROOT / "gc-mobile-native.css").read_text(encoding="utf-8")
        self.assertIn('#app #page-pupils #classPupilCounts', css)
        self.assertIn('grid-template-columns:repeat(2,minmax(0,1fr))!important', css)

if __name__ == "__main__":
    unittest.main()
