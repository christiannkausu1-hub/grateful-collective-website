# Grateful Collective automation scheduler

This Worker is the Cloudflare-hosted scheduler for the existing GitHub Actions
audit and guarded-repair workflows. It does not change website files or perform
repairs itself. GitHub Actions remains the execution and verification layer.

## Workflow mapping

- Every 5 minutes: workflow ID 474056307 (website audit).
- Every 15 minutes: workflow ID 474358009 (guarded automatic repair).
- Both dispatches target the main branch.
- The Worker uses controller.cron to identify which scheduled trigger fired.

## Initial deployment — schedules intentionally disabled

The Wrangler configuration initially contains an empty cron list. Keep it
disabled until the Worker is connected to the repository and its GitHub token
secret has been installed. This prevents failed scheduled calls during setup.

In Cloudflare:

1. Open Workers & Pages and choose Create application.
2. Choose GitHub and connect the repository
   christiannkausu1-hub/grateful-collective-website.
3. Set the Worker name to grateful-collective-automation.
4. Set the project root directory to cloudflare/automation-worker.
5. Use main as the production branch.
6. Leave the build command empty and use npx wrangler deploy as the deploy
   command. Save and deploy the Worker.

Cloudflare's Worker Git integration uses the Wrangler configuration in the
selected root directory. The Worker name must match the Wrangler name above.

## Add the GitHub token as a Cloudflare secret

Create a GitHub fine-grained personal access token with:

- Resource owner: christiannkausu1-hub.
- Repository access: only grateful-collective-website.
- Repository permission: Actions — Read and write.
- An expiry date that the owner can renew before it expires.

Do not paste the token into source code, a URL, a GitHub file, or this chat.

In the Cloudflare Worker dashboard, open Settings / Variables and Secrets,
add a variable of type Secret named GITHUB_TOKEN, and paste the token value.
Save the secret. A Worker secret is encrypted and is available to the Worker
as env.GITHUB_TOKEN.

## Add the Cloudflare dispatch-signing secret

Add a second variable of type Secret named
`AUTOMATION_SIGNING_PRIVATE_KEY`. Paste the one-line PKCS#8 base64 private
key supplied by the repository owner. Do not add this private key to GitHub,
the repository, Worker variables, or logs.

The matching public key is held in
`scripts/verify_cloudflare_dispatch.mjs`. Each Worker dispatch includes a
timestamp, unique nonce, target workflow ID, cron expression and ECDSA
signature. The GitHub workflow verifies that signature before running its
audit or repair steps. A missing key or invalid signature blocks a
workflow_dispatch run.

## Activate the schedules after setup

Only after the repository-connected Worker is deployed and GITHUB_TOKEN has
been saved as a Secret should the Wrangler cron list be enabled.

The repository owner should then remove the old schedule stanzas from the two
GitHub Actions workflow files at the same time the Cloudflare triggers are
enabled. Keep each workflow's push, pull_request (where present), and
workflow_dispatch triggers intact. That prevents double-running both timer
systems.

Cloudflare Cron Triggers use UTC. The two interval expressions are
timezone-independent. Trigger changes can take several minutes and up to
15 minutes to propagate.

## Local tests

Run npm test from this directory. Tests use Node's built-in test runner and
mock the GitHub API; they do not need a live token or network access.

## Operations and security

- The GitHub token is sent only in the Authorization header to api.github.com.
- The token is scoped to Actions write on this one repository.
- The Worker logs dispatch acceptance or failure without logging the token.
- A GitHub HTTP 204 means the dispatch was accepted, not that the workflow
  run later succeeded. Check the GitHub Actions run itself for final status.
- Scheduled invocations can be missed during Cloudflare trigger propagation.
  Monitor Worker invocation logs and the resulting GitHub workflow_dispatch
  runs after activation.
- Renew the fine-grained token before it expires. If it expires, update the
  Cloudflare GITHUB_TOKEN secret; never modify the source file.
