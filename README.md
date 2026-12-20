# AutonomoOS — Plataforma Autónoma de Gestión Comercial ($0/mes)

![AutonomoOS Preview](./docs/preview.png)

**AutonomoOS** es una aplicación web **PWA (mobile-first + offline-first para POS)** diseñada para operar comercios de forma autónoma sobre infraestructura **100% Free Tier ($0/mes)**.

## Stack ($0/mes Free Tier)
- **`apps/web`**: React 19 + Vite + TypeScript + Tailwind CSS v4 + PWA (Service Worker + IndexedDB para POS offline-first).
- **`apps/api`**: Cloudflare Workers + Hono (REST, Webhooks WhatsApp/Evolution API v2, Cron diario).
- **`apps/mcp-server`**: Servidor **Model Context Protocol** (`/mcp`, JSON-RPC 2.0) + **Universal Commerce Protocol** (`/.well-known/ucp` y `/ucp/catalog.json`).
- **`packages/db`**: Drizzle ORM + Neon Serverless Postgres (`@neondatabase/serverless`) + `pgvector` + seed realista en español (*Casa Brava — Café & Almacén Urbano*) + modo local mock sincronizado por archivo JSON.
- **`packages/commerce-core`**: Reglas puras de dominio (cálculo en centavos enteros, días de cobertura, reposición por proveedor, combos *dead-stock*, proyección de caja a 30 días, motor de autonomía graduada y generador UCP/JSON-LD).
- **`packages/agents`**: Router híbrido gratuito (**Groq** Llama 3.3 para chat sub-segundo + **Gemini API** para visión de facturas/catálogo, audio y razonamiento + fallback determinístico local) con **5 agentes autónomos**:
  1. `catalog-agent` (Higiene de catálogo & Agent-Readiness UCP)
  2. `sales-agent` (Ventas/soporte WhatsApp con stock real + handoff automático a humano)
  3. `inventory-agent` (Reposición crítica & liquidación de stock muerto)
  4. `cashflow-agent` (OCR de facturas + alerta predictiva de liquidez a 30 días)
  5. `boss-brief-agent` (Resumen ejecutivo matutino de 3 tarjetas)

## Inicio Rápido Local (sin credenciales externas)
```bash
pnpm install
pnpm build
pnpm test
```

Para levantar los 3 servicios en desarrollo local (modo mock 100% funcional):
```bash
# Terminal 1 — API + 5 Agentes (puerto 8787)
pnpm dev:api

# Terminal 2 — Servidor MCP + UCP (puerto 8788)
pnpm dev:mcp

# Terminal 3 — Web PWA (puerto 5173)
pnpm dev:web
```

## Paso a Producción Real ($0/mes)
1. Copia `.env.example` a `.env` y configura `AUTONOMO_MOCK_MODE=false`.
2. Crea una base gratuita en **Neon** (`DATABASE_URL`), ejecuta `packages/db/drizzle/0000_initial.sql` y corre `pnpm seed`.
3. Agrega tus claves gratuitas de **Groq** (`GROQ_API_KEY`) y **Google AI Studio** (`GEMINI_API_KEY`).
4. Despliega `apps/api` y `apps/mcp-server` en **Cloudflare Workers** (`wrangler deploy`) y `apps/web` en **Cloudflare Pages**.
