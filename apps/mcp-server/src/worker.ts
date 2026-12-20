import { createCommerceRepository, type CommerceRepository } from "@autonomo/db";
import { createMcpApp } from "./app.js";

export interface McpWorkerEnv {
  DATABASE_URL?: string;
  AUTONOMO_MOCK_MODE?: string;
  STORE_ID?: string;
}

let cachedMockRepo: CommerceRepository | undefined;

function resolveRepo(env: McpWorkerEnv): CommerceRepository {
  const isMock = env.AUTONOMO_MOCK_MODE !== "false" || !env.DATABASE_URL;
  if (isMock) {
    if (!cachedMockRepo) cachedMockRepo = createCommerceRepository(env);
    return cachedMockRepo;
  }
  return createCommerceRepository(env);
}

export default {
  fetch(request: Request, env: McpWorkerEnv, ctx: unknown) {
    const repo = resolveRepo(env);
    const origin = new URL(request.url).origin;
    const app = createMcpApp(repo, origin);
    return app.fetch(request, env, ctx as never);
  },
};
