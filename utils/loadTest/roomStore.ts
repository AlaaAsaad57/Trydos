import "server-only";
import { RedisGet, RedisSet } from "serverRequests/radis";
import {
  createEmptySteps,
  LOAD_TEST_STEPS,
  type ParticipantState,
  type ProductMode,
  type RoomState,
  type SelectedProductSummary,
  type StepId,
  type StepResult,
  type TestMode,
} from "./types";
import {
  captureAfterTelemetry,
  captureBaselineTelemetry,
  clearRunTelemetry,
} from "./serverMetrics";

const REDIS_ROOM_KEY = "trydos:load_test:room:v1";
const REDIS_TTL_SECONDS = 60 * 60; // 1 hour auto-cleanup on shared Redis

// Coalesce rapid step-report bursts under 30 simultaneous users:
// - SSE fan-out coalesced to ~180ms (instant <5ms for lobby/start/completed/reset)
// - Shared 1.5GB Redis writes throttled to max 1 per 2s during active run
//   (instead of 540 parallel ~130KB RedisSet calls in 15s!)
const REPORT_BROADCAST_COALESCE_MS = 180;
const REDIS_PERSIST_THROTTLE_MS = 2_000;

const LOBBY_DISCONNECT_GRACE_MS = 3_000;
const ACTIVE_RUN_DISCONNECT_GRACE_MS = 10_000;

const sseEncoder = new TextEncoder();

export type RoomListener = (encodedSseFrame: Uint8Array) => void;

interface GlobalLoadTestStore {
  room: RoomState | null;
  hydrated: boolean;
  listeners: Set<RoomListener>;
  activeConnections: Map<string, number>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  broadcastTimer: ReturnType<typeof setTimeout> | null;
  redisTimer: ReturnType<typeof setTimeout> | null;
  lastRedisPersistAt: number;
  redisDirty: boolean;
}

const globalForLoadTest = globalThis as typeof globalThis & {
  __trydosLoadTestStore?: GlobalLoadTestStore;
};

function getStore(): GlobalLoadTestStore {
  if (!globalForLoadTest.__trydosLoadTestStore) {
    globalForLoadTest.__trydosLoadTestStore = {
      room: null,
      hydrated: false,
      listeners: new Set(),
      activeConnections: new Map(),
      disconnectTimers: new Map(),
      broadcastTimer: null,
      redisTimer: null,
      lastRedisPersistAt: 0,
      redisDirty: false,
    };
  }
  const s = globalForLoadTest.__trydosLoadTestStore;
  // Handle HMR / older global shape safely
  if (!s.activeConnections) s.activeConnections = new Map();
  if (!s.disconnectTimers) s.disconnectTimers = new Map();
  if (s.broadcastTimer === undefined) s.broadcastTimer = null;
  if (s.redisTimer === undefined) s.redisTimer = null;
  if (typeof s.lastRedisPersistAt !== "number") s.lastRedisPersistAt = 0;
  if (typeof s.redisDirty !== "boolean") s.redisDirty = false;
  return s;
}

function createInitialRoom(): RoomState {
  return {
    roomId: "trydos-main-room",
    status: "lobby",
    runId: null,
    startAt: null,
    startedBy: null,
    testMode: "full",
    productMode: "auto",
    specificProductSlug: "",
    updatedAt: Date.now(),
    participants: [],
    history: [],
  };
}

/**
 * Pre-serialize the SSE frame ONCE per broadcast so 31 connected clients
 * share one UTF-8 buffer instead of calling JSON.stringify() 31 times!
 */
export function encodeRoomSseEvent(room: RoomState): Uint8Array {
  const payload = JSON.stringify({
    serverTime: Date.now(),
    room,
  });
  return sseEncoder.encode(`event: state\ndata: ${payload}\n\n`);
}

function flushBroadcast(store: GlobalLoadTestStore): void {
  if (store.broadcastTimer) {
    clearTimeout(store.broadcastTimer);
    store.broadcastTimer = null;
  }
  if (!store.room || store.listeners.size === 0) return;

  const frame = encodeRoomSseEvent(store.room);
  for (const listener of store.listeners) {
    try {
      listener(frame);
    } catch {
      store.listeners.delete(listener);
    }
  }
}

function flushRedisPersist(store: GlobalLoadTestStore): void {
  if (store.redisTimer) {
    clearTimeout(store.redisTimer);
    store.redisTimer = null;
  }
  if (!store.room) return;
  store.redisDirty = false;
  store.lastRedisPersistAt = Date.now();
  // Fire-and-forget snapshot to shared Redis (1h TTL)
  RedisSet(REDIS_ROOM_KEY, store.room, REDIS_TTL_SECONDS).catch(() => {});
}

function persistAndBroadcast(
  room: RoomState,
  options: { immediate?: boolean } = { immediate: true },
): void {
  const immediate = options.immediate !== false;
  room.updatedAt = Date.now();
  const store = getStore();
  store.room = room;

  if (immediate) {
    flushRedisPersist(store);
    flushBroadcast(store);
    return;
  }

  // Coalesce SSE broadcasts during high-frequency 30-user step reporting
  if (!store.broadcastTimer) {
    store.broadcastTimer = setTimeout(() => {
      flushBroadcast(store);
    }, REPORT_BROADCAST_COALESCE_MS);
    store.broadcastTimer.unref?.();
  }

  // Throttle Redis writes to protect shared 1.5GB Redis (shared with OTP)
  store.redisDirty = true;
  const elapsedSincePersist = Date.now() - store.lastRedisPersistAt;
  if (elapsedSincePersist >= REDIS_PERSIST_THROTTLE_MS) {
    flushRedisPersist(store);
  } else if (!store.redisTimer) {
    const delay = Math.max(250, REDIS_PERSIST_THROTTLE_MS - elapsedSincePersist);
    store.redisTimer = setTimeout(() => {
      if (store.redisDirty) {
        flushRedisPersist(store);
      } else {
        store.redisTimer = null;
      }
    }, delay);
    store.redisTimer.unref?.();
  }
}

async function ensureRoom(): Promise<RoomState> {
  const store = getStore();
  if (!store.hydrated) {
    store.hydrated = true;
    try {
      const saved = await RedisGet(REDIS_ROOM_KEY);
      if (saved) {
        const parsed =
          typeof saved === "string" ? JSON.parse(saved) : (saved as RoomState);
        if (parsed && Array.isArray(parsed.participants)) {
          // On cold server boot, nobody has an active SSE stream yet.
          // Mark hydrated participants offline/unready so stale lobby entries
          // never inflate Ready counts or wedge a mid-run state across restarts.
          for (const p of parsed.participants) {
            p.online = false;
            p.ready = false;
            if (p.status === "running" || p.status === "countdown") {
              p.status = "failed";
            }
          }
          if (parsed.status === "countdown" || parsed.status === "running") {
            parsed.status = "completed";
          }
          parsed.testMode = parsed.testMode === "api" ? "api" : "full";
          store.room = parsed;
        }
      }
    } catch {
      // Redis optional fallback — keep in-memory state working smoothly
    }
  }
  if (!store.room) {
    store.room = createInitialRoom();
  }
  return store.room;
}

async function finalizeRunIfAllDone(room: RoomState): Promise<boolean> {
  if (!room.runId || room.status === "completed" || room.status === "lobby") {
    return false;
  }

  const inRun = room.participants.filter((p) => p.runId === room.runId);
  const allDone =
    inRun.length > 0 &&
    inRun.every((p) => p.status === "passed" || p.status === "failed");

  if (!allDone) return false;

  room.status = "completed";
  try {
    room.telemetry = await captureAfterTelemetry(room.runId);
  } catch {
    // keep existing telemetry
  }

  const passedCount = inRun.filter((p) => p.status === "passed").length;
  const failedCount = inRun.length - passedCount;
  const durations = inRun
    .map((p) => p.totalDurationMs)
    .filter((d): d is number => typeof d === "number" && d > 0);
  const avgTotalMs = durations.length
    ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
    : 0;
  const addToCartPassed = inRun.filter(
    (p) => p.steps.add_to_cart?.status === "success",
  ).length;
  const addToCartFailed = inRun.filter(
    (p) => p.steps.add_to_cart?.status === "failed",
  ).length;

  const alreadyRecorded = room.history.some((h) => h.runId === room.runId);
  if (!alreadyRecorded) {
    room.history = [
      {
        runId: room.runId,
        startedAt: room.startAt || Date.now(),
        finishedAt: Date.now(),
        testMode: room.testMode ?? "full",
        productMode: room.productMode,
        specificProductSlug: room.specificProductSlug,
        totalParticipants: inRun.length,
        passedCount,
        failedCount,
        avgTotalMs,
        addToCartPassed,
        addToCartFailed,
      },
      ...room.history,
    ].slice(0, 8);
  }

  return true;
}

export async function getRoomState(): Promise<RoomState> {
  const room = await ensureRoom();
  // Auto-transition from countdown to running once startAt passes
  if (
    room.status === "countdown" &&
    room.startAt &&
    Date.now() >= room.startAt
  ) {
    room.status = "running";
    persistAndBroadcast(room, { immediate: true });
  }
  return room;
}

export function subscribeToRoom(listener: RoomListener): () => void {
  const store = getStore();
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

export async function upsertParticipant(input: {
  id: string;
  name: string;
  phone: string;
  locale: string;
  ready: boolean;
  otpAllowlisted: boolean;
}): Promise<RoomState> {
  const room = await ensureRoom();
  const now = Date.now();
  const existing = room.participants.find((p) => p.id === input.id);

  if (existing) {
    existing.name = input.name.trim().slice(0, 60);
    existing.phone = input.phone.trim().slice(0, 24);
    existing.locale = input.locale || "sy-en";
    existing.otpAllowlisted = input.otpAllowlisted;
    existing.lastSeenAt = now;
    existing.online = true;
    // Don't clobber active run status if this user is currently executing
    if (existing.status !== "running" && existing.status !== "countdown") {
      existing.ready = input.ready;
      existing.status = input.ready ? "ready" : "idle";
    }
  } else {
    const fresh: ParticipantState = {
      id: input.id,
      name: input.name.trim().slice(0, 60),
      phone: input.phone.trim().slice(0, 24),
      locale: input.locale || "sy-en",
      otpAllowlisted: input.otpAllowlisted,
      joinedAt: now,
      lastSeenAt: now,
      online: true,
      ready: input.ready,
      runId: null,
      status: input.ready ? "ready" : "idle",
      currentStepIndex: -1,
      product: null,
      steps: createEmptySteps(),
    };
    room.participants.push(fresh);
  }

  persistAndBroadcast(room, { immediate: true });
  return room;
}

export async function disconnectParticipant(
  participantId: string,
): Promise<RoomState> {
  const room = await ensureRoom();
  const participant = room.participants.find((p) => p.id === participantId);
  if (!participant) return room;

  const isInActiveRun =
    Boolean(room.runId && participant.runId === room.runId) &&
    (participant.status === "running" || participant.status === "countdown");

  const hasFinishedRunResults =
    Boolean(room.runId && participant.runId === room.runId) &&
    (participant.status === "passed" || participant.status === "failed");

  if (isInActiveRun) {
    // Prevent a closed/crashed tab from leaving the room stuck in "running"
    // forever and blocking captureAfterTelemetry(): mark their active/next step
    // as failed and check if the entire run is now finished.
    participant.online = false;
    participant.ready = false;
    participant.status = "failed";

    const activeStepDef =
      LOAD_TEST_STEPS.find((s) => participant.steps[s.id]?.status === "running") ??
      LOAD_TEST_STEPS.find((s) => participant.steps[s.id]?.status === "pending");

    if (activeStepDef) {
      const prev = participant.steps[activeStepDef.id];
      participant.steps[activeStepDef.id] = {
        ...prev,
        stepId: activeStepDef.id,
        status: "failed",
        finishedAt: Date.now(),
        errorCategory: "NETWORK_OR_TIMEOUT",
        errorMessage:
          "أغلق المشارك التبويب أو انقطع اتصاله بالسيرفر أثناء تنفيذ الاختبار",
      };
    }

    await finalizeRunIfAllDone(room);
  } else if (hasFinishedRunResults) {
    // Keep their results visible in the Manager's report, but immediately
    // drop them from Ready count and mark offline.
    participant.online = false;
    participant.ready = false;
  } else {
    // In lobby / waiting: remove immediately so Ready/Connected count stays exact.
    room.participants = room.participants.filter((p) => p.id !== participantId);
  }

  persistAndBroadcast(room, { immediate: true });
  return room;
}

export function registerParticipantStream(participantId: string): () => void {
  const store = getStore();
  const cleanId = participantId.trim();
  if (!cleanId) return () => {};

  const prevTimer = store.disconnectTimers.get(cleanId);
  if (prevTimer) {
    clearTimeout(prevTimer);
    store.disconnectTimers.delete(cleanId);
  }

  const nextCount = (store.activeConnections.get(cleanId) ?? 0) + 1;
  store.activeConnections.set(cleanId, nextCount);

  if (store.room) {
    const p = store.room.participants.find((x) => x.id === cleanId);
    if (p && p.online === false) {
      p.online = true;
      p.lastSeenAt = Date.now();
      persistAndBroadcast(store.room, { immediate: true });
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;

    const currentCount = (store.activeConnections.get(cleanId) ?? 1) - 1;
    if (currentCount > 0) {
      store.activeConnections.set(cleanId, currentCount);
      return;
    }

    store.activeConnections.delete(cleanId);

    // Give active runners a longer grace window (10s) so brief mobile network
    // blips or app-switches don't prematurely fail them; lobby uses a tight 3s.
    const isActiveRun =
      store.room?.status === "running" || store.room?.status === "countdown";
    const graceMs = isActiveRun
      ? ACTIVE_RUN_DISCONNECT_GRACE_MS
      : LOBBY_DISCONNECT_GRACE_MS;

    const timer = setTimeout(() => {
      store.disconnectTimers.delete(cleanId);
      if ((store.activeConnections.get(cleanId) ?? 0) > 0) return;
      disconnectParticipant(cleanId).catch(() => {});
    }, graceMs);
    timer.unref?.();
    store.disconnectTimers.set(cleanId, timer);
  };
}

export async function removeParticipant(
  participantId: string,
): Promise<RoomState> {
  const room = await ensureRoom();
  room.participants = room.participants.filter((p) => p.id !== participantId);
  await finalizeRunIfAllDone(room);
  persistAndBroadcast(room, { immediate: true });
  return room;
}

export async function startRoomRun(input: {
  testMode?: TestMode;
  productMode: ProductMode;
  specificProductSlug?: string;
  countdownSeconds?: number;
  startedBy?: string;
}): Promise<{ ok: boolean; statusCode?: number; error?: string; room: RoomState }> {
  const room = await ensureRoom();

  // Prevent double-launch while a countdown or active run is already underway
  if (room.status === "countdown" || room.status === "running") {
    return {
      ok: false,
      statusCode: 409,
      error:
        "يوجد اختبار قيد التنفيذ حالياً. انتظر انتهاءه أو اضغط «إعادة ضبط لجولة جديدة» أولاً.",
      room,
    };
  }

  const readyParticipants = room.participants.filter(
    (p) => p.ready && p.online !== false,
  );

  if (readyParticipants.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: "لا يوجد أي موظف جاهز حالياً لبدء الاختبار.",
      room,
    };
  }

  const cleanSlug = (input.specificProductSlug || "").trim();
  if (input.productMode === "specific" && !cleanSlug) {
    return {
      ok: false,
      statusCode: 400,
      error: "يرجى إدخال Slug أو رابط المنتج المحدد قبل بدء الاختبار.",
      room,
    };
  }

  const countdownSec = Math.min(
    Math.max(Number(input.countdownSeconds ?? 4), 2),
    10,
  );
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const startAt = Date.now() + countdownSec * 1000;

  room.runId = runId;
  room.startAt = startAt;
  room.startedBy = input.startedBy || "المدير";
  room.testMode = input.testMode === "api" ? "api" : "full";
  room.productMode = input.productMode;
  room.specificProductSlug = cleanSlug;
  room.status = "countdown";

  try {
    room.telemetry = await captureBaselineTelemetry(runId);
  } catch {
    room.telemetry = null;
  }

  for (const p of room.participants) {
    if (p.ready && p.online !== false) {
      p.runId = runId;
      p.status = "countdown";
      p.currentStepIndex = 0;
      p.totalDurationMs = undefined;
      p.product = null;
      p.steps = createEmptySteps();
    }
  }

  persistAndBroadcast(room, { immediate: true });
  return { ok: true, statusCode: 200, room };
}

export async function reportParticipantStep(input: {
  participantId: string;
  runId: string;
  stepId?: StepId;
  stepResult?: StepResult;
  product?: SelectedProductSummary | null;
  participantStatus?: ParticipantState["status"];
  totalDurationMs?: number;
}): Promise<RoomState> {
  const room = await ensureRoom();
  if (!room.runId || room.runId !== input.runId) {
    return room;
  }

  const participant = room.participants.find(
    (p) => p.id === input.participantId,
  );
  if (!participant) return room;

  participant.lastSeenAt = Date.now();
  participant.online = true;
  participant.runId = input.runId;

  let roomTransitioned = false;
  if (room.status === "countdown") {
    room.status = "running";
    roomTransitioned = true;
  }

  if (input.product !== undefined) {
    participant.product = input.product;
  }

  if (input.stepId && input.stepResult) {
    participant.steps[input.stepId] = {
      ...participant.steps[input.stepId],
      ...input.stepResult,
      stepId: input.stepId,
    };
    const idx = LOAD_TEST_STEPS.findIndex((s) => s.id === input.stepId);
    if (idx >= 0) {
      participant.currentStepIndex = idx;
    }
  }

  if (input.participantStatus) {
    participant.status = input.participantStatus;
  }

  if (typeof input.totalDurationMs === "number") {
    participant.totalDurationMs = input.totalDurationMs;
  }

  const completedNow = await finalizeRunIfAllDone(room);

  // Flush immediately when the run transitions to running/completed;
  // coalesce rapid intermediate step reports to keep SSE & Redis lightweight.
  persistAndBroadcast(room, {
    immediate: roomTransitioned || completedNow,
  });
  return room;
}

export async function resetRoom(clearParticipants = false): Promise<RoomState> {
  const room = await ensureRoom();
  room.status = "lobby";
  room.runId = null;
  room.startAt = null;
  room.startedBy = null;
  room.telemetry = null;
  clearRunTelemetry();

  if (clearParticipants) {
    room.participants = [];
  } else {
    // Prune participants whose tabs were closed before starting a new round
    room.participants = room.participants.filter((p) => p.online !== false);
    for (const p of room.participants) {
      p.runId = null;
      p.status = p.ready ? "ready" : "idle";
      p.currentStepIndex = -1;
      p.totalDurationMs = undefined;
      p.product = null;
      p.steps = createEmptySteps();
    }
  }

  persistAndBroadcast(room, { immediate: true });
  return room;
}
