// @vitest-environment node
// Tests for `server.mjs`, the entry file of the Docker image (not used on Vercel).
//
// Importing the file starts the server, so `next` and `node:http` are mocked:
// nothing builds and no port opens. The test reads what the real file sets up.
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({
  originWhenNextCreated: undefined as string | undefined,
  createServerArgs: [] as unknown[],
}));

vi.mock("next", () => ({
  default: () => {
    seen.originWhenNextCreated = process.env.__NEXT_PRIVATE_ORIGIN;
    return { prepare: async () => {}, getRequestHandler: () => async () => {} };
  },
}));

vi.mock("node:http", () => ({
  default: {
    createServer: (...args: unknown[]) => {
      seen.createServerArgs = args;
      return { listen: () => {}, close: () => {} };
    },
  },
}));

/** Sends one GET with the given Cookie header to a local port over a raw
 *  socket and returns the status code from the first answer line. A raw socket,
 *  because the test setup's fake network (MSW) catches `http.request`. */
const statusForCookie = async (port: number, cookie: string): Promise<number> => {
  const net = await vi.importActual<typeof import("node:net")>("node:net");
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.write(
        `GET /sy-en HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ${cookie}\r\nConnection: close\r\n\r\n`,
      );
    });
    let answer = "";
    socket.on("data", (chunk) => {
      answer += chunk.toString("latin1");
    });
    socket.on("error", reject);
    socket.on("close", () => {
      const match = /^HTTP\/1\.1 (\d{3})/.exec(answer);
      resolve(match ? Number(match[1]) : 0);
    });
  });
};

describe("the Docker server entry file", () => {
  const saved = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    seen.originWhenNextCreated = undefined;
    delete process.env.__NEXT_PRIVATE_ORIGIN;
    process.env.PORT = "3123";
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  // Measured on the staging server: nginx sends `X-Forwarded-Proto: https`, so
  // Next forwarded Server Actions to https://<host>:3000, a plain-http port.
  // The TLS handshake failed ("failed to forward action response",
  // ERR_SSL_WRONG_VERSION_NUMBER) and the action answered an empty {}.
  it("gives Next its own plain-http address before Next starts, so a forwarded Server Action does not use https", async () => {
    await import("../server.mjs");
    expect(
      seen.originWhenNextCreated,
      "server.mjs must set __NEXT_PRIVATE_ORIGIN to the app's own http port before it calls next(), as `next start` does",
    ).toBe("http://127.0.0.1:3123");
  });

  it("keeps an origin the environment already sets", async () => {
    process.env.__NEXT_PRIVATE_ORIGIN = "http://storefront:3000";
    await import("../server.mjs");
    expect(
      seen.originWhenNextCreated,
      "an origin set by the deployment must win over the default",
    ).toBe("http://storefront:3000");
  });

  // Measured on staging 2026-12-13: a signed-in tester got Cloudflare 520. Node's
  // default limit is 16 KB of request headers, and a signed-in browser sends a
  // Cookie header near that size (4 token pairs, User-Data, USER-CHAT,
  // USER-STORIES, analytics). Above the limit Node answers 431.
  it("accepts a 20 KB Cookie header from a signed-in browser instead of answering 431", async () => {
    await import("../server.mjs");
    const [first] = seen.createServerArgs;
    const options = typeof first === "object" && first !== null ? first : {};

    const http = await vi.importActual<typeof import("node:http")>("node:http");
    const server = http.createServer(options, (_req, res) => res.end("ok"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;

    const cookie = Array.from({ length: 20 }, (_, i) => `c${i}=${"a".repeat(990)}`).join("; ");
    try {
      const status = await statusForCookie(port, cookie);
      expect(
        status,
        `server.mjs must create its HTTP server with a header limit above 20 KB; with a ${cookie.length}-byte Cookie header it answered ${status}`,
      ).toBe(200);
    } finally {
      server.close();
    }
  });
});
