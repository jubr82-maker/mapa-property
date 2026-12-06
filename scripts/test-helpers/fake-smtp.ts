// Faux serveur SMTP local (etape 0, dec. 2026) : TLS implicite comme
// IONOS (port 465), certificat jetable genere par openssl dans un dossier
// temporaire. Repond 535 a toute tentative d'identification, ce que
// nodemailer remonte avec le code EAUTH. Aucun reseau exterieur : ecoute
// sur 127.0.0.1 seulement.
import tls from "node:tls";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export type FakeSmtp = { port: number; authAttempts: number; messages: string[]; close: () => Promise<void> };

export async function startFakeSmtp(mode: "eauth" | "ok" = "eauth"): Promise<FakeSmtp> {
  const dir = mkdtempSync(join(tmpdir(), "fake-smtp-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem"), "-days", "1", "-subj", "/CN=localhost"], { stdio: "ignore" });
  const state = { authAttempts: 0, messages: [] as string[] };
  const server = tls.createServer({ key: readFileSync(join(dir, "k.pem")), cert: readFileSync(join(dir, "c.pem")) }, (sock) => {
    sock.write("220 faux-serveur ESMTP\r\n");
    let buf = "";
    let inData = false;
    let current: string[] = [];
    sock.on("data", (d) => {
      buf += d.toString("utf8");
      let i: number;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (inData) {
          if (line === ".") { inData = false; state.messages.push(current.join("\n")); current = []; sock.write("250 2.0.0 accepte\r\n"); }
          else current.push(line);
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === "EHLO" || cmd === "HELO") sock.write("250-faux-serveur\r\n250 AUTH PLAIN LOGIN\r\n");
        else if (cmd === "AUTH") {
          state.authAttempts++;
          sock.write(mode === "eauth" ? "535 5.7.8 Authentication credentials invalid\r\n" : "235 2.7.0 ok\r\n");
        } else if (cmd === "MAIL" || cmd === "RCPT") sock.write("250 ok\r\n");
        else if (cmd === "DATA") { inData = true; sock.write("354 suite\r\n"); }
        else if (cmd === "QUIT") { sock.write("221 au revoir\r\n"); sock.end(); }
        else if (cmd === "RSET" || cmd === "NOOP") sock.write("250 ok\r\n");
        else sock.write("502 non gere\r\n");
      }
    });
    sock.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return {
    port,
    get authAttempts() { return state.authAttempts; },
    messages: state.messages,
    close: () => new Promise<void>((resolve) => { server.close(() => { rmSync(dir, { recursive: true, force: true }); resolve(); }); }),
  };
}
