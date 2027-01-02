import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class FormPaletteAndCenteringTests(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.bundle = (ROOT / "gc-app-v1.js").read_text(encoding="utf-8")

    def test_site_palette_is_applied_to_form_fields_and_actions(self):
        self.assertIn('id="gc-form-palette-and-centered-modals-v1"', self.html)
        for token in (
            "--gc-form-navy:#003366",
            "--gc-form-blue:#007acc",
            "--gc-form-soft:#eaf2fc",
            "--gc-form-border:#b5d0f2",
        ):
            self.assertIn(token, self.html)
        self.assertIn("border:1px solid var(--gc-form-border)!important", self.html)
        self.assertIn("outline:2px solid var(--gc-form-blue-light)!important", self.html)

    def test_product_and_rental_editors_open_as_centered_dialogs(self):
        self.assertIn("html body .gc-product-edit-overlay.open{display:flex!important}", self.html)
        self.assertIn("justify-content:center!important", self.html)
        self.assertIn("html body .gc-rental-edit-overlay.open{display:grid!important}", self.html)
        self.assertIn("place-items:center!important", self.html)
        self.assertIn("width:min(680px,calc(100vw - 24px))!important", self.html)

    def test_teacher_return_toggle_uses_centered_dialog_with_close_paths(self):
        self.assertIn('id="gcTeacherReturnContent" role="dialog" aria-modal="true"', self.html)
        self.assertIn('id="gcTeacherReturnClose"', self.html)
        self.assertIn("html body #gcTeacherReturnContent:not([hidden])", self.html)
        self.assertIn("closeButton?.addEventListener('click',closeTeacherReturnForm)", self.bundle)
        self.assertIn("e.key==='Escape'&&!content.hidden", self.bundle)
        self.assertIn("if(e.target===content)closeTeacherReturnForm()", self.bundle)
        self.assertIn("closeTeacherReturnForm();toast(id?'Teacher return details updated'", self.bundle)

    def test_other_existing_form_dialogs_keep_their_centered_layout(self):
        self.assertIn("html body .gc-input-modal-overlay", self.html)
        self.assertIn("html body #modal>.panel,html body #rentPayModal>.panel", self.html)
        self.assertIn("html body .gc-payroll-modal-overlay", self.html)
        self.assertIn("max-height:calc(100dvh - 24px)!important", self.html)

    def test_mobile_dialogs_use_single_column_forms(self):
        self.assertIn("@media(max-width:650px)", self.html)
        self.assertIn("html body .gc-input-modal-fields,html body .gc-product-edit-grid,html body .gc-rental-edit-grid{grid-template-columns:minmax(0,1fr)!important}", self.html)


    def test_explanatory_copy_is_removed_from_fill_in_forms(self):
        for phrase in (
            "Choose the actual account or channel that received the income",
            "Automatic daily supplier repayments will be recorded against this selected account",
            "Leave the rate at 0 for no daily increase",
            "For daily repayment terms, the agreed amount is automatically recorded",
            "Tick an item when it has been received",
            "CSV must include full_name and class_name columns",
        ):
            self.assertNotIn(phrase, self.html)
        self.assertNotIn("desc.className='gc-input-modal-description'", self.bundle)
        self.assertNotIn("if(field.hint)", self.bundle)
        self.assertNotIn("hintNode=document.createElement", self.bundle)
        self.assertNotIn("Object.prototype.hasOwnProperty.call(change,'hint')", self.bundle)
        self.assertIn('id="gcAutoDailyRepaymentHint"', self.html)

    def test_calculated_previews_and_validation_are_preserved(self):
        self.assertIn('id="gcSalePreview"', self.html)
        self.assertIn('id="repaymentPreview"', self.html)
        self.assertIn('id="receivablePreview"', self.html)
        self.assertIn("Please check the information entered.", self.bundle)
        self.assertIn("The payment amount cannot exceed the total invoice amount.", self.bundle)


if __name__ == "__main__":
    unittest.main()
