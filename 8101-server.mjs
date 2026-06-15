/**
 * 8101-server.mjs - Mock container credentials endpoint.
 *
 * Simulates the EKS Pod Identity agent at 169.254.170.23.
 * Returns real AWS credentials (from the test machine's default provider chain)
 * but overrides the Expiration to 5 minutes and 10 seconds from now.
 *
 * This short TTL causes the SDK's "treat as expired" threshold (5 min before expiry)
 * to trigger after only ~10 seconds, allowing observation of refresh behavior
 * without waiting an hour.
 */
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import fs from "node:fs";
import http from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const tokenFilePath = join(__dirname, "8101-mock-token-file.txt");

// Rotate the mock token file every 8 seconds to simulate external token rotation.
function writeToken() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const token = `abcd_${now.getFullYear()}_${pad(now.getMonth() + 1)}_${pad(now.getDate())}_${pad(now.getHours())}_${pad(now.getMinutes())}_${pad(now.getSeconds())}`;
  fs.writeFileSync(tokenFilePath, token);
  console.log("External (server): rotated token file to -> ", token);
}

writeToken();
const tokenRotationInterval = setInterval(writeToken, 8_000);

export const serverReady = async () => {
  const realCreds = await fromNodeProviderChain()();

  const server = http.createServer(async (req, res) => {
    // Log each request to observe when the SDK fetches credentials.
    // The Authorization header contains the SA token from the token file.
    console.log("Server: credential request received", "authorization =", req.headers.authorization);

    // Respond in the standard container credentials format.
    // Real credentials with a custom short expiry.
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        AccessKeyId: realCreds.accessKeyId,
        SecretAccessKey: realCreds.secretAccessKey,
        Token: realCreds.sessionToken ?? "",
        Expiration: new Date(Date.now() + 310_000).toISOString(), // 5 minutes and 10 seconds
      })
    );
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  return {
    url: `http://127.0.0.1:${port}/v1/credentials`,
    port,
    close: () => {
      clearInterval(tokenRotationInterval);
      return new Promise((resolve) => server.close(resolve));
    },
  };
};
