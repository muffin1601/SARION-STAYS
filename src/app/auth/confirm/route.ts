import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const otpTypes = new Set<EmailOtpType>(["invite", "recovery", "signup", "magiclink", "email", "email_change"]);

/**
 * Landing point for Supabase email links (invitations and password recovery).
 * Handles the PKCE `code`, the `token_hash` template form, and passes implicit
 * `#access_token` fragments through to the next page, which completes them.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const requestedNext = url.searchParams.get("next") ?? "/reset-password";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/reset-password";
  const destination = new URL(next, url.origin);
  const failure = new URL("/login", url.origin);
  failure.searchParams.set("error", "link");

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  try {
    const supabase = await createClient();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      return NextResponse.redirect(error ? failure : destination);
    }
    if (tokenHash && type && otpTypes.has(type)) {
      const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
      return NextResponse.redirect(error ? failure : destination);
    }
  } catch {
    return NextResponse.redirect(failure);
  }
  // Implicit-flow links carry tokens in the URL fragment, which browsers keep across this redirect.
  return NextResponse.redirect(destination);
}
