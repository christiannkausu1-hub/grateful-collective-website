import unittest

from scripts.verify_website import (
    CSS_IMPORT_RE,
    PageParser,
    find_unresolved_dom_references,
    find_missing_navigation_targets,
    login_form_label_issues,
    liability_module_markup_issues,
    login_password_toggle_markup_issues,
    local_file_reference,
    manifest_asset_references,
    service_worker_asset_references,
)


class PageParserDetectionTests(unittest.TestCase):
    def parse(self, html):
        parser = PageParser()
        parser.feed(html)
        parser.close()
        return parser

    def test_collects_same_page_and_accessibility_id_references(self):
        parser = self.parse(
            '<label for="name">Name</label>'
            '<input id="name" aria-controls="suggestions" '
            'aria-describedby="help">'
            '<div id="suggestions"></div><p id="help"></p>'
            '<a href="#suggestions">Open suggestions</a>'
        )

        self.assertIn("name", parser.ids)
        self.assertIn("suggestions", parser.ids)
        self.assertIn("help", parser.ids)
        self.assertEqual(parser.label_references, ["name"])
        self.assertEqual(parser.fragment_references, ["suggestions"])
        self.assertEqual(
            parser.aria_references,
            [("aria-describedby", "help"), ("aria-controls", "suggestions")],
        )

    def test_collects_srcset_attributes(self):
        parser = self.parse(
            '<img srcset="small.png 1x, large.png 2x" alt="Brand">'
            '<source srcset="data:image/png;base64,QUJD 1x">'
        )

        self.assertEqual(
            parser.srcsets,
            ["small.png 1x, large.png 2x", "data:image/png;base64,QUJD 1x"],
        )

    def test_collects_inline_handlers_and_style_attributes(self):
        parser = self.parse(
            '<button onclick="return saveRecord(event)" '
            'style="background:url(\'badge.png\')">Save</button>'
        )

        self.assertEqual(parser.inline_handlers, ["return saveRecord(event)"])
        self.assertEqual(parser.inline_style_attributes, ["background:url('badge.png')"])

    def test_ignores_external_and_cross_page_fragments(self):
        parser = self.parse(
            '<a href="https://example.com/#external">External</a>'
            '<a href="details.html#section">Other page</a>'
            '<a href="#here">Here</a><div id="here"></div>'
        )

        self.assertEqual(parser.fragment_references, ["here"])

    def test_detects_quoted_css_import_paths(self):
        css = '@import "theme.css"; @import url("layout.css");'
        self.assertEqual(
            [match.group(1) for match in CSS_IMPORT_RE.finditer(css)],
            ["theme.css"],
        )

    def test_collects_manifest_icon_and_nested_shortcut_assets(self):
        manifest = {
            "icons": [{"src": "./gc-192.png"}, {"src": "./gc-512.png"}],
            "shortcuts": [
                {"name": "Accounts", "icons": [{"src": "./accounts.png"}]}
            ],
        }

        self.assertEqual(
            manifest_asset_references(manifest),
            ["./gc-192.png", "./gc-512.png", "./accounts.png"],
        )

    def test_extracts_static_service_worker_precache_assets(self):
        source = (
            "const GC_ASSETS = ['./index.html', './manifest.webmanifest', "
            "'./gc-192.png'];"
        )

        self.assertEqual(
            service_worker_asset_references(source),
            ["./index.html", "./manifest.webmanifest", "./gc-192.png"],
        )

    def test_manifest_and_service_worker_paths_use_local_file_validation(self):
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = root / "manifest.webmanifest"
            manifest.write_text("{}", encoding="utf-8")
            (root / "gc-192.png").write_bytes(b"ok")

            self.assertIsNone(local_file_reference("./gc-192.png", manifest, root))
            self.assertEqual(
                local_file_reference("./missing-icon.png", manifest, root),
                "Missing local asset reference: ./missing-icon.png",
            )

    def test_reports_fixed_dom_references_without_literal_definitions(self):
        findings = find_unresolved_dom_references([
            '<div id="present"></div>'
            '<script>'
            'const a = $("present");'
            'const b = $("missing");'
            'document.getElementById("alsoMissing");'
            '</script>'
        ])

        self.assertEqual(findings, [("alsoMissing", 1), ("missing", 1)])


if __name__ == "__main__":
    unittest.main()



class LiabilityEmbeddedMarkupTests(unittest.TestCase):
    def test_accepts_closed_form_fields_and_dedicated_navigation_icon(self):
        html = """<script id="gc-liabilities-module-v1">
        const form = '<textarea id="gcLiabilityTerms"></textarea>'
          + '<textarea id="gcLiabilityNotes"></textarea>'
          + '<textarea id="gcLiabilityPaymentNotes"></textarea>';
        nav.innerHTML='<span class="gc-side-icon">⚖</span><span class="gc-side-label">Liabilities</span>';
        </script>"""
        self.assertEqual(liability_module_markup_issues(html), [])

    def test_detects_self_closing_repayment_terms_and_missing_icon(self):
        html = """<script id="gc-liabilities-module-v1">
        const form = '<textarea id="gcLiabilityTerms"/>'
          + '<textarea id="gcLiabilityNotes"></textarea>'
          + '<textarea id="gcLiabilityPaymentNotes"></textarea>';
        nav.textContent='Liabilities';
        </script>"""
        issues = liability_module_markup_issues(html)
        self.assertIn("Invalid self-closing textarea in liabilities module: gcLiabilityTerms", issues)
        self.assertIn("Liabilities navigation is missing its dedicated section icon or label.", issues)
        self.assertIn("Liabilities navigation uses textContent and would erase its section icon.", issues)

    def test_accepts_the_liabilities_module_in_the_extracted_app_bundle(self):
        bundle = """/* GC bundle script 47: gc-liabilities-module-v1 */
        const form = '<textarea id="gcLiabilityTerms"></textarea>'
          + '<textarea id="gcLiabilityNotes"></textarea>'
          + '<textarea id="gcLiabilityPaymentNotes"></textarea>';
        nav.innerHTML='<span class="gc-side-icon">⚖</span><span class="gc-side-label">Liabilities</span>';
        /* GC bundle script 48: next-module */
        """
        self.assertEqual(liability_module_markup_issues("", bundle), [])

    def test_detects_duplicate_liabilities_module_markers_in_app_bundle(self):
        module = "/* GC bundle script 47: gc-liabilities-module-v1 */"
        self.assertEqual(
            liability_module_markup_issues("", module + "const a=1;" + module + "const b=2;"),
            ["Liabilities module script is missing or duplicated."],
        )

    def test_detects_missing_required_form_control_and_module(self):
        self.assertIn(
            "Liabilities module script is missing or duplicated.",
            liability_module_markup_issues('<script id="other"></script>'),
        )
        issues = liability_module_markup_issues(
            '<script id="gc-liabilities-module-v1"><textarea id="gcLiabilityTerms"></textarea></script>'
        )
        self.assertIn("Required liability form field is missing: gcLiabilityNotes", issues)
        self.assertIn("Required liability form field is missing: gcLiabilityPaymentNotes", issues)





class LoginPasswordToggleMarkupTests(unittest.TestCase):
    def test_accepts_32px_password_toggle_label(self):
        html = (
            '<form><label style="display:flex;min-height:32px">'
            '<input id="showLoginPassword" type="checkbox"/> SHOW PASSWORD'
            '</label></form>'
        )
        self.assertEqual(login_password_toggle_markup_issues(html), [])

    def test_detects_password_toggle_label_below_32px(self):
        html = (
            '<form><label style="display:flex;min-height:19px">'
            '<input id="showLoginPassword" type="checkbox"/> SHOW PASSWORD'
            '</label></form>'
        )
        self.assertEqual(
            login_password_toggle_markup_issues(html),
            ["Login SHOW PASSWORD label tap area is below 32px."],
        )

    def test_detects_missing_or_duplicated_password_toggle_label(self):
        self.assertEqual(
            login_password_toggle_markup_issues('<form></form>'),
            ["Login SHOW PASSWORD checkbox must appear in exactly one label."],
        )
        duplicated = (
            '<label style="min-height:32px"><input id="showLoginPassword" type="checkbox"/></label>'
            '<label style="min-height:32px"><input id="showLoginPassword" type="checkbox"/></label>'
        )
        self.assertEqual(
            login_password_toggle_markup_issues(duplicated),
            ["Login SHOW PASSWORD checkbox must appear in exactly one label."],
        )




class NavigationTargetIntegrityTests(unittest.TestCase):
    def test_accepts_static_navigation_page_sections(self):
        html = (
            '<button data-page="dashboard"></button>'
            '<button data-page="pupils"></button>'
            '<section id="page-dashboard"></section>'
            '<section id="page-pupils"></section>'
        )
        self.assertEqual(find_missing_navigation_targets(html), [])

    def test_accepts_literal_dynamically_created_page_sections(self):
        html = (
            '<button data-page="liabilities"></button>'
            '<script>const section=document.createElement("section");'
            'section.id="page-liabilities";</script>'
        )
        self.assertEqual(find_missing_navigation_targets(html), [])

    def test_reports_navigation_target_without_a_matching_page(self):
        html = (
            '<button data-page="dashboard"></button>'
            '<button data-page="unknown-page"></button>'
            '<section id="page-dashboard"></section>'
        )
        self.assertEqual(find_missing_navigation_targets(html), ["unknown-page"])

    def test_page_parser_collects_page_targets(self):
        parser = PageParser()
        parser.feed('<button data-page="dashboard"></button><button data-page="liabilities"></button>')
        parser.close()
        self.assertEqual(parser.page_targets, ["dashboard", "liabilities"])




class LoginCredentialLabelVerificationTests(unittest.TestCase):
    def parse(self, html):
        parser = PageParser()
        parser.feed(html)
        parser.close()
        return parser

    def test_accepts_explicit_email_and_password_label_associations(self):
        parser = self.parse(
            '<form id="authForm">'
            '<label for="email">Email address</label><input id="email" type="email"/>'
            '<label for="password">Password</label><input id="password" type="password"/>'
            '</form>'
        )
        self.assertEqual(login_form_label_issues(parser), [])

    def test_detects_missing_login_label_associations_even_with_placeholders(self):
        parser = self.parse(
            '<form id="authForm">'
            '<label>Email address</label><input id="email" type="email" placeholder="you@example.com"/>'
            '<label>Password</label><input id="password" type="password" placeholder="Password"/>'
            '</form>'
        )
        self.assertEqual(
            login_form_label_issues(parser),
            [
                "Login form field is missing an associated label: email",
                "Login form field is missing an associated label: password",
            ],
        )

