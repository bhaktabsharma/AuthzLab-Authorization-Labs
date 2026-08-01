import { runMigrations } from "./migrate";
import { seed } from "../../seed/seed";

export async function bootstrapDatabase() {
  runMigrations();
  await seed(); // no-op if data already exists
}
