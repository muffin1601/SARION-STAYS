import { defineConfig } from "prisma/config";
import { config as loadEnv } from "dotenv";

// Match Next.js precedence for local tooling without ever exposing values.
loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

// Prisma CLI operations use the direct/session URL. The non-secret localhost
// fallback allows schema validation and client generation without a live DB.
function validPostgresUrl(value: string | undefined) {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "postgresql:" || parsed.protocol === "postgres:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

const toolingUrl = validPostgresUrl(process.env.DIRECT_URL)
  ? process.env.DIRECT_URL!
  : validPostgresUrl(process.env.DATABASE_URL)
    ? process.env.DATABASE_URL!
    : "postgresql://prisma:prisma@127.0.0.1:5432/sarion_stays";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: toolingUrl },
});
