/* For more details, see docs/portfolio/implementation-notes.md#functions-lib-contact-ts-note-1. */
/**
 * Contact-form checks, moved unchanged in behaviour from the retired mailer Worker
 * (akibh-dev/mailer src/utils.ts + mailer.ts): soft per-IP rate limit, honeypot + field validation,
 * and Turnstile Siteverify with a hostname allow-list. Kept free of cloudflare:* imports so bun can test it.
 */

export type Fields = { name: string; email: string; subject: string; message: string };

/** Strip CR/LF (header injection) and angle brackets, then cap the length. */
export const sanitize = (s: string, max: number) => s.replace(/[\r\n]+/g, " ").replace(/[<>]/g, "").slice(0, max);

export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;

export const parseHostnames = (v: string | undefined) =>
  new Set((v ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean));

// shortcut: per-isolate memory, so it's a soft limit — Turnstile's single-use tokens are the real guard.
const hits = new Map<string, { count: number; resetAt: number }>();
export function rateLimited(ip: string, max = 10, windowMs = 60_000, now = Date.now()): boolean {
  const r = hits.get(ip);
  if (!r || now > r.resetAt) {
    if (hits.size > 10_000) hits.clear(); // keep a long-lived isolate's memory bounded
    hits.set(ip, { count: 1, resetAt: now + windowMs });
    return false;
  }
  return ++r.count > max;
}

export function validateContact(data: Record<string, unknown>): { fields: Fields } | { error: string } {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const name = str(data.name);
  const email = str(data.email);
  const message = str(data.message);

  if (str(data.website).trim()) return { error: "Invalid submission" }; // honeypot
  if (/https?:\/\//i.test(name)) return { error: "Invalid name format" };
  if (!name || !email || !message) return { error: "Missing required fields" };

  const fields: Fields = {
    name: sanitize(name, 200),
    email: sanitize(email, 254),
    subject: sanitize(str(data.subject), 200) || "Contact Form Submission",
    message: message.replace(/[<>]/g, "").slice(0, 5000),
  };
  if (!fields.name.trim()) return { error: "Name is required" };
  if (!isValidEmail(fields.email)) return { error: "Invalid email address" };
  if (!fields.message.trim()) return { error: "Message is required" };
  if ((fields.message.match(/https?:\/\//gi) ?? []).length > 3) return { error: "Message contains too many links" };
  return { fields };
}

/** null = verified; otherwise the status + safe-to-show error. */
export async function verifyTurnstile(
  token: string, secret: string, ip: string, hostnames: Set<string>,
): Promise<{ status: number; error: string } | null> {
  if (token.length > 2048) return { status: 403, error: "Human verification failed" };
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", body, signal: AbortSignal.timeout(8000),
    });
    const r = (await res.json()) as { success: boolean; hostname?: string; "error-codes"?: string[] };
    if (!r.success) {
      console.warn("Turnstile failed:", r["error-codes"]);
      return { status: 403, error: "Human verification failed" };
    }
    if (!hostnames.has((r.hostname ?? "").toLowerCase())) {
      console.warn("Turnstile token for unexpected hostname:", r.hostname);
      return { status: 403, error: "Human verification failed" };
    }
    return null;
  } catch (e) {
    console.error("Turnstile error:", e);
    return { status: 503, error: "Verification service unavailable" };
  }
}
