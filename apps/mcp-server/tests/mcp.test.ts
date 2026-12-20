import { describe, expect, it } from "vitest";
import { MockCommerceRepository } from "@autonomo/db";
import { createMcpApp } from "../src/app.js";

describe("MCP Server & UCP Agent Readiness", () => {
  it("serves /.well-known/ucp and responds to MCP initialize & tools/list", async () => {
    const repo = new MockCommerceRepository();
    const app = createMcpApp(repo);

    const ucpRes = await app.request("/.well-known/ucp");
    expect(ucpRes.status).toBe(200);
    const ucp = (await ucpRes.json()) as { protocol: string; capabilities: string[] };
    expect(ucp.protocol).toBe("ucp/2026-01");
    expect(ucp.capabilities).toContain("cart.create_order");

    const initRes = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    expect(initRes.status).toBe(200);

    const listRes = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(listJson.result.tools.map((t) => t.name)).toEqual([
      "search_catalog",
      "check_realtime_stock",
      "get_store_policies",
      "create_agent_order",
    ]);
  });

  it("checks real-time stock and creates an idempotent MCP order decrementing stock", async () => {
    const repo = new MockCommerceRepository();
    const app = createMcpApp(repo);

    const stockRes = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "check_realtime_stock", arguments: { skuOrId: "CAF-BRA-250" } },
      }),
    });
    const stockJson = (await stockRes.json()) as {
      result: { structuredContent: { stockQty: number } };
    };
    const initialStock = stockJson.result.structuredContent.stockQty;

    const orderRes = await app.request("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "create_agent_order",
          arguments: {
            idempotencyKey: "mcp-test-order-001",
            customerName: "Agente Gemini Demo",
            paymentMethod: "ap2_mandate",
            items: [{ skuOrId: "CAF-BRA-250", qty: 2 }],
          },
        },
      }),
    });
    const orderJson = (await orderRes.json()) as {
      result: { structuredContent: { order: { channel: string }; deduplicated: boolean } };
    };
    expect(orderJson.result.structuredContent.order.channel).toBe("mcp_agent");
    expect(orderJson.result.structuredContent.deduplicated).toBe(false);

    const updated = await repo.getVariantBySku("CAF-BRA-250");
    expect(updated!.stockQty).toBe(initialStock - 2);
  });
});
