/**
 * 8101-app.mjs — Simulates an application using S3 with
 * container credentials from an EKS Pod Identity endpoint.
 *
 * This creates an S3 client that resolves credentials via the default Node.js provider chain,
 * then polls S3 every 5s to observe credential refresh behavior.
 *
 * The mock server returns credentials with a 5m10s TTL, so after ~10 seconds
 * the SDK's "treat as expired" threshold (5 min before expiry) is crossed
 * and a refresh should be triggered.
 */
import { S3 } from "@aws-sdk/client-s3";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { serverReady } from "./8101-server.mjs";

// Start the mock container credentials endpoint.
const { url, close } = await serverReady();

// Set the environment variable that tells the SDK where to fetch container credentials.
// In production, EKS Pod Identity sets this to http://169.254.170.23/v1/credentials.
process.env.AWS_CONTAINER_CREDENTIALS_FULL_URI = url;

// Set the token file path. In production, a token is set here by an external process which also
// rotates it before expiry. The SDK re-reads this file on every credential fetch.
const __dirname = dirname(fileURLToPath(import.meta.url));
process.env.AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE = join(__dirname, "8101-mock-token-file.txt");

// Create S3 client without a specific credential provider, which then uses the default chain.
const s3 = new S3({
  // we set profile to one that is not there. This is to cause all credential
  // providers within the default chain to fail until reaching the container credentials
  // via `fromHttp`.
  profile: "non-existent",
  region: "us-west-2",
});

/**
 * Polls S3 and logs credential state.
 * - httpStatusCode: confirms the API call succeeded
 * - credentialHash: short hash to detect when credentials change after refresh
 * - TTL: seconds remaining before credential expiration (negative = expired)
 */
async function test() {
  const list = await s3.listBuckets({
    MaxBuckets: 1,
  });
  const credentials = await s3.config.credentials();
  const TTL = (credentials.expiration.getTime() - Date.now()) / 1000 - 300;

  const credentialHash = Buffer.from(
    [credentials.accessKeyId, credentials.secretAccessKey, credentials.sessionToken].join(",")
  )
    .toString("base64url")
    .slice(0, 8);

  console.log(new Date(), "S3 Response Status", list.$metadata.httpStatusCode, "credential TTL", TTL.toFixed(2) + "s");
}

// Initial call + poll every 3 seconds to observe refresh behavior.
test();
setInterval(test, 3_000);

process.on("exit", close);
