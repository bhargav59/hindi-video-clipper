export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  r2Endpoint: process.env.R2_ENDPOINT ?? "",
  r2Bucket: process.env.R2_BUCKET ?? "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
  aiWorkerUrl: process.env.CLOUDFLARE_AI_WORKER_URL ?? "",
  aiWorkerToken: process.env.CLOUDFLARE_AI_SERVICE_TOKEN ?? "",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
};

export function assertRuntimeEnvironment(): void {
  const required = [
    ["DATABASE_URL", ENV.databaseUrl],
    ["JWT_SECRET", ENV.cookieSecret],
    ["VITE_APP_ID", ENV.appId],
    ["OAUTH_SERVER_URL", ENV.oAuthServerUrl],
    ["R2_ENDPOINT", ENV.r2Endpoint],
    ["R2_BUCKET", ENV.r2Bucket],
    ["R2_ACCESS_KEY_ID", ENV.r2AccessKeyId],
    ["R2_SECRET_ACCESS_KEY", ENV.r2SecretAccessKey],
    ["CLOUDFLARE_AI_WORKER_URL", ENV.aiWorkerUrl],
    ["CLOUDFLARE_AI_SERVICE_TOKEN", ENV.aiWorkerToken],
  ] as const;
  const missing = required.filter(([, value]) => !value.trim()).map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(`Missing required runtime environment variables: ${missing.join(", ")}`);
  }
  if (ENV.cookieSecret.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long");
  }
}
