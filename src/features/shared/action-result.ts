import type { z } from "zod";

export type ActionResult = { ok: boolean; id?: string; error?: string; message?: string };

const friendly = (error: unknown) => {
  if (!(error instanceof Error)) return "The action could not be completed.";
  // Prisma/driver errors carry internals; never surface them to the browser.
  if (/prisma|invalid `|P\d{4}|violates|constraint|ECONN|timeout/i.test(error.message)) return "The action could not be completed. Please check the details and try again.";
  return error.message;
};

export async function runAction<S extends z.ZodTypeAny, R extends { id?: string } | void>(schema: S, input: unknown, fn: (value: z.output<S>) => Promise<R>, message?: string): Promise<ActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || "Check the details and try again." };
  try {
    const result = await fn(parsed.data);
    return { ok: true, id: result && typeof result === "object" ? result.id : undefined, message };
  } catch (error) {
    return { ok: false, error: friendly(error) };
  }
}

export const formToObject = (form: FormData) => Object.fromEntries([...form.entries()].filter(([, value]) => typeof value === "string"));
