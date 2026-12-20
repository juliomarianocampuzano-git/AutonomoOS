import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { AutonomoAgentOrchestrator } from "@autonomo/agents";
import { createCommerceRepository } from "@autonomo/db";
import { createJsonFileStorageAdapter } from "@autonomo/db/node-storage";
import { createApiApp } from "./app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");
const stateFile = path.join(rootDir, ".autonomo-data", "store-state.json");

const port = Number(process.env.API_PORT ?? 8787);
const mockMode = process.env.AUTONOMO_MOCK_MODE !== "false";

const storage = createJsonFileStorageAdapter(stateFile);
const repo = createCommerceRepository(
  {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTONOMO_MOCK_MODE: mockMode ? "true" : "false",
    STORE_ID: process.env.STORE_ID,
  },
  storage
);

const agents = new AutonomoAgentOrchestrator(repo, {
  mockMode,
  groqApiKey: process.env.GROQ_API_KEY,
  groqModel: process.env.GROQ_MODEL,
  geminiApiKey: process.env.GEMINI_API_KEY,
  geminiModel: process.env.GEMINI_MODEL,
});

const app = createApiApp({
  repo,
  agents,
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  webhookVerifyToken: process.env.WEBHOOK_VERIFY_TOKEN,
  evolutionConfig: {
    baseUrl: process.env.EVOLUTION_API_URL,
    apiKey: process.env.EVOLUTION_API_KEY,
    instanceName: process.env.EVOLUTION_INSTANCE_NAME,
  },
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[AutonomoOS API] Servidor REST + 5 Agentes corriendo en http://localhost:${info.port} (db=${repo.mode}, mockAI=${mockMode})`
  );
});
