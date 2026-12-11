"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Completes implicit-flow email links (#access_token=…) by storing the session in cookies. */
export function SessionFromLink() {
  const [status, setStatus] = useState<"idle" | "error">("idle");
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    if (hash.get("error_description")) { queueMicrotask(() => setStatus("error")); return; }
    if (!accessToken || !refreshToken) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    createClient().auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(({ error }) => { if (error) setStatus("error"); });
  }, []);
  return status === "error" ? <p className="field-error" role="alert">This link is invalid or has expired. Request a new password-reset email or ask for a new invitation.</p> : null;
}
