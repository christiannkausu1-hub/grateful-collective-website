import test from "node:test";
import assert from "node:assert/strict";
import { dispatchForCron } from "../src/index.js";

const signingKeyPair = await crypto.subtle.generateKey(
  { name: "ECDSA", namedCurve: "P-256" },
  true,
  ["sign", "verify"],
);
const privateKeyDer = await crypto.subtle.exportKey("pkcs8", signingKeyPair.privateKey);

function testEnv() {
  return {
    GITHUB_TOKEN: "test-token",
    AUTOMATION_SIGNING_PRIVATE_KEY: Buffer.from(privateKeyDer).toString("base64"),
  };
}

async function assertValidSignature(inputs, expectedWorkflowId, expectedCron) {
  assert.equal(inputs.automation_proof_version, "v1");
  assert.equal(inputs.automation_workflow_id, expectedWorkflowId);
  assert.equal(inputs.automation_cron, expectedCron);
  const canonical = [
    inputs.automation_proof_version,
    inputs.automation_workflow_id,
    inputs.automation_cron,
    inputs.automation_scheduled_at,
    inputs.automation_issued_at,
    inputs.automation_nonce,
  ].join(String.fromCharCode(10));
  const publicKeyDer = await crypto.subtle.exportKey("spki", signingKeyPair.publicKey);
  const publicKey = await crypto.subtle.importKey(
    "spki",
    publicKeyDer,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    publicKey,
    Buffer.from(inputs.automation_signature, "base64url"),
    new TextEncoder().encode(canonical),
  );
  assert.equal(valid, true, "dispatch inputs must have a valid ECDSA signature");
}

const silentLogger = {
  info() {},
  error() {},
};

test("five-minute cron dispatches the website audit on main with a User-Agent", async () => {
  let request;
  const result = await dispatchForCron(
    {
      cron: "*/5 * * * *",
      scheduledTime: Date.UTC(2026, 11, 30, 20, 0, 0),
    },
    testEnv(),
    {
      logger: silentLogger,
      fetchImpl: async (url, init) => {
        request = { url, init };
        return new Response(null, { status: 204 });
      },
    },
  );

  assert.match(request.url, /actions\/workflows\/474056307\/dispatches$/);
  assert.equal(request.init.method, "POST");
  assert.equal(request.init.headers.Authorization, "Bearer test-token");
  assert.equal(request.init.headers["User-Agent"], "grateful-collective-automation");
  const payload = JSON.parse(request.init.body);
  assert.equal(payload.ref, "main");
  await assertValidSignature(payload.inputs, "474056307", "*/5 * * * *");
  assert.equal(result.workflowId, "474056307");
  assert.equal(result.accepted, true);
});

test("fifteen-minute cron dispatches the guarded repair on main", async () => {
  let request;
  const result = await dispatchForCron(
    {
      cron: "*/15 * * * *",
      scheduledTime: Date.UTC(2026, 11, 30, 20, 15, 0),
    },
    testEnv(),
    {
      logger: silentLogger,
      fetchImpl: async (url, init) => {
        request = { url, init };
        return new Response(null, { status: 204 });
      },
    },
  );

  assert.match(request.url, /actions\/workflows\/474358009\/dispatches$/);
  assert.equal(request.init.headers["User-Agent"], "grateful-collective-automation");
  await assertValidSignature(JSON.parse(request.init.body).inputs, "474358009", "*/15 * * * *");
  assert.equal(result.workflowId, "474358009");
  assert.equal(result.accepted, true);
});

test("unknown cron expressions are rejected without a GitHub request", async () => {
  let called = false;
  await assert.rejects(
    dispatchForCron(
      { cron: "* * * * *", scheduledTime: Date.now() },
      testEnv(),
      {
        logger: silentLogger,
        fetchImpl: async () => {
          called = true;
          return new Response(null, { status: 204 });
        },
      },
    ),
    /Unrecognised Cloudflare cron expression/,
  );
  assert.equal(called, false);
});

test("missing GitHub secret is rejected before a request", async () => {
  let called = false;
  await assert.rejects(
    dispatchForCron(
      { cron: "*/5 * * * *", scheduledTime: Date.now() },
      {},
      {
        logger: silentLogger,
        fetchImpl: async () => {
          called = true;
          return new Response(null, { status: 204 });
        },
      },
    ),
    /Missing Cloudflare secret GITHUB_TOKEN/,
  );
  assert.equal(called, false);
});

test("missing signing secret is rejected before a request", async () => {
  let called = false;
  await assert.rejects(
    dispatchForCron(
      { cron: "*/5 * * * *", scheduledTime: Date.now() },
      { GITHUB_TOKEN: "test-token" },
      {
        logger: silentLogger,
        fetchImpl: async () => {
          called = true;
          return new Response(null, { status: 204 });
        },
      },
    ),
    /Missing Cloudflare secret AUTOMATION_SIGNING_PRIVATE_KEY/,
  );
  assert.equal(called, false);
});

test("GitHub API failures are surfaced and not silently treated as success", async () => {
  await assert.rejects(
    dispatchForCron(
      { cron: "*/5 * * * *", scheduledTime: Date.now() },
      testEnv(),
      {
        logger: silentLogger,
        fetchImpl: async () =>
          new Response('{"message":"Bad credentials"}', { status: 401 }),
      },
    ),
    /HTTP 401/,
  );
});
