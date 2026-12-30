# Automatic website repair policy

This policy governs the free scheduled repair workflow.

## Permitted automatic repairs
- Correct local HTML src, href or poster asset paths when the only defect is letter casing and every path segment has exactly one unambiguous match.
- Correct local CSS url() asset paths under the same unique-match rule.
- Restore the local HTML-escaping helper in gc-expenses-upgrade only when that script calls escv, has no local declaration, and the exact safe insertion point exists.

## Required safeguards
- Never invent, delete, replace, or download a website asset.
- Never rewrite business logic, search algorithms, authentication, permissions, calculations, user data, payment code, or service-worker behavior automatically.
- Never edit SQL, Supabase migrations, database schemas, secrets, or credentials.
- Never apply a repair if the target is missing, ambiguous, outside the repository, or not a regular file.
- Run the full static release gate, unit tests, and unauthenticated browser smoke test after a repair.
- Commit and trigger production deployment only after every release gate passes.
- If a test fails, do not commit or deploy the change. Preserve the failed run report.
- Keep the existing five-minute audit and backup workflow independent.
- Database and privileged application changes remain a separate reviewed process.

The workflow is not an AI agent and must not claim to repair defects outside this explicit, tested repair catalogue.
