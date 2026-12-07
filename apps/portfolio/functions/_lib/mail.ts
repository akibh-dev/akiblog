/* For more details, see docs/portfolio/implementation-notes.md#functions-lib-mail-ts-note-1. */
/**
 * One plain-text email out through Purelymail's SMTP server (smtp.purelymail.com:465, implicit TLS).
 *
 * WHY: Purelymail hosts the akibh.dev mailbox and signs what it relays with the domain's DKIM key, so a
 * message sent through it passes SPF/DKIM/DMARC (p=reject) with no extra provider or DNS. Workers can only
 * reach SMTP over a raw TCP socket (cloudflare:sockets connect()); the exchange is one fixed
 * EHLO → AUTH PLAIN → MAIL → RCPT → DATA → QUIT, small enough that a library (e.g. worker-mailer) isn't worth a dependency.
 * shortcut: plain text, one recipient, no attachments — switch to worker-mailer if HTML/attachments are ever needed.
 *
 * connect() is passed in (not imported) so tests can drive the conversation with a fake socket.
 */

export type Socket = {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void>;
};
export type Connect = (address: { hostname: string; port: number }, options: { secureTransport: "on" }) => Socket;

const utf8B64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
/** RFC 2047 encoded-word: safe for any name/subject, including quotes, commas and non-ASCII. */
const word = (s: string) => `=?UTF-8?B?${utf8B64(s)}?=`;

/**
 * RFC 5322 message. Body is base64 (76-char lines), so long lines and lines starting with "." are
 * never a problem. Callers must strip CR/LF from header values (validateContact does).
 */
export function composeMessage(m: {
  from: string; fromName: string; to: string; replyTo: string; subject: string; text: string; date?: Date;
}): string {
  const body = utf8B64(m.text).replace(/.{76}/g, "$&\r\n");
  return [
    `From: ${word(m.fromName)} <${m.from}>`,
    `To: <${m.to}>`,
    `Reply-To: <${m.replyTo}>`,
    `Subject: ${word(m.subject)}`,
    `Date: ${(m.date ?? new Date()).toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${m.from.split("@")[1]}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

/** Send one message; throws with the server's reply on any unexpected SMTP code. */
export async function sendMail(
  connect: Connect,
  o: { host: string; port: number; user: string; pass: string; from: string; to: string; data: string; timeoutMs?: number },
): Promise<void> {
  const socket = connect({ hostname: o.host, port: o.port }, { secureTransport: "on" });
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  // Closing the socket makes a pending read() end, so a stalled server can't hang the request.
  const timer = setTimeout(() => socket.close().catch(() => {}), o.timeoutMs ?? 10_000);
  let buf = "";

  // A reply is zero or more "250-…" lines, then a final "250 …" (or bare "250") line.
  const reply = async (expect: number) => {
    for (;;) {
      const m = buf.match(/^(?:\d{3}-[^\n]*\n)*(\d{3})(?:[ \r][^\n]*)?\n/);
      if (m) {
        buf = buf.slice(m[0].length);
        if (Number(m[1]) !== expect) throw new Error(`SMTP expected ${expect}, got: ${m[0].trim()}`);
        return;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("SMTP connection closed");
      buf += dec.decode(value, { stream: true });
    }
  };
  const send = async (line: string, expect: number) => {
    await writer.write(enc.encode(line + "\r\n"));
    await reply(expect);
  };

  try {
    await reply(220);
    await send(`EHLO ${o.from.split("@")[1]}`, 250);
    await send(`AUTH PLAIN ${btoa(`\0${o.user}\0${o.pass}`)}`, 235);
    await send(`MAIL FROM:<${o.from}>`, 250);
    await send(`RCPT TO:<${o.to}>`, 250);
    await send("DATA", 354);
    // Normalise line endings and dot-stuff (RFC 5321 §4.5.2), then end with "<CRLF>.<CRLF>".
    await send(o.data.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..") + "\r\n.", 250);
    await writer.write(enc.encode("QUIT\r\n")).catch(() => {});
  } finally {
    clearTimeout(timer);
    await socket.close().catch(() => {});
  }
}
