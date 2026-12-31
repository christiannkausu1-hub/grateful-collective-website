const WORKFLOWS_BY_CRON = Object.freeze({
  "*/5 * * * *": Object.freeze({
    id: "474056307",
    name: "five-minute website audit",
  }),
  "*/15 * * * *": Object.freeze({
    id: "474358009",
    name: "fifteen-minute guarded repair",
  }),
});

const API_VERSION = "2022-11-28";
const USER_AGENT = "grateful-collective-automation";
const REPOSITORY = "christiannkausu1-hub/grateful-collective-website";

function scheduledTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function bytesToBase64Url(value) {
  let binary = "";
  for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("=", "").split("+").join("-").split("/").join("_");
}

async function createSignedInputs(workflow, controller, scheduledAt, env) {
  if (
    typeof env.AUTOMATION_SIGNING_PRIVATE_KEY !== "string" ||
    env.AUTOMATION_SIGNING_PRIVATE_KEY.trim() === ""
  ) {
    throw new Error("Missing Cloudflare secret AUTOMATION_SIGNING_PRIVATE_KEY.");
  }

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    base64ToBytes(env.AUTOMATION_SIGNING_PRIVATE_KEY),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );

  const values = {
    automation_proof_version: "v1",
    automation_workflow_id: workflow.id,
    automation_cron: controller.cron,
    automation_scheduled_at: scheduledAt,
    automation_issued_at: Date.now().toString(),
    automation_nonce: crypto.randomUUID(),
  };
  const canonical = [
    values.automation_proof_version,
    values.automation_workflow_id,
    values.automation_cron,
    values.automation_scheduled_at,
    values.automation_issued_at,
    values.automation_nonce,
  ].join(String.fromCharCode(10));

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    new TextEncoder().encode(canonical),
  );

  return { ...values, automation_signature: bytesToBase64Url(signature) };
}

export async function dispatchForCron(controller, env, options = {}) {
  const logger = options.logger || console;
  const fetchImpl = options.fetchImpl || fetch;
  const workflow = WORKFLOWS_BY_CRON[controller.cron];

  if (!workflow) {
    throw new Error("Unrecognised Cloudflare cron expression: " + controller.cron);
  }

  if (typeof env.GITHUB_TOKEN !== "string" || env.GITHUB_TOKEN.trim() === "") {
    throw new Error("Missing Cloudflare secret GITHUB_TOKEN.");
  }

  const endpoint =
    "https://api.github.com/repos/" +
    REPOSITORY +
    "/actions/workflows/" +
    workflow.id +
    "/dispatches";

  const scheduledAt = scheduledTimestamp(controller.scheduledTime);
  const inputs = await createSignedInputs(workflow, controller, scheduledAt, env);
  const startedAt = new Date().toISOString();

  logger.info(JSON.stringify({
    event: "github_workflow_dispatch_started",
    workflow: workflow.name,
    workflowId: workflow.id,
    cron: controller.cron,
    scheduledAt,
    startedAt,
  }));

  let response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + env.GITHUB_TOKEN,
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": API_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main", inputs }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    logger.error(JSON.stringify({
      event: "github_workflow_dispatch_network_error",
      workflow: workflow.name,
      workflowId: workflow.id,
      cron: controller.cron,
      scheduledAt,
      message: String(error && error.message ? error.message : error),
    }));
    throw error;
  }

  if (response.status !== 204) {
    const responseBody = await response.text().catch(() => "");
    const message =
      "GitHub rejected dispatch for " +
      workflow.name +
      " (HTTP " +
      response.status +
      "): " +
      responseBody.slice(0, 500);

    logger.error(JSON.stringify({
      event: "github_workflow_dispatch_failed",
      workflow: workflow.name,
      workflowId: workflow.id,
      cron: controller.cron,
      scheduledAt,
      status: response.status,
      message,
    }));

    throw new Error(message);
  }

  const completedAt = new Date().toISOString();
  logger.info(JSON.stringify({
    event: "github_workflow_dispatch_accepted",
    workflow: workflow.name,
    workflowId: workflow.id,
    cron: controller.cron,
    scheduledAt,
    acceptedAt: completedAt,
    githubResponseStatus: response.status,
  }));

  return {
    workflowId: workflow.id,
    workflowName: workflow.name,
    cron: controller.cron,
    scheduledAt,
    accepted: true,
  };
}

export default {
  async scheduled(controller, env) {
    return dispatchForCron(controller, env);
  },
};
