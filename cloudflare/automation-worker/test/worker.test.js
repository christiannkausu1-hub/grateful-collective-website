import test from "node:test";
import assert from "node:assert/strict";
import { dispatchForCron } from "../src/index.js";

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
    { GITHUB_TOKEN: "test-token" },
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
  assert.deepEqual(JSON.parse(request.init.body), { ref: "main" });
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
    { GITHUB_TOKEN: "test-token" },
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
  assert.equal(result.workflowId, "474358009");
  assert.equal(result.accepted, true);
});

test("unknown cron expressions are rejected without a GitHub request", async () => {
  let called = false;
  await assert.rejects(
    dispatchForCron(
      { cron: "* * * * *", scheduledTime: Date.now() },
      { GITHUB_TOKEN: "test-token" },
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

test("GitHub API failures are surfaced and not silently treated as success", async () => {
  await assert.rejects(
    dispatchForCron(
      { cron: "*/5 * * * *", scheduledTime: Date.now() },
      { GITHUB_TOKEN: "test-token" },
      {
        logger: silentLogger,
        fetchImpl: async () =>
          new Response('{"message":"Bad credentials"}', { status: 401 }),
      },
    ),
    /HTTP 401/,
  );
});
