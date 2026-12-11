import "server-only";

import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";

export type Unavailable = { kind: "unconfigured" | "schema" | "forbidden"; message: string };
export type Loaded<T> = { data: T; unavailable?: undefined } | { data?: undefined; unavailable: Unavailable };

/** Turns expected setup/permission failures into a renderable state; rethrows anything else. */
export async function load<T>(fn: () => Promise<T>): Promise<Loaded<T>> {
  if (!isSupabaseConfigured() || !isPrismaConfigured()) {
    return { unavailable: { kind: "unconfigured", message: "Connect Supabase and PostgreSQL in the environment settings to use this section." } };
  }
  try {
    return { data: await fn() };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : "";
    if (code === "P2021" || code === "P2022" || /relation .* does not exist|table .* does not exist|column .* does not exist/i.test(message)) {
      return { unavailable: { kind: "schema", message: "The Module 3 database migration (supabase/migrations/202612110001_module_3_operations.sql) has not been applied yet." } };
    }
    if (/permission|Authentication required|access denied/i.test(message)) {
      return { unavailable: { kind: "forbidden", message: "Your role does not include access to this section. Ask an owner or administrator if you need it." } };
    }
    throw error;
  }
}
