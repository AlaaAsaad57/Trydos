// Building and running the app under test.
//
// The suite drives a **real production server**: `next build`, then `next start`
// on a fixed loopback port. Nothing about the request path is simulated — the
// proxy runs, the route handlers run, the token injection runs, and the request
// leaves for the real staging backend. The browser is real too.
//
// **Build and start are separate on purpose.** They used to be one function. They
// are two now because the build is the slow half: CI runs it as its own step, so
// a broken build is a red "build" step and never looks like a failed test, and
// the output can be cached. See docs/testing/E2E_TEST_DESIGN.md section 4.
//
// Two things are deliberate and neither is a convenience:
//
//   * **The staging addresses are passed explicitly in the child's environment.**
//     `next start` runs in production mode, where Next loads `.env.production`
//     and never `.env.development` — and on a deployment `.env.production` holds
//     the real addresses. Values already in the environment win over a file, so
//     passing them is what makes the target certain rather than likely. The build
//     needs the same treatment, because every NEXT_PUBLIC_ value is baked in at
//     build time.
//   * **The suite only talks to a server it started itself.** There is no
//     reuse-a-running-server option, which is why an already-occupied port is a
//     hard error below: something is listening that we did not build, and we do
//     not know what it is.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { LIVE_HOST, LIVE_ORIGIN, LIVE_PORT, loadLiveEnv } from "./env";
import { redact } from "./redact";

// Next's own entry point, run through the current Node rather than through a
// package-manager shim. `pnpm exec next` would need a shell on Windows and a
// package manager that matches the lockfile; this needs neither.
const NEXT_BIN = resolve(process.cwd(), "node_modules/next/dist/bin/next");
const BUILD_OUTPUT = resolve(process.cwd(), ".next");

const BUILD_TIMEOUT_MS = 15 * 60 * 1000;
const START_TIMEOUT_MS = 3 * 60 * 1000;
const READY_POLL_INTERVAL_MS = 500;

const log = (message: string): void => {
  console.log(redact(`[e2e] ${message}`));
};

/** The environment the build and the server both run with.
 *
 *  Whatever this process holds — which includes everything `loadLiveEnv()` read
 *  out of `.env.development` — plus the values set below, which must not be
 *  inherited. They come after the copy, so they win over it. */
export const childEnv = (): NodeJS.ProcessEnv => {
  loadLiveEnv();

  return {
    ...process.env,
    // A test runner sets this to "test". A build that inherits it is not a
    // production build, and `next start` refuses to serve one.
    NODE_ENV: "production",
    PORT: String(LIVE_PORT),
    // The app marks every search it logs as a test search, so the suite never
    // changes "Popular searches". The value is this app's own address: the app
    // marks a search only when the request came to that address. Set nowhere
    // else (tests/harness/server.test.ts checks the deploy files).
    SEARCH_LOG_TEST_MARK: `${LIVE_HOST}:${LIVE_PORT}`,
    // The QR login buttons are hidden unless this is "true" at build time.
    NEXT_PUBLIC_QR_LOGIN_ENABLED: "true",
    // The app's own request log (`reqLogger/`). It prints answer bodies, with
    // phone numbers and QR links in them, straight into a public job log.
    // "0" and not "": an empty value is filled again from `.env.development`.
    REQ_LOG: "0",
    REQ_LOG_BODY: "0",
    ...qaStoryViewers(),
  };
};

/** Let the two test accounts see their own test stories — worked out here, so
 *  nobody has to configure it.
 *
 *  A test story is hidden from every reader of the feed, which is the point: no
 *  customer may ever see one. That hid it from the suite as well, so the app
 *  reads `NEXT_PUBLIC_QA_STORY_VIEWER_PHONES` — the accounts that still see
 *  them.
 *
 *  **It is derived, not configured.** The value is exactly the two phones the
 *  suite already signs in with, so asking for it a second time would be a
 *  setting that can only ever disagree with the one beside it. An explicit value
 *  still wins, for the rare environment where the viewer is not the signer.
 *
 *  **This is the only place it is ever set**, and that is what keeps it safe: it
 *  is a `NEXT_PUBLIC_` value, so it is inlined into the bundle of whatever app is
 *  built with it. The app built here is started on a loopback port, torn down at
 *  the end of the run, and never deployed or published. Nothing writes this into
 *  a tracked file, and no deployment pipeline sets it.
 *
 *  Returns nothing at all when there are no test phones — an absent variable is
 *  how the app knows the feature is off. */
const qaStoryViewers = (): Record<string, string> => {
  const already = (process.env.NEXT_PUBLIC_QA_STORY_VIEWER_PHONES ?? "").trim();
  if (already) return {};

  const phones = [
    (process.env.TEST_ACCOUNT_PHONE ?? "").trim(),
    (process.env.TEST_ACCOUNT_PHONE_2 ?? "").trim(),
  ].filter(Boolean);

  if (phones.length === 0) return {};

  return { NEXT_PUBLIC_QA_STORY_VIEWER_PHONES: phones.join(",") };
};

/** Is anything answering on the port already? */
const portIsBusy = async (): Promise<boolean> => {
  try {
    await fetch(LIVE_ORIGIN, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    return true;
  } catch {
    return false;
  }
};

/** Run one Next command to completion, or throw. */
const runNext = (args: string[], timeoutMs: number): Promise<void> =>
  new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [NEXT_BIN, ...args], {
      cwd: process.cwd(),
      env: childEnv(),
      // Inherited: a build takes minutes and a silent one looks like a hang.
      stdio: "inherit",
    });

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(
        new Error(`next ${args.join(" ")} did not finish in ${timeoutMs}ms`),
      );
    }, timeoutMs);

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });

    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolvePromise();
        return;
      }
      reject(new Error(`next ${args.join(" ")} exited with code ${code}`));
    });
  });

/** Build the app, with the staging environment applied.
 *
 *  Its own step, called by `tests/e2e/cli.ts build`. Never called from Playwright
 *  — by the time a spec runs, the build must already exist. */
export const buildApp = async (): Promise<void> => {
  log("building the app (this is the slow part) …");
  await runNext(["build"], BUILD_TIMEOUT_MS);
  log("build finished.");
};

/** Wait until the server answers anything at all.
 *
 *  Any HTTP response counts, including a redirect or a 500. The question here is
 *  "is it listening", not "is it healthy" — a failing page is a test's finding,
 *  not a reason to abandon the run. */
const waitUntilAnswering = async (child: ChildProcess): Promise<void> => {
  const deadline = Date.now() + START_TIMEOUT_MS;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `The server exited with code ${child.exitCode} before it answered.`,
      );
    }

    try {
      await fetch(LIVE_ORIGIN, {
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, READY_POLL_INTERVAL_MS));
    }
  }

  throw new Error(`The server did not answer within ${START_TIMEOUT_MS}ms.`);
};

/** Stop a child and everything it spawned.
 *
 *  `next start` runs the server in a child of its own, so killing only the
 *  process we spawned leaves the port held and the next run fails on the
 *  occupied-port check. On Windows the whole tree has to go through taskkill;
 *  elsewhere a process group signal does it. */
const stopTree = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.pid === undefined) return;

  const exited = new Promise<void>((resolvePromise) => {
    child.once("exit", () => resolvePromise());
  });

  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }

  const gaveUp = new Promise<"timeout">((resolvePromise) =>
    setTimeout(() => resolvePromise("timeout"), 10_000),
  );

  const outcome = await Promise.race([exited, gaveUp]);
  if (outcome === "timeout") child.kill("SIGKILL");
};

/** Start the already-built app, and return the function that stops it.
 *
 *  Does **not** build. If there is no build, that is a clear error naming the
 *  step that was skipped rather than a confusing failure from `next start`. */
export const startServer = async (): Promise<() => Promise<void>> => {
  if (!existsSync(BUILD_OUTPUT)) {
    throw new Error(
      [
        "There is no build to serve (.next is missing).",
        "Build first: pnpm e2e:build — or run the whole thing with pnpm test:e2e.",
      ].join("\n"),
    );
  }

  if (await portIsBusy()) {
    throw new Error(
      [
        `Something is already listening on ${LIVE_ORIGIN}.`,
        "The e2e suite only ever runs against a server it started itself, so it",
        "will not adopt this one. Stop it and run again.",
      ].join("\n"),
    );
  }

  log(`starting the server on ${LIVE_ORIGIN} …`);
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-H", LIVE_HOST, "-p", String(LIVE_PORT)],
    { cwd: process.cwd(), env: childEnv(), stdio: "inherit" },
  );

  try {
    await waitUntilAnswering(child);
  } catch (error) {
    await stopTree(child);
    throw error;
  }

  log("the server is answering.");

  return async () => {
    log("stopping the server …");
    await stopTree(child);
  };
};
