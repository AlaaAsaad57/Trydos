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
} from "./types";
import {
  captureAfterTelemetry,
  captureBaselineTelemetry,
  clearRunTelemetry,
} from "./serverMetrics";

const REDIS_ROOM_KEY = "trydos:load_test:room:v1";
const REDIS_TTL_SECONDS = 60 * 60; // 1 hour auto-cleanup on shared Redis

type RoomListener = (state: RoomState) => void;

interface GlobalLoadTestStore {
  room: RoomState | null;
  hydrated: boolean;
  listeners: Set<RoomListener>;
  activeConnections: Map<string, number>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
}

const DISCONNECT_GRACE_MS = 3_000;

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
    };
  }
  // Handle HMR / older global shape safely
  if (!globalForLoadTest.__trydosLoadTestStore.activeConnections) {
    globalForLoadTest.__trydosLoadTestStore.activeConnections = new Map();
  }
  if (!globalForLoadTest.__trydosLoadTestStore.disconnectTimers) {
    globalForLoadTest.__trydosLoadTestStore.disconnectTimers = new Map();
  }
  return globalForLoadTest.__trydosLoadTestStore;
}

function createInitialRoom(): RoomState {
  return {
    roomId: "trydos-main-room",
    status: "lobby",
    runId: null,
    startAt: null,
    startedBy: null,
    productMode: "auto",
    specificProductSlug: "",
    updatedAt: Date.now(),
    participants: [],
    history: [],
  };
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

function persistAndBroadcast(room: RoomState): void {
  room.updatedAt = Date.now();
  const store = getStore();
  store.room = room;

  // Fire-and-forget tiny JSON snapshot to Redis (1h TTL)
  RedisSet(REDIS_ROOM_KEY, room, REDIS_TTL_SECONDS).catch(() => {});

  // Instant (<5ms) fan-out to all connected SSE streams
  for (const listener of store.listeners) {
    try {
      listener(room);
    } catch {
      store.listeners.delete(listener);
    }
  }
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
    persistAndBroadcast(room);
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

  persistAndBroadcast(room);
  return room;
}

export async function disconnectParticipant(
  participantId: string,
): Promise<RoomState> {
  const room = await ensureRoom();
  const participant = room.participants.find((p) => p.id === participantId);
  if (!participant) return room;

  const hasVisibleRunResults =
    Boolean(room.runId && participant.runId === room.runId) &&
    (participant.status === "passed" ||
      participant.status === "failed" ||
      participant.status === "running");

  if (hasVisibleRunResults) {
    // Keep their results visible in the Manager's report, but immediately
    // drop them from Ready count and mark offline.
    participant.online = false;
    participant.ready = false;
  } else {
    // In lobby / waiting: remove immediately so Ready/Connected count stays exact.
    room.participants = room.participants.filter((p) => p.id !== participantId);
  }

  persistAndBroadcast(room);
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
      persistAndBroadcast(store.room);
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

    // Short grace period so a fast refresh / SSE reconnect doesn't drop them
    const timer = setTimeout(() => {
      store.disconnectTimers.delete(cleanId);
      if ((store.activeConnections.get(cleanId) ?? 0) > 0) return;
      disconnectParticipant(cleanId).catch(() => {});
    }, DISCONNECT_GRACE_MS);
    timer.unref?.();
    store.disconnectTimers.set(cleanId, timer);
  };
}

export async function removeParticipant(participantId: string): Promise<RoomState> {
  const room = await ensureRoom();
  room.participants = room.participants.filter((p) => p.id !== participantId);
  persistAndBroadcast(room);
  return room;
}

export async function startRoomRun(input: {
  productMode: ProductMode;
  specificProductSlug?: string;
  countdownSeconds?: number;
  startedBy?: string;
}): Promise<{ ok: boolean; error?: string; room: RoomState }> {
  const room = await ensureRoom();
  const readyParticipants = room.participants.filter(
    (p) => p.ready && p.online !== false,
  );

  if (readyParticipants.length === 0) {
    return {
      ok: false,
      error: "لا يوجد أي موظف جاهز حالياً لبدء الاختبار.",
      room,
    };
  }

  const cleanSlug = (input.specificProductSlug || "").trim();
  if (input.productMode === "specific" && !cleanSlug) {
    return {
      ok: false,
      error: "يرجى إدخال Slug أو رابط المنتج المحدد قبل بدء الاختبار.",
      room,
    };
  }

  const countdownSec = Math.min(Math.max(Number(input.countdownSeconds ?? 4), 2), 10);
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const startAt = Date.now() + countdownSec * 1000;

  room.runId = runId;
  room.startAt = startAt;
  room.startedBy = input.startedBy || "المدير";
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

  persistAndBroadcast(room);
  return { ok: true, room };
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
  participant.runId = input.runId;

  if (room.status === "countdown") {
    room.status = "running";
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

  // Check if all participants in this run have finished
  const inRun = room.participants.filter((p) => p.runId === room.runId);
  const allDone =
    inRun.length > 0 &&
    inRun.every((p) => p.status === "passed" || p.status === "failed");

  if (allDone && room.status !== "completed") {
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

    room.history = [
      {
        runId: room.runId,
        startedAt: room.startAt || Date.now(),
        finishedAt: Date.now(),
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

  persistAndBroadcast(room);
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

  persistAndBroadcast(room);
  return room;
}
