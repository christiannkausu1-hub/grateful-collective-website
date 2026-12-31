import unittest

from scripts.check_workflow_security import inspect_workflow_text


class WorkflowSecurityPolicyTests(unittest.TestCase):
    def test_rejects_mutable_action_tag(self):
        source = """permissions:
  contents: read
jobs:
  check:
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
"""
        errors = inspect_workflow_text(source)
        self.assertTrue(any("full 40-character SHA" in error for error in errors))

    def test_requires_checkout_credentials_to_be_disabled(self):
        source = """permissions:
  contents: read
jobs:
  check:
    steps:
      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567
"""
        errors = inspect_workflow_text(source)
        self.assertTrue(any("persist-credentials: false" in error for error in errors))

    def test_rejects_privileged_workflow_run_checkout(self):
        source = """permissions:
  actions: read
  issues: write
on:
  workflow_run:
    types: [completed]
jobs:
  monitor:
    if: github.event.workflow_run.head_repository.full_name == github.repository && github.event.workflow_run.event == 'push' && github.event.workflow_run.event == 'workflow_dispatch'
    steps:
      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567
        with:
          persist-credentials: false
"""
        errors = inspect_workflow_text(source)
        self.assertTrue(any("must not check out source code" in error for error in errors))

    def test_accepts_pinned_and_isolated_workflow_run(self):
        source = """permissions:
  actions: read
  issues: write
on:
  workflow_run:
    types: [completed]
jobs:
  monitor:
    if: >
      github.event.workflow_run.head_repository.full_name == github.repository &&
      (github.event.workflow_run.event == 'push' ||
       github.event.workflow_run.event == 'workflow_dispatch')
    steps:
      - uses: actions/github-script@0123456789abcdef0123456789abcdef01234567
"""
        self.assertEqual(inspect_workflow_text(source), [])


if __name__ == "__main__":
    unittest.main()
