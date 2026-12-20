import { AutonomoAgentOrchestrator } from "@autonomo/agents";
import { createCommerceRepository, type CommerceRepository } from "@autonomo/db";
import { createApiApp } from "./app.js";

export interface ApiWorkerEnv {
  DATABASE_URL?: string;
  AUTONOMO_MOCK_MODE?: string;
  STORE_ID?: string;
  CORS_ORIGIN?: string;
  WEBHOOK_VERIFY_TOKEN?: string;
  EVOLUTION_API_URL?: string;
  EVOLUTION_API_KEY?: string;
  EVOLUTION_INSTANCE_NAME?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

let cachedMockRepo: CommerceRepository | undefined;

function resolveRepo(env: ApiWorkerEnv): CommerceRepository {
  const isMock = env.AUTONOMO_MOCK_MODE !== "false" || !env.DATABASE_URL;
  if (isMock) {
    if (!cachedMockRepo) cachedMockRepo = createCommerceRepository(env);
    return cachedMockRepo;
  }
  return createCommerceRepository(env);
}

function buildAgents(repo: CommerceRepository, env: ApiWorkerEnv) {
  return new AutonomoAgentOrchestrator(repo, {
    mockMode: env.AUTONOMO_MOCK_MODE !== "false",
    groqApiKey: env.GROQ_API_KEY,
    groqModel: env.GROQ_MODEL,
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL,
  });
}

export default {
  fetch(request: Request, env: ApiWorkerEnv, ctx: unknown) {
    const repo = resolveRepo(env);
    const agents = buildAgents(repo, env);
    const app = createApiApp({
      repo,
      agents,
      corsOrigin: env.CORS_ORIGIN ?? "*",
      webhookVerifyToken: env.WEBHOOK_VERIFY_TOKEN,
      evolutionConfig: {
        baseUrl: env.EVOLUTION_API_URL,
        apiKey: env.EVOLUTION_API_KEY,
        instanceName: env.EVOLUTION_INSTANCE_NAME,
      },
    });
    return app.fetch(request, env, ctx as never);
  },

  async scheduled(_controller: unknown, env: ApiWorkerEnv) {
    const repo = resolveRepo(env);
    const agents = buildAgents(repo, env);
    await agents.runInventoryAudit();
    await agents.generateBossBrief();
  },
};
