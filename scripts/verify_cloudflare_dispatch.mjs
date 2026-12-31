import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";

const PUBLIC_KEY_DER_BASE64 =
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEQ5srawgMoRUEGYhmpvlInVlp7QqSBmlcvuZSAVSxwsnoIKf1hMDIwqxi3l1CNJP0Tu1AiWadFUhhn0lxOy+umw==";

function fail(message) {
  console.error("CLOUDFLARE DISPATCH PROOF FAILED: " + message);
  process.exit(1);
}

const [expectedWorkflowId, expectedCron] = process.argv.slice(2);
if (!expectedWorkflowId || !expectedCron) {
  fail("Expected workflow ID and cron expression arguments.");
}

if (process.env.GITHUB_EVENT_NAME !== "workflow_dispatch") {
  console.log("Cloudflare signature check not required for this event.");
  process.exit(0);
}

let event;
try {
  event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
} catch (error) {
  fail("Could not read GitHub event payload: " + error.message);
}

const inputs = event.inputs ?? {};
const fields = [
  "automation_proof_version",
  "automation_workflow_id",
  "automation_cron",
  "automation_scheduled_at",
  "automation_issued_at",
  "automation_nonce",
  "automation_signature",
];

for (const field of fields) {
  if (typeof inputs[field] !== "string" || inputs[field].length === 0) {
    fail("Missing signed input: " + field);
  }
}

if (inputs.automation_proof_version !== "v1") {
  fail("Unsupported proof version.");
}
if (inputs.automation_workflow_id !== expectedWorkflowId) {
  fail("Signed workflow ID does not match this workflow.");
}
if (inputs.automation_cron !== expectedCron) {
  fail("Signed cron expression does not match this workflow.");
}
if (!Number.isSafeInteger(Number(inputs.automation_issued_at))) {
  fail("Signed issue time is invalid.");
}

const issuedAt = Number(inputs.automation_issued_at);
if (Math.abs(Date.now() - issuedAt) > 60 * 60 * 1000) {
  fail("Signed dispatch is older than the 60-minute acceptance window.");
}
if (!Number.isFinite(Date.parse(inputs.automation_scheduled_at))) {
  fail("Signed scheduled time is invalid.");
}
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(inputs.automation_nonce)) {
  fail("Signed nonce is not a UUID.");
}

const canonical = [
  inputs.automation_proof_version,
  inputs.automation_workflow_id,
  inputs.automation_cron,
  inputs.automation_scheduled_at,
  inputs.automation_issued_at,
  inputs.automation_nonce,
].join("\n");

let signature;
try {
  signature = Buffer.from(inputs.automation_signature, "base64url");
} catch {
  fail("Signature encoding is invalid.");
}
if (signature.length !== 64) {
  fail("Signature length is invalid.");
}

const publicKey = createPublicKey({
  key: Buffer.from(PUBLIC_KEY_DER_BASE64, "base64"),
  format: "der",
  type: "spki",
});

const valid = verify(
  "sha256",
  Buffer.from(canonical, "utf8"),
  { key: publicKey, dsaEncoding: "ieee-p1363" },
  signature,
);
if (!valid) {
  fail("Signature is not from the configured Cloudflare Worker key.");
}

console.log(
  "PASS: valid Cloudflare Worker signature for workflow " +
    expectedWorkflowId +
    " (" +
    expectedCron +
    "), scheduled at " +
    inputs.automation_scheduled_at +
    ".",
);
