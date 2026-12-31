# Grateful Collective automation scheduler

This Worker is the only timer for the website audit and guarded-repair
workflows. It dispatches signed workflow runs to GitHub Actions; it does not
edit website files or perform repairs itself.

## Active schedule

The Wrangler configuration in this directory currently enables these UTC
Cron Triggers:

- Every 5 minutes: workflow ID 474056307 (website audit).
- Every 15 minutes: workflow ID 474358009 (guarded automatic repair).

Both dispatches target the `main` branch. The Worker identifies the active
trigger using `controller.cron`.

The GitHub Actions workflow files intentionally have no `schedule` trigger.
Do not restore GitHub's native scheduled triggers while the Cloudflare Cron
Triggers are active: doing so would create duplicate runs and unsigned
schedule runs that cannot prove Cloudflare initiated them. Push,
pull-request (where configured), and signed `workflow_dispatch` triggers
remain available.

## Cloudflare deployment

The Cloudflare Worker is named `grateful-collective-automation`.

Its Git-connected Worker Build should use:

1. Repository: `christiannkausu1-hub/grateful-collective-website`.
2. Production branch: `main`.
3. Project root directory: `cloudflare/automation-worker`.
4. Build command: leave empty.
5. Deploy command: `npx wrangler deploy`.

Cloudflare reads `wrangler.toml` from that project root. The deployed
Worker name must match the name in that file.

## Required encrypted secrets

The Worker needs two Cloudflare Secrets:

- `GITHUB_TOKEN`: a GitHub fine-grained token scoped to this repository with
  Actions read/write permission.
- `AUTOMATION_SIGNING_PRIVATE_KEY`: the one-line PKCS#8 base64 P-256 private
  key supplied separately to the repository owner.

Do not put either secret in source code, GitHub files, URLs, or logs. Do not
paste either secret into chat. The private signing key belongs only in the
Cloudflare Worker Secret store.

The corresponding public key is held in
`scripts/verify_cloudflare_dispatch.mjs`. Each dispatch signs the proof
version, target workflow ID, Cloudflare cron expression, scheduled time,
issue time, and a unique nonce. The GitHub workflow verifies the signature
before running its audit or repair steps. A missing or invalid proof blocks
a `workflow_dispatch` run.

## Verification

A GitHub HTTP 204 means that a dispatch was accepted, not that the workflow
later succeeded. Verify the resulting GitHub Actions run and confirm its
`Verify signed Cloudflare dispatch` step passed.

Cloudflare Worker Build history and Worker invocation logs are the source of
truth for whether the latest Worker version deployed and whether Cron
Triggers invoked it. The repository's automated tests validate the Worker
code and Wrangler configuration but cannot inspect Cloudflare's live account.

## Local tests

Run `npm test` from this directory. Tests use Node's built-in test runner
and mock the GitHub API; they do not need a live token or network access.

## Operations and security

- The GitHub token is sent only in the Authorization header to api.github.com.
- A successful dispatch is recorded without logging either secret.
- Renew the fine-grained GitHub token before it expires and update the
  Cloudflare `GITHUB_TOKEN` Secret when it is renewed.
- Keep the private signing key only in Cloudflare's encrypted Secret store.
