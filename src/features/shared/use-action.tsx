"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { ActionResult } from "./action-result";

/** Runs a server action, shows its message, and refreshes server data on success. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), message.error ? 8000 : 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  const run = (action: () => Promise<ActionResult>, onSuccess?: (result: ActionResult) => void) =>
    start(async () => {
      const result = await action();
      setMessage({ text: result.ok ? result.message || "Saved." : result.error || "Something went wrong.", error: !result.ok });
      if (result.ok) {
        onSuccess?.(result);
        router.refresh();
      }
    });
  return { pending, message, run, setMessage };
}

export function Toast({ message }: { message: { text: string; error: boolean } | null }) {
  if (!message) return null;
  return <p className="calendar-message" role={message.error ? "alert" : "status"} style={message.error ? { background: "#7a2e26" } : undefined}>{message.text}</p>;
}
