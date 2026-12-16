import { afterEach, describe, expect, test } from "bun:test";
import { createServer, request as httpRequest } from "node:http";
import { once } from "node:events";
import { attachRpcWebSocket } from "./websocket";
import { RPC_WEBSOCKET_PROTOCOL } from "../websocket-protocol";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function upgradeStatus(origin: string, path: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = httpRequest(`${origin}${path}`, {
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        origin,
        "sec-websocket-version": "13",
        "sec-websocket-key": Buffer.alloc(16).toString("base64"),
        "sec-websocket-protocol": RPC_WEBSOCKET_PROTOCOL,
      },
    }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("upgrade", (_res, socket) => {
      socket.destroy();
      reject(new Error("Unexpected WebSocket upgrade"));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("attachRpcWebSocket unknown upgrade handling", () => {
  test("returns 404 for unknown upgrade paths when rejectUnknownUpgrades is enabled", async () => {
    const server = createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    let origin = "";
    const close = attachRpcWebSocket(server, {
      upstreamOrigin: () => origin,
      rejectUnknownUpgrades: true,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    cleanups.push(async () => {
      close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    expect(await upgradeStatus(origin, "/unknown-ws")).toBe(404);
    expect(await upgradeStatus(origin, "/_next/webpack-hmr")).toBe(404);
  });

  test("defers unknown upgrade paths to other listeners by default", async () => {
    const server = createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    let origin = "";
    const close = attachRpcWebSocket(server, { upstreamOrigin: () => origin });
    server.on("upgrade", (req, socket) => {
      if (req.url === "/_next/webpack-hmr") {
        socket.end("HTTP/1.1 418 I'm a teapot\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      }
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    cleanups.push(async () => {
      close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    expect(await upgradeStatus(origin, "/_next/webpack-hmr")).toBe(418);
  });
});
