# AutonomoOS — Arquitectura de Comercio Autónomo ($0/mes)

## 1. Visión y Principios de Diseño
**AutonomoOS** es una plataforma PWA *mobile-first* y *offline-first* diseñada para operar comercios pequeños y medianos de forma autónoma sobre infraestructura 100% gratuita (*Cloudflare Pages/Workers + Neon Serverless Postgres + Groq + Gemini API*).

Principios rectores:
1. **Cero facturas sorpresa ($0/mes):** Edge serverless con límites duros (Cloudflare Workers 100k req/día), Postgres *scale-to-zero* (Neon HTTP driver) y router híbrido de IA sobre *free tiers*.
2. **Offline-first real en el POS:** Las ventas de mostrador se guardan primero en IndexedDB con `idempotency_key` UUID y se sincronizan automáticamente al volver la conexión sin duplicar stock ni cobros.
3. **Autonomía graduada (Human-in-the-Loop):** Los agentes ejecutan tareas seguras automáticamente (responder stock, enriquecer SKUs, registrar auditoría) y elevan a **aprobación en 1 clic** toda acción que comprometa dinero, precios críticos o campañas masivas.
4. **Agent Readiness nativa (MCP + UCP):** El comercio expone su catálogo, disponibilidad real y checkout en `/mcp` (JSON-RPC 2.0) y manifiesto UCP (`/.well-known/ucp`) para que compradores con IA descubran y compren sin fricción.
5. **Modo local/mock de primera clase:** Todo el flujo —incluidos los 5 agentes, el POS offline, el handoff de WhatsApp, la proyección de caja y el servidor MCP— funciona de punta a punta sin requerir credenciales externas.

---

## 2. Mapa del Monorepo

```text
AutonomoOS/
├── docs/
│   └── ARCHITECTURE.md          # Este documento y matriz de autonomía
├── packages/
│   ├── commerce-core/           # Reglas puras de dominio (stock, precios, caja 30d, guardrails, UCP)
│   ├── db/                      # Drizzle ORM (Neon Postgres + pgvector), migraciones SQL, seed y Repo dual
│   └── agents/                  # Router híbrido Groq/Gemini + 5 agentes autónomos + trazabilidad
├── apps/
│   ├── api/                     # Cloudflare Worker (Hono): REST, webhooks WhatsApp/Evolution, Cron diario
│   ├── mcp-server/              # Servidor MCP (/mcp) + manifiesto UCP (/.well-known/ucp)
│   └── web/                     # PWA React + Vite + Tailwind: Dashboard, POS Offline, Inventario, Caja, Inbox IA, Aprobaciones
├── .env.example                 # Variables sin secretos hardcodeados
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. Modelo de Datos Unificado (Inspirado en Medusa + Twenty + Chatwoot + Dolibarr/ERPNext)

| Dominio | Inspiración | Tablas principales (`packages/db/src/schema.ts`) |
| :--- | :--- | :--- |
| **Comercio & Catálogo** | Medusa | `stores`, `products`, `product_variants` (con `embedding vector(768)` y `ucp_attributes`), `orders`, `order_items` |
| **CRM & Clientes** | Twenty CRM | `contacts` (`pipeline_stage`, `lifetime_value_cents`, `tags`, `notes`) |
| **Omnicanal & Handoff** | Chatwoot | `conversations` (`assignee_mode: ai|human`, `status`, `handoff_reason`), `messages` (`media_type`, `transcript`) |
| **Finanzas & Compras** | Dolibarr / ERPNext | `suppliers`, `cashflow_movements` (`posted|scheduled`), `purchase_orders`, `purchase_order_items` |
| **Autonomía & Auditoría** | Agentic Ops | `agent_proposals` (`auto_executed|pending_approval`), `agent_audit_logs` |

---

## 4. Matriz de Autonomía Graduada (Guardrails)

| Acción | Riesgo | Modo por defecto | Condición de escalamiento a 1-clic |
| :--- | :--- | :--- | :--- |
| Responder consulta de stock / horarios / precios | Bajo | **Auto** | Si el cliente pide reclamo, reembolso o habla con tono molesto → handoff humano |
| Enriquecer ficha de producto (SKU / UCP / JSON-LD) | Bajo | **Auto** | Siempre auditable y editable |
| Registrar gasto detectado por foto de factura | Medio | **Auto si confianza ≥ 0.85**, sino 1-clic | Monto alto o confianza baja |
| Descuento o combo para liquidar *dead stock* | Medio | **1-clic** (o Auto si ≤ 10% y margen ≥ 20%) | Supera 10% de descuento o rompe piso de margen |
| Orden de compra a proveedor | Alto | **Siempre 1-clic** | Todo compromiso de compra requiere aprobación del dueño |
| Cambio de precio > 5% | Alto | **Siempre 1-clic** | Protege competitividad y margen |
| Campaña saliente de WhatsApp a clientes | Alto | **Siempre 1-clic** | Evita spam y bloqueos de número |

---

## 5. Router Híbrido de IA ($0/mes)

- **Fast Path (`groq`)**: Chat conversacional omnicanal y clasificación de intención (<500ms con Llama 3.3 70B).
- **Deep / Multimodal Path (`gemini`)**: Lectura de facturas/tickets (visión), catalogación desde fotos/texto desordenado, transcripción de audios de WhatsApp y resumen ejecutivo diario.
- **Resilient Local Fallback (`mock`)**: Cuando no hay API keys configuradas (o un proveedor alcanza su rate-limit gratuito), cae automáticamente en un motor determinístico basado en `commerce-core` para que el comercio **nunca se detenga**.
