# Plan 35 — Purelymail: domain mail + contact form without the mailer Worker

> Status: approved by the user 2026-12-07 ("ditch the mailer … use purelymail only").

## Context
akibh.dev mail moved to Purelymail (paid). DNS was cleaned by the user on 2026-12-07: only Purelymail MX/SPF/DKIM
(purelymail1-3)/DMARC CNAME (p=reject) + ownership TXT remain; all old provider records (Brevo, Mailjet, Maileroo,
Mailtrap, Resend, SendPulse, Cloudflare Email Routing) are gone. Mailbox: hello@akibh.dev (IMAP in the Gmail app).

Email Routing is off, so the old contact path (portfolio → MAILER service binding → `mailer` Worker → send_email)
cannot work. `mailerv2` (mailgrid, 6 providers) has no DNS left either.

## Decision
The Pages Function /api/contact sends directly through Purelymail SMTP (smtp.purelymail.com:465, TLS via
cloudflare:sockets). No mailer Worker, no service binding, no third-party sending provider.

## Branch 1 — fix/contact-purelymail
- functions/api/contact.ts: rate limit → validate → Turnstile → SMTP. Same JSON request/response, so Contact.astro is unchanged.
- functions/_lib/contact.ts: checks moved from mailer (same behaviour).
- functions/_lib/mail.ts: minimal SMTP client + RFC 5322 message (base64 body, encoded-word headers).
- tests/contact-mail.test.ts: validation, rate limit, message format, SMTP conversation against a fake server.
- wrangler.toml: drop [[services]] MAILER; [vars] CONTACT_EMAIL, TURNSTILE_HOSTNAMES. .gitignore: .dev.vars.
- docs/portfolio/implementation-notes.md updated.
- Secrets (user): `wrangler pages secret put TURNSTILE_SECRET` and `SMTP_PASS` --project-name portfolio.
  SMTP_PASS = a Purelymail app password for hello@ with SMTP scope only.

## Branch 2 — chore/legal-purelymail
- privacy.astro / security.astro: "mailer Worker → Email Routing → Gmail" becomes "Purelymail"; Purelymail in
  "who else sees data"; dates in data/legal.ts. terms.astro has no mail-provider text.

## After deploy (user, dashboard)
- Delete Workers `mailer`, `mailerv2` (+ its QuotaStore Durable Object), `mailer-test`; archive the three repos.
- Cloudflare → Turnstile widget: hostnames akibh.dev (drop akib35.dev).
