import { app } from "./app";
import { bootstrapDatabase } from "./db/bootstrap";

const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

async function main() {
  await bootstrapDatabase();
  app.listen(PORT, () => {
    console.log(`[authzlab] API listening on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error("[authzlab] failed to start:", err);
  process.exit(1);
});
