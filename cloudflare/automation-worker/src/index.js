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
      body: JSON.stringify({ ref: "main" }),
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
