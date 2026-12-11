import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });
const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });

try {
  await client.connect();
  await client.query("begin read only");
  const authenticated = await client.query(`
    select table_name, string_agg(privilege_type, ',' order by privilege_type) as privileges
    from information_schema.role_table_grants
    where table_schema='public' and grantee='authenticated'
    group by table_name order by table_name
  `);
  const anon = await client.query(`
    select table_name, string_agg(privilege_type, ',' order by privilege_type) as privileges
    from information_schema.role_table_grants
    where table_schema='public' and grantee='anon'
    group by table_name order by table_name
  `);
  const inventory = await client.query(`
    select count(*)::int as tables, count(*) filter (where relrowsecurity)::int as rls_tables
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
  `);
  await client.query("rollback");
  console.log(JSON.stringify({ mode:"read-only", authenticated:authenticated.rows, anon:anon.rows, inventory:inventory.rows[0] }, null, 2));
} catch (error) {
  try { await client.query("rollback"); } catch {}
  console.error(`Grant verification failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally { await client.end().catch(() => undefined); }
