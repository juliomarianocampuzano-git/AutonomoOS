import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { createCommerceRepository } from "@autonomo/db";
import { createJsonFileStorageAdapter } from "@autonomo/db/node-storage";
import { createMcpApp } from "./app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");
const stateFile = path.join(rootDir, ".autonomo-data", "store-state.json");

const port = Number(process.env.MCP_PORT ?? 8788);
const storage = createJsonFileStorageAdapter(stateFile);
const repo = createCommerceRepository(
  {
    DATABASE_URL: process.env.DATABASE_URL,
    AUTONOMO_MOCK_MODE: process.env.AUTONOMO_MOCK_MODE ?? "true",
    STORE_ID: process.env.STORE_ID,
  },
  storage
);

const app = createMcpApp(repo, `http://localhost:${port}`);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[AutonomoOS MCP] Servidor MCP + UCP corriendo en http://localhost:${info.port} (modo=${repo.mode})`
  );
});
