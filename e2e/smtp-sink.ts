import net from "node:net";

export type SunkMail = { to: string[]; raw: string; body: string };

function decodeQuotedPrintable(value: string) {
  return value
    .replace(/=\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** A loopback SMTP server that keeps what it receives and delivers nothing. */
export async function startSmtpSink() {
  const messages: SunkMail[] = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let data: string | null = null;
    let to: string[] = [];
    let loginPrompts = 0;
    const reply = (line: string) => socket.write(`${line}\r\n`);

    socket.on("error", () => undefined);
    reply("220 sink ESMTP");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let end = buffer.indexOf("\r\n");
      while (end >= 0) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf("\r\n");

        if (data !== null) {
          if (line !== ".") {
            data += `${line.startsWith("..") ? line.slice(1) : line}\n`;
            continue;
          }
          messages.push({ to, raw: data, body: decodeQuotedPrintable(data) });
          data = null;
          to = [];
          reply("250 queued");
          continue;
        }
        if (loginPrompts > 0) {
          loginPrompts -= 1;
          reply(loginPrompts ? "334 UGFzc3dvcmQ6" : "235 ok");
          continue;
        }

        const verb = line.split(" ")[0]?.toUpperCase();
        if (verb === "EHLO" || verb === "HELO") reply("250-sink\r\n250 AUTH PLAIN LOGIN");
        else if (verb === "AUTH" && /^AUTH LOGIN\s*$/i.test(line)) {
          loginPrompts = 2;
          reply("334 VXNlcm5hbWU6");
        } else if (verb === "AUTH") reply("235 ok");
        else if (verb === "RCPT") {
          to.push(/<([^>]*)>/.exec(line)?.[1] ?? "");
          reply("250 ok");
        } else if (verb === "DATA") {
          data = "";
          reply("354 go ahead");
        } else if (verb === "QUIT") socket.end("221 bye\r\n");
        else reply("250 ok");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as net.AddressInfo).port,
    messages,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
