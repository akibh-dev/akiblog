/* For more details, see docs/portfolio/implementation-notes.md#functions-api-contact-ts-note-1. */
/**
 * POST /api/contact — validates the form, verifies Turnstile, and emails it to CONTACT_EMAIL through
 * Purelymail SMTP. Replaces the old service binding to the mailer Worker (plan35).
 * Order matters: validate BEFORE Siteverify so a typo doesn't burn the single-use token.
 */
import { connect } from "cloudflare:sockets";
import { parseHostnames, rateLimited, validateContact, verifyTurnstile } from "../_lib/contact";
import { composeMessage, sendMail } from "../_lib/mail";

interface Env {
  CONTACT_EMAIL?: string; // mailbox that logs in, sends and receives (hello@akibh.dev)
  TURNSTILE_HOSTNAMES?: string;
  TURNSTILE_SECRET?: string; // secret
  SMTP_PASS?: string; // secret: Purelymail app password for CONTACT_EMAIL
}

const reply = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const fail = (status: number, error: string) => reply(status, { success: false, error });

export const onRequestPost = async ({ request, env }: { request: Request; env: Env }) => {
  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  if (rateLimited(ip || "unknown")) return fail(429, "Too many requests. Please try again later.");

  const hostnames = parseHostnames(env.TURNSTILE_HOSTNAMES);
  const mailbox = env.CONTACT_EMAIL;
  if (!env.TURNSTILE_SECRET || !env.SMTP_PASS || !mailbox || hostnames.size === 0) {
    console.error("Misconfigured: need CONTACT_EMAIL, TURNSTILE_HOSTNAMES, TURNSTILE_SECRET, SMTP_PASS");
    return fail(500, "Mail service unavailable");
  }

  if (!(request.headers.get("Content-Type") ?? "").includes("application/json")) {
    return fail(415, "Unsupported content type");
  }
  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
    if (!input || typeof input !== "object") throw new Error();
  } catch {
    return fail(400, "Invalid request body");
  }

  const token = typeof input.turnstileToken === "string" ? input.turnstileToken.trim() : "";
  if (!token) return fail(401, "Human verification required");

  const v = validateContact(input);
  if ("error" in v) return fail(400, v.error);

  const denied = await verifyTurnstile(token, env.TURNSTILE_SECRET, ip, hostnames);
  if (denied) return fail(denied.status, denied.error);

  const { name, email, subject, message } = v.fields;
  try {
    await sendMail(connect, {
      host: "smtp.purelymail.com",
      port: 465,
      user: mailbox,
      pass: env.SMTP_PASS,
      from: mailbox,
      to: mailbox,
      data: composeMessage({
        from: mailbox,
        fromName: `${name} via akibh.dev`,
        to: mailbox,
        replyTo: email,
        subject,
        text: `Name: ${name}\nEmail: ${email}\n\n${message}\n`,
      }),
    });
  } catch (e) {
    console.error("SMTP send failed:", e instanceof Error ? e.message : e);
    return fail(502, "Couldn't send right now — please email me directly.");
  }
  return reply(200, { success: true, message: "Message sent successfully" });
};
