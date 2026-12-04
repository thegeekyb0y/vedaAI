import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Next loads `.env.local`; drizzle-kit does not, so load it explicitly.
config({ path: ".env.local" });
config();

const migrationUrl =
  process.env.MIGRATION_DATABASE_URL?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  "postgres://placeholder:placeholder@localhost:5432/vedaai";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: migrationUrl,
  },
  strict: true,
  verbose: true,
});
