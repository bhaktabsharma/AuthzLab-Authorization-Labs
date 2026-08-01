import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db } from "./client";

export function runMigrations() {
  migrate(db, { migrationsFolder: "./drizzle" });
}

// Allow `npm run db:migrate` to run this standalone too.
if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  runMigrations();
  console.log("[authzlab] migrations applied");
}
