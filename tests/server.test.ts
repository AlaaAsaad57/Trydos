// @vitest-environment node
// Tests for `server.mjs`, the entry file of the Docker image (not used on Vercel).
//
// Importing the file starts the server, so `next` and `node:http` are mocked:
// nothing builds and no port opens. The test reads what the real file sets up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const seen = vi.hoisted(() => ({ originWhenNextCreated: undefined as string | undefined }));

vi.mock("next", () => ({
  default: () => {
    seen.originWhenNextCreated = process.env.__NEXT_PRIVATE_ORIGIN;
    return { prepare: async () => {}, getRequestHandler: () => async () => {} };
  },
}));

vi.mock("node:http", () => ({
  default: { createServer: () => ({ listen: () => {}, close: () => {} }) },
}));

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
});
