import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ResponsiveRefreshTests(unittest.TestCase):
    def setUp(self):
        self.bundle = (ROOT / "gc-app-v1.js").read_text(encoding="utf-8")
        self.html = (ROOT / "index.html").read_text(encoding="utf-8")

    def test_only_the_initial_account_load_is_blocking(self):
        self.assertIn("let gcRecordsLoadedOnce=false,gcRecordsRefreshPromise=null", self.bundle)
        self.assertIn("const initial=!gcRecordsLoadedOnce", self.bundle)
        self.assertIn("if(initial){try{await pending}finally{finish()}return}", self.bundle)
        self.assertIn("pending.catch(error=>", self.bundle)
        self.assertIn("async function gcPerformRecordsRefresh(progressivePaint=true)", self.bundle)

    def test_simultaneous_saves_coalesce_into_one_follow_up_refresh(self):
        self.assertIn("if(gcRecordsRefreshPromise){gcRecordsRefreshAgain=true;return}", self.bundle)
        self.assertIn("if(gcRecordsRefreshAgain&&sb&&user)", self.bundle)
        self.assertIn("void loadRecords();", self.bundle)

    def test_background_refresh_skips_repeated_intermediate_full_renders(self):
        self.assertIn("if(progressivePaint&&refresh)refresh();", self.bundle)
        self.assertIn("const pageSize=1000,maxRows=25000;", self.bundle)

    def test_routine_register_refreshes_avoid_expensive_exact_row_counts(self):
        start = self.bundle.index("const getAll=async(table,order,ascending=false)=>{")
        end = self.bundle.index("\n };", start)
        loader = self.bundle[start:end]
        self.assertNotIn("count:'exact'", loader)
        self.assertIn("range(maxRows,maxRows)", loader)
        self.assertIn("count:allRows.length", loader)

    def test_pupil_arrears_sync_does_not_block_navigation_or_general_refresh(self):
        self.assertIn("if(p==='pupils'){renderPupils();renderPupilArrears();schedulePupilArrearsSync();}", self.bundle)
        self.assertNotIn("await gcSyncPupilTermArrears(false);render();", self.bundle)
        self.assertIn("window.requestIdleCallback(run,{timeout:900})", self.bundle)

    def test_late_refreshes_are_ignored_after_sign_out(self):
        self.assertIn("requestGeneration!==gcRecordsLoadGeneration", self.bundle)
        self.assertIn("function leave(){gcRecordsLoadGeneration++;gcRecordsLoadedOnce=false;", self.bundle)

    def test_generic_entry_dialogs_do_not_render_explanatory_descriptions_or_hints(self):
        self.assertNotIn("className='gc-input-modal-description'", self.bundle)
        self.assertNotIn("className='gc-input-modal-hint'", self.bundle)
        self.assertIn("html body #txForm .hint", self.html)
        self.assertIn("html body #gcAutoDailyRepaymentHint", self.html)


if __name__ == "__main__":
    unittest.main()
