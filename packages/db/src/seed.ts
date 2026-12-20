import { createCommerceRepository } from "./repository.js";

async function main() {
  const repo = createCommerceRepository({
    DATABASE_URL: process.env.DATABASE_URL,
    AUTONOMO_MOCK_MODE: process.env.AUTONOMO_MOCK_MODE,
    STORE_ID: process.env.STORE_ID,
  });

  await repo.resetDemoData();
  const [store, variants, proposals, conversations] = await Promise.all([
    repo.getStore(),
    repo.listVariants(),
    repo.listProposals("pending"),
    repo.listConversations(),
  ]);

  console.log(
    JSON.stringify(
      {
        status: "seeded",
        mode: repo.mode,
        store: store.name,
        variantsCount: variants.length,
        pendingProposalsCount: proposals.length,
        conversationsCount: conversations.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("Error ejecutando seed:", err);
  process.exit(1);
});
