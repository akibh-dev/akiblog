/* For more details, see docs/portfolio/implementation-notes.md#functions-lib-mail-ts-note-1. */
/**
 * Self-check for the contact form: validation rules and the SMTP conversation against a fake server.
 * Run: bun test apps/portfolio/tests
 */
import { expect, test } from "bun:test";
import { rateLimited, validateContact } from "../functions/_lib/contact";
import { composeMessage, sendMail, type Connect } from "../functions/_lib/mail";

test("validateContact: header injection stripped, honeypot and bad email rejected", () => {
  const ok = validateContact({ name: "A\r\nBcc: x@y.z", email: "a@b.co", message: "hi" });
  expect("fields" in ok && ok.fields.name).toBe("A Bcc: x@y.z");
  expect(validateContact({ name: "A", email: "a@b.co", message: "hi", website: "x" })).toEqual({ error: "Invalid submission" });
  expect(validateContact({ name: "A", email: "nope", message: "hi" })).toEqual({ error: "Invalid email address" });
  expect(validateContact({ name: "A", email: "a@b.co", message: "http:// http:// http:// http://" })).toEqual({
    error: "Message contains too many links",
  });
});

test("rateLimited: 10 per window per IP", () => {
  const now = 1_000;
  const results = Array.from({ length: 11 }, () => rateLimited("1.2.3.4", 10, 60_000, now));
  expect(results.slice(0, 10).every((r) => !r)).toBe(true);
  expect(results[10]).toBe(true);
  expect(rateLimited("1.2.3.4", 10, 60_000, now + 60_001)).toBe(false);
});

test("composeMessage: encoded headers, base64 body that decodes back", () => {
  const raw = composeMessage({
    from: "hello@akibh.dev", fromName: 'Zoë "Z" via akibh.dev', to: "hello@akibh.dev",
    replyTo: "z@x.io", subject: "Héllo", text: ".dot\n" + "x".repeat(200),
  });
  const [head, body] = raw.split("\r\n\r\n");
  expect(head).toContain("Reply-To: <z@x.io>");
  expect(head).toContain("Subject: =?UTF-8?B?");
  expect(body.split("\r\n").every((l) => l.length <= 76)).toBe(true);
  const bytes = Uint8Array.from(atob(body.replace(/\r\n/g, "")), (c) => c.charCodeAt(0));
  expect(new TextDecoder().decode(bytes)).toBe(".dot\n" + "x".repeat(200));
});

/** Fake SMTP server: answers each command from a script and records what the client wrote. */
function fakeServer(replies: string[]) {
  const written: string[] = [];
  let push!: (s: string) => void;
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      push = (s) => c.enqueue(new TextEncoder().encode(s));
      push(replies.shift()!); // greeting
    },
  });
  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      written.push(new TextDecoder().decode(chunk));
      const next = replies.shift();
      if (next) push(next);
    },
  });
  const connect: Connect = () => ({ readable, writable, close: async () => {} });
  return { connect, written };
}

const opts = { host: "h", port: 465, user: "u@a.dev", pass: "p", from: "u@a.dev", to: "u@a.dev", data: "Subject: s\n\n.leading dot\nend" };

test("sendMail: full conversation, multi-line EHLO, dot-stuffing", async () => {
  const s = fakeServer(["220 hi\r\n", "250-hi\r\n250-AUTH PLAIN\r\n250 OK\r\n", "235 ok\r\n", "250 ok\r\n", "250 ok\r\n", "354 go\r\n", "250 queued\r\n"]);
  await sendMail(s.connect, opts);
  expect(s.written[0]).toBe("EHLO a.dev\r\n");
  expect(s.written[1]).toBe(`AUTH PLAIN ${btoa("\0u@a.dev\0p")}\r\n`);
  expect(s.written[5]).toBe("Subject: s\r\n\r\n..leading dot\r\nend\r\n.\r\n");
  expect(s.written[6]).toBe("QUIT\r\n");
});

test("sendMail: rejects on bad auth with the server's reply", async () => {
  const s = fakeServer(["220 hi\r\n", "250 hi\r\n", "535 5.7.8 bad credentials\r\n"]);
  await expect(sendMail(s.connect, opts)).rejects.toThrow("535 5.7.8 bad credentials");
});
