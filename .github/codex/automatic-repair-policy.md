# Automatic website repair policy

This policy governs the free scheduled repair workflow.

## Permitted automatic repairs
- Correct local HTML `src`, `href`, `poster` and `srcset` asset paths when every path segment has exactly one unambiguous case-insensitive match.
- Correct local assets referenced by HTML inline `style` attributes, HTML `<style>` blocks, CSS `url()` and quoted CSS `@import` paths under the same unique-match rule.
- Correct manifest `src` entries and paths inside the static service-worker `GC_ASSETS` precache list under the same unique-match rule. The service worker's behavior and control flow must not be changed.
- Append missing trailing CSS closing braces only when the scanner finds no unmatched closing brace, unterminated string or unterminated comment.
- Restore the known HTML-escaping helpers only for the explicitly allow-listed expenses, company-report, keyboard/print and bulk-record script IDs, and only when the expected helper call, missing declaration and exact insertion anchor all match.

## Required safeguards
- Never invent, delete, replace, or download a website asset.
- Never follow or rewrite a symlink, including symlinked parent directories during discovery, local asset-path resolution, or direct repair-helper calls; never read or write outside the repository root or modify a non-regular file.
- Repair writes must use a same-directory atomic replacement, preserve existing permission bits, and leave the original file unchanged when a write fails. CLI report output must also use atomic replacement, reject symlinked targets and parent directories, preserve existing permissions, and refuse to create missing parent directories.
- Never rewrite business logic, search algorithms, authentication, permissions, calculations, user data, payment code or service-worker behavior automatically.
- Never edit SQL, Supabase migrations, database schemas, secrets or credentials.
- Never apply a repair if the target is missing, ambiguous, outside the repository or not a regular file.
- Run the full static release gate, unit tests, unauthenticated browser smoke test and responsive/keyboard coverage after a repair.
- Commit and trigger production deployment only after every required release gate passes.
- If a test fails, do not commit or deploy the change. Preserve the failed run report.
- Keep the independent audit and backup workflows separate.
- Database and privileged application changes remain a separately reviewed process.

The workflow is a deterministic repair engine, not an unrestricted AI agent. It must not claim to repair defects outside this explicit, tested catalogue.
