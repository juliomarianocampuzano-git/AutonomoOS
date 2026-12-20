import {
  toUcpProduct,
  toUcpStoreManifest,
  type PaymentMethod,
} from "@autonomo/commerce-core";
import type { CommerceRepository } from "@autonomo/db";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";

const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string(),
  params: z.record(z.unknown()).optional(),
});

const MCP_TOOLS = [
  {
    name: "search_catalog",
    description:
      "Busca productos disponibles en el comercio con precios exactos, stock en tiempo real y atributos estructurados UCP.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Texto libre de búsqueda (nombre, SKU o categoría)" },
        category: { type: "string", description: "Filtro opcional de categoría" },
        inStockOnly: { type: "boolean", description: "Si true, devuelve únicamente productos con stock > 0" },
      },
    },
  },
  {
    name: "check_realtime_stock",
    description: "Consulta disponibilidad exacta en tiempo real por SKU o ID de variante.",
    inputSchema: {
      type: "object",
      required: ["skuOrId"],
      properties: {
        skuOrId: { type: "string", description: "Código SKU (ej. CAF-COL-250) o ID de variante" },
      },
    },
  },
  {
    name: "get_store_policies",
    description: "Devuelve horarios, dirección, políticas de envíos, devoluciones y métodos de pago del comercio.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "create_agent_order",
    description:
      "Crea un pedido idempotente en nombre de un comprador a través del protocolo agéntico (UCP/AP2), descontando stock real.",
    inputSchema: {
      type: "object",
      required: ["idempotencyKey", "items"],
      properties: {
        idempotencyKey: { type: "string", description: "Clave única para evitar cargos duplicados" },
        customerName: { type: "string", description: "Nombre del comprador" },
        paymentMethod: {
          type: "string",
          enum: ["ap2_mandate", "card", "qr", "transfer"],
          default: "ap2_mandate",
        },
        items: {
          type: "array",
          items: {
            type: "object",
            required: ["skuOrId", "qty"],
            properties: {
              skuOrId: { type: "string" },
              qty: { type: "number", minimum: 1 },
            },
          },
        },
      },
    },
  },
] as const;

export function createMcpApp(repo: CommerceRepository, publicBaseUrl = "http://localhost:8788") {
  const app = new Hono();

  app.use("*", cors());

  app.get("/health", async (c) => {
    const store = await repo.getStore();
    return c.json({
      status: "ok",
      service: "autonomo-os-mcp",
      protocol: "MCP 2025-03-26 / UCP 2026-01",
      mode: repo.mode,
      store: store.name,
    });
  });

  // Universal Commerce Protocol Discovery Endpoint
  app.get("/.well-known/ucp", async (c) => {
    const store = await repo.getStore();
    const origin = new URL(c.req.url).origin || publicBaseUrl;
    return c.json(toUcpStoreManifest(store, `${origin}/mcp`));
  });

  // Machine-readable UCP + JSON-LD Product Feed
  app.get("/ucp/catalog.json", async (c) => {
    const query = c.req.query("q");
    const category = c.req.query("category");
    const [store, variants] = await Promise.all([
      repo.getStore(),
      repo.listVariants(query, category),
    ]);
    const offers = variants.map((v) => toUcpProduct(v, store));
    return c.json({
      protocol: "ucp/2026-01",
      merchant: store.name,
      generatedAt: new Date().toISOString(),
      count: offers.length,
      items: offers,
    });
  });

  app.get("/mcp", async (c) => {
    const store = await repo.getStore();
    return c.json({
      name: "autonomo-os-mcp",
      version: "1.0.0",
      protocolVersion: "2025-03-26",
      merchant: store.name,
      transport: "streamable-http-jsonrpc",
      tools: MCP_TOOLS.map((t) => t.name),
      ucpManifest: "/.well-known/ucp",
    });
  });

  app.post("/mcp", async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json(
        { jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } },
        400
      );
    }

    const parsed = JsonRpcRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Solicitud JSON-RPC 2.0 inválida" },
        },
        400
      );
    }

    const { id = null, method, params = {} } = parsed.data;

    try {
      if (method === "initialize") {
        const store = await repo.getStore();
        return c.json({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
            },
            serverInfo: {
              name: "autonomo-os-mcp",
              version: "1.0.0",
              merchant: store.name,
            },
          },
        });
      }

      if (method === "tools/list") {
        return c.json({
          jsonrpc: "2.0",
          id,
          result: { tools: MCP_TOOLS },
        });
      }

      if (method === "resources/list") {
        return c.json({
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: "ucp://store/manifest",
                name: "UCP Store Manifest",
                mimeType: "application/json",
              },
              {
                uri: "ucp://catalog/feed",
                name: "UCP Real-time Product Catalog",
                mimeType: "application/json",
              },
            ],
          },
        });
      }

      if (method === "resources/read") {
        const uri = String(params.uri ?? "");
        const store = await repo.getStore();
        if (uri === "ucp://store/manifest") {
          const manifest = toUcpStoreManifest(store, `${publicBaseUrl}/mcp`);
          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              contents: [{ uri, mimeType: "application/json", text: JSON.stringify(manifest) }],
            },
          });
        }
        if (uri === "ucp://catalog/feed") {
          const variants = await repo.listVariants();
          const feed = variants.map((v) => toUcpProduct(v, store));
          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              contents: [{ uri, mimeType: "application/json", text: JSON.stringify(feed) }],
            },
          });
        }
        return c.json(
          { jsonrpc: "2.0", id, error: { code: -32602, message: `Recurso no encontrado: ${uri}` } },
          404
        );
      }

      if (method === "tools/call") {
        const toolName = String(params.name ?? "");
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        const store = await repo.getStore();

        if (toolName === "search_catalog") {
          const query = typeof args.query === "string" ? args.query : undefined;
          const category = typeof args.category === "string" ? args.category : undefined;
          const inStockOnly = Boolean(args.inStockOnly);
          const variants = await repo.listVariants(query, category);
          const filtered = inStockOnly ? variants.filter((v) => v.stockQty > 0) : variants;
          const offers = filtered.map((v) => toUcpProduct(v, store));
          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify({ count: offers.length, items: offers }) }],
              structuredContent: { count: offers.length, items: offers },
            },
          });
        }

        if (toolName === "check_realtime_stock") {
          const skuOrId = String(args.skuOrId ?? "").trim();
          if (!skuOrId) {
            return c.json({
              jsonrpc: "2.0",
              id,
              error: { code: -32602, message: "Falta parámetro obligatorio: skuOrId" },
            });
          }
          const variant =
            (await repo.getVariantBySku(skuOrId)) ?? (await repo.getVariantById(skuOrId));
          if (!variant) {
            return c.json({
              jsonrpc: "2.0",
              id,
              result: {
                isError: true,
                content: [{ type: "text", text: `Producto no encontrado: ${skuOrId}` }],
              },
            });
          }
          const offer = toUcpProduct(variant, store);
          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(offer) }],
              structuredContent: offer,
            },
          });
        }

        if (toolName === "get_store_policies") {
          const manifest = toUcpStoreManifest(store, `${publicBaseUrl}/mcp`);
          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(manifest) }],
              structuredContent: manifest,
            },
          });
        }

        if (toolName === "create_agent_order") {
          const idempotencyKey = String(args.idempotencyKey ?? "").trim();
          const rawItems = Array.isArray(args.items) ? args.items : [];
          if (!idempotencyKey || rawItems.length === 0) {
            return c.json({
              jsonrpc: "2.0",
              id,
              error: {
                code: -32602,
                message: "create_agent_order requiere idempotencyKey y al menos 1 ítem.",
              },
            });
          }

          const resolvedItems: Array<{ variantId: string; qty: number }> = [];
          for (const raw of rawItems as Array<{ skuOrId?: string; qty?: number }>) {
            const key = String(raw.skuOrId ?? "").trim();
            const qty = Math.max(1, Math.floor(Number(raw.qty ?? 1)));
            const variant = (await repo.getVariantBySku(key)) ?? (await repo.getVariantById(key));
            if (!variant) {
              return c.json({
                jsonrpc: "2.0",
                id,
                result: {
                  isError: true,
                  content: [{ type: "text", text: `SKU no encontrado: ${key}` }],
                },
              });
            }
            resolvedItems.push({ variantId: variant.id, qty });
          }

          const paymentMethod: PaymentMethod =
            args.paymentMethod === "card" ||
            args.paymentMethod === "qr" ||
            args.paymentMethod === "transfer"
              ? args.paymentMethod
              : "ap2_mandate";

          const result = await repo.createOrder({
            idempotencyKey,
            channel: "mcp_agent",
            customerName:
              typeof args.customerName === "string" && args.customerName.trim()
                ? args.customerName.trim()
                : "Agente Comprador UCP",
            paymentMethod,
            items: resolvedItems,
          });

          await repo.addAuditLog({
            agentName: "mcp-gateway",
            action: "create_agent_order",
            provider: "mock",
            model: "ucp-2026-01",
            latencyMs: 18,
            autonomyDecision: "auto_executed",
            summary: `Pedido agéntico ${result.order.orderNumber} (${result.deduplicated ? "deduplicado" : "nuevo"}) por $${(result.order.totalCents / 100).toFixed(2)}.`,
          });

          return c.json({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(result) }],
              structuredContent: result,
            },
          });
        }

        return c.json({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Herramienta MCP desconocida: ${toolName}` },
        });
      }

      return c.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Método JSON-RPC no soportado: ${method}` },
      });
    } catch (err) {
      return c.json(
        {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : "Error interno MCP",
          },
        },
        500
      );
    }
  });

  return app;
}
