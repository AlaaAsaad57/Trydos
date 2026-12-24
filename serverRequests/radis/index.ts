import Redis from "ioredis";
import { LogServerError } from "utils/serverErrorReporter";

declare global {
  // Ensure global redis persists between hot reloads in dev
  // @ts-ignore
  var _redis: Redis | undefined;
}

const DEFAULT_TTL = 1800;
// The longest one command may wait for its answer. ioredis has no limit of its
// own, so a connection that died without a reset kept every reader waiting
// until the socket itself gave up, minutes later, and each page that reads
// this store hung with it. Every helper below already treats a refused
// command as "nothing stored".
const COMMAND_TIMEOUT_MS = 3000;
// Send a TCP keep-alive on an idle connection. With none, a network device in
// between may drop a quiet connection and tell neither side.
const KEEP_ALIVE_MS = 30000;
let redis: Redis | null = null;

if (process.env.NEXT_RUNTIME !== "edge") {
  // Only init Redis in Node runtime
  // @ts-ignore
  redis =
    global._redis ??
    new Redis({
      host: process.env.REDIS_URL,
      port: 6379,
      username: process.env.REDIS_USERNAME,
      password: process.env.REDIS_PASS,
      commandTimeout: COMMAND_TIMEOUT_MS,
      keepAlive: KEEP_ALIVE_MS,
    });
  if (process.env.NODE_ENV !== "production") {
    // @ts-ignore
    global._redis = redis;
  }
}

// ---------------------------------------------------------------------------
// Memory guard for cache writes
// ---------------------------------------------------------------------------
// This Redis holds 1.5 GB, refuses every new write when it is full, and is
// shared with the backend OTP service. So the app stops writing CACHE before
// it is full; rate-limit counters, the OTP guard and deletes never ask the
// guard and always run. A skipped cache write is not an error: the next reader
// misses and builds the data again.
//
//   memory used:  0% ─── 55% ── 60% ─── 65% ── 70% ─── 100%   (line 70, the default)
//   vectors:           write │ resume│ PAUSE
//   other caches:                  write │ resume│ PAUSE
//
// Vectors pause 10 points earlier, because they are what fills Redis; the
// small, short-lived caches (product pages, currency) keep working longer.
// A paused kind starts again only 5 points under its line, so memory sitting
// on the line does not flip the state, and Sentry, every 5 seconds.
//
// Memory is read with INFO at most once per 5 s per server, and a write never
// waits for that read: it uses the last answer. With no memory limit
// (maxmemory 0), or when the read fails, cache writes go on as before.
// CACHE_PAUSE_AT_MEMORY_PERCENT moves the line (1–100; empty or invalid = 70).
const MEMORY_CHECK_MS = 5000;
const DEFAULT_PAUSE_PERCENT = 70;
const VECTOR_LINE_GAP = 10;
const RESUME_GAP = 5;

type CacheKind = "vectors" | "other caches";
const CACHE_KINDS: CacheKind[] = ["vectors", "other caches"];

const cacheMemory = {
  checkedAt: 0,
  readFailed: false,
  paused: { vectors: false, "other caches": false } as Record<CacheKind, boolean>,
};

function cachePauseLine(kind: CacheKind): number {
  const configured = Number(process.env.CACHE_PAUSE_AT_MEMORY_PERCENT);
  const line =
    Number.isFinite(configured) && configured >= 1 && configured <= 100
      ? configured
      : DEFAULT_PAUSE_PERCENT;
  return kind === "vectors" ? Math.max(1, line - VECTOR_LINE_GAP) : line;
}

function memoryValue(info: string, name: string): number {
  const match = info.match(new RegExp(`^${name}:(\\d+)`, "m"));
  return match ? Number(match[1]) : NaN;
}

/** Apply one memory reading; report each kind that starts or stops pausing.
 *  The report holds numbers only. */
function applyMemoryReading(usedBytes: number, maxBytes: number) {
  const usedPercent = maxBytes > 0 ? (usedBytes / maxBytes) * 100 : 0;
  for (const kind of CACHE_KINDS) {
    const line = cachePauseLine(kind);
    const wasPaused = cacheMemory.paused[kind];
    const paused = wasPaused ? usedPercent >= line - RESUME_GAP : usedPercent >= line;
    if (paused === wasPaused) continue;
    cacheMemory.paused[kind] = paused;
    LogServerError(
      {
        type: paused
          ? "cache writes paused: Redis memory reached the line"
          : "cache writes resumed: Redis memory went under the line",
        cacheKind: kind,
        usedBytes,
        maxBytes,
        usedPercent: Math.round(usedPercent * 10) / 10,
        pauseAtPercent: line,
        resumeBelowPercent: line - RESUME_GAP,
      },
      "/",
    );
  }
}

/** Start a memory read when the last one is 5 s old. Never awaited. */
function checkCacheMemory() {
  if (!redis) return;
  const now = Date.now();
  if (now - cacheMemory.checkedAt < MEMORY_CHECK_MS) return;
  // Marked before the read is sent, so the writes that come while it is on
  // its way (up to 3 s on a slow Redis) do not each send one more.
  cacheMemory.checkedAt = now;
  Promise.resolve()
    .then(() => redis.info("memory"))
    .then((info) => {
      const usedBytes = memoryValue(String(info), "used_memory");
      const maxBytes = memoryValue(String(info), "maxmemory");
      if (!Number.isFinite(usedBytes) || !Number.isFinite(maxBytes)) {
        throw new Error("INFO memory had no used_memory or maxmemory");
      }
      cacheMemory.readFailed = false;
      applyMemoryReading(usedBytes, maxBytes);
    })
    .catch((error) => {
      // Not known: write as before. Reported once, not on every failed read.
      applyMemoryReading(0, 0);
      if (!cacheMemory.readFailed) {
        LogServerError({ error, type: "redis memory read failed: cache writes go on" }, "/");
      }
      cacheMemory.readFailed = true;
    });
}

/** True when a cache write of this kind must be skipped. Never waits. */
function cacheWritesPaused(kind: CacheKind): boolean {
  checkCacheMemory();
  return cacheMemory.paused[kind];
}

/** Tests only: forget the last memory reading. */
export function forgetCacheMemoryState() {
  cacheMemory.checkedAt = 0;
  cacheMemory.readFailed = false;
  for (const kind of CACHE_KINDS) cacheMemory.paused[kind] = false;
}

// The saved currency, or null when there is none. A failed read counts as none
// too, so the caller asks the backend. Never throws: a page with no currency
// used to crash its price filter.
export async function getCurrencyFromCache(country) {
  try {
    if (!redis) {
      throw new Error("Redis is not available in Edge runtime");
    }
    const cachedValue = await redis.get(`currency-${country}`);
    if (!cachedValue) {
      return null;
    }
    return cachedValue ? JSON.parse(cachedValue) : {};
  } catch (error) {
    LogServerError({ error, type: "getting currency from redis" }, `/`);
    return null;
  }
}
export async function StoreCurrency(country, value) {
  try {
    if (cacheWritesPaused("other caches")) return;
    await redis.set(
      `currency-${country}`,
      JSON.stringify(value),
      "EX",
      Number(process.env.PRODUCT_REDIS_TTL_SECONDS),
    );
  } catch (error) {
    LogServerError({ error, type: "storing currency in redis" }, `/`);
  }
}

export async function RedisGet(key) {
  try {
    const cachedProduct = await redis.get(key);
    return cachedProduct ? JSON.parse(cachedProduct) : null;
  } catch (e) {
    LogServerError({ error: e, type: "redis RedisGet failed", key }, "/");
    return null;
  }
}
export async function RedisSet(key, value, ttl?: number) {
  try {
    if (cacheWritesPaused("other caches")) return;
    const effectiveTtl =
      ttl ?? (Number(process.env.PRODUCT_REDIS_TTL_SECONDS) || 120);
    await redis.set(key, JSON.stringify(value), "EX", effectiveTtl);
  } catch (error) {
    LogServerError({ error, type: "redis RedisSet failed", key }, "/");
  }
}
// A search or photo vector is stored as raw bytes: 4 bytes per number
// (float32, little-endian). As JSON text, 768 numbers took about 16.1 KB; as
// bytes they take 3,072. The search engine reads a query vector as float32
// anyway, so the 4-byte copy gives it the same numbers.
const VECTOR_BYTES_PER_NUMBER = 4;

export async function setCachedVector(key: string, numbers: number[], seconds: number) {
  try {
    if (cacheWritesPaused("vectors")) return;
    const bytes = Buffer.alloc(numbers.length * VECTOR_BYTES_PER_NUMBER);
    // One number at a time, so the bytes never depend on memory alignment.
    numbers.forEach((value, index) => bytes.writeFloatLE(value, index * VECTOR_BYTES_PER_NUMBER));
    await redis.set(key, bytes, "EX", seconds);
  } catch (error) {
    LogServerError({ error, type: "redis setCachedVector failed", key }, "/");
  }
}

/** The vector stored under `key`, or null when there is none, or when the
 *  value is not exactly `length` 4-byte numbers (an old or broken value). A
 *  null makes the caller build the vector again; it is never an error. */
export async function getCachedVector(key: string, length: number): Promise<number[] | null> {
  try {
    const bytes = await redis.getBuffer(key);
    if (!bytes || bytes.length !== length * VECTOR_BYTES_PER_NUMBER) return null;
    const numbers = new Array<number>(length);
    for (let index = 0; index < length; index += 1) {
      numbers[index] = bytes.readFloatLE(index * VECTOR_BYTES_PER_NUMBER);
    }
    return numbers.every(Number.isFinite) ? numbers : null;
  } catch (error) {
    LogServerError({ error, type: "redis getCachedVector failed", key }, "/");
    return null;
  }
}

export async function removeRedis(key) {
  try {
    await redis.del(key);
  } catch (error) {
    LogServerError({ error, type: "redis removeRedis failed", key }, "/");
    return;
  }
}
export async function getKeys(keyword) {
  try {
    let keys = await redis.keys(keyword);
    return keys;
  } catch (error) {
    LogServerError({ error, type: "redis getKeys failed", keyword }, "/");
  }
}

// The raw saved value, or null when there is none. A failed read counts as none
// too, so the caller asks the backend. Never throws: one slow read used to take
// the whole product page down.
export async function GetFromRedis(key) {
  try {
    let result = await redis.get(key);
    return result;
  } catch (error) {
    LogServerError({ error, type: "redis GetFromRedis failed", key }, "/");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Generic fixed-window rate limiter (Node runtime only).
// ---------------------------------------------------------------------------
// INCR the key, then read its time left, then set the expiry only when the key
// has none (TTL below 0). A new counter has none, so it starts its window. A
// counter that lost its expiry has none too, so its next call repairs it — the
// old "expire only when the count is 1" left such a counter blocking its
// address for ever. A running window is never touched, so it stays fixed (not
// sliding). Not one atomic step, and it does not need to be: if an EXPIRE is
// ever lost, the next call repairs it.
// Used to throttle server actions such as the seller-dashboard comment
// replies. FAILS OPEN — if Redis is down, a transient outage must never lock
// legitimate users out; the per-action permission check is still the real
// security boundary. Time left 0 means "the limiter is not available", so a
// working call always answers more than 0.
export async function fixedWindowRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number; ttl: number }> {
  try {
    if (!redis) return { allowed: true, remaining: limit, ttl: 0 };

    const count = await redis.incr(key);
    const ttl = await redis.ttl(key);
    if (ttl < 0) {
      await redis.expire(key, windowSeconds);
    }

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      ttl: ttl > 0 ? ttl : windowSeconds,
    };
  } catch (error) {
    LogServerError({ error, type: "redis fixedWindowRateLimit failed", key }, "/");
    return { allowed: true, remaining: limit, ttl: 0 };
  }
}

// ---------------------------------------------------------------------------
// OTP abuse protection
// ---------------------------------------------------------------------------
// Atomic, single-round-trip rate limiter for the "send OTP" flow. Enforces
// three independent rules in one Lua script (no check-then-act race):
//   1. Per-IP cooldown   — at most ONE OTP per IP per `cooldownSeconds`,
//                          regardless of the number (one OTP per 60s).
//   2. Per-session cap   — at most `sessionMax` DISTINCT numbers per session
//                          (device/market token) within `windowSeconds`. A
//                          legit user can verify a couple of phones; resends to
//                          an already-seen number don't consume a slot.
//   3. Per-IP cap        — at most `ipMax` TOTAL sends per IP within the window,
//                          counting EVERY send (new number OR resend). This is
//                          the hard backstop: it survives cookie-clear session
//                          resets (the "1000 random numbers" attack) because it
//                          counts sends, not distinct numbers.
// Windows are FIXED, not sliding: the TTL is set only when a key is first
// created, never refreshed on subsequent sends.
//
// KEYS: [1]=otp:cd:<ip> (cooldown)  [2]=otp:sid:<sid> (session set)
//       [3]=otp:ipc:<ip> (ip send counter)
// ARGV: [1]=phone [2]=sessionMax [3]=ipMax [4]=windowSeconds [5]=cooldownSeconds
// Return status: 0 allowed, 1 cooldown, 2 session cap hit, 3 ip cap hit.
const OTP_RATE_LIMIT_SCRIPT = `
local cd = redis.call('TTL', KEYS[1])
if cd and cd > 0 then
  return {1, cd}
end
if redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 0 then
  if redis.call('SCARD', KEYS[2]) >= tonumber(ARGV[2]) then
    return {2, redis.call('TTL', KEYS[2])}
  end
end
local count = tonumber(redis.call('GET', KEYS[3]) or '0')
if count >= tonumber(ARGV[3]) then
  return {3, redis.call('TTL', KEYS[3])}
end
local wasEmpty = redis.call('SCARD', KEYS[2]) == 0
redis.call('SADD', KEYS[2], ARGV[1])
if wasEmpty then
  redis.call('EXPIRE', KEYS[2], tonumber(ARGV[4]))
end
local n = redis.call('INCR', KEYS[3])
if n == 1 then
  redis.call('EXPIRE', KEYS[3], tonumber(ARGV[4]))
end
redis.call('SET', KEYS[1], '1', 'EX', tonumber(ARGV[5]))
return {0, tonumber(ARGV[5])}
`;

export type OtpRateLimitResult = {
  allowed: boolean;
  reason: "ok" | "cooldown" | "session_cap" | "ip_cap" | "no-redis" | "error";
  lockSeconds: number;
};

export async function otpRateLimit(params: {
  sid: string;
  ip: string;
  phone: string;
  sessionMax?: number;
  ipMax?: number;
  windowSeconds?: number;
  cooldownSeconds?: number;
}): Promise<OtpRateLimitResult> {
  const { sid, ip, phone } = params;
  const cooldown = Number(
    params.cooldownSeconds ?? process.env.OTP_COOLDOWN_SECONDS ?? 60,
  );
  try {
    // Fail OPEN if Redis is unavailable: the Go backend keeps its own
    // per-number throttle, so a Redis outage must not block legitimate logins.
    if (!redis) return { allowed: true, reason: "no-redis", lockSeconds: 0 };

    const sessionMax = Number(
      params.sessionMax ?? process.env.OTP_SESSION_MAX ?? 2,
    );
    const ipMax = Number(params.ipMax ?? process.env.OTP_IP_MAX ?? 4);
    const windowSeconds = Number(
      params.windowSeconds ?? process.env.OTP_WINDOW_SECONDS ?? 3600,
    );

    const res = (await redis.eval(
      OTP_RATE_LIMIT_SCRIPT,
      3,
      `otp:cd:${ip}`,
      `otp:sid:${sid}`,
      `otp:ipc:${ip}`,
      phone,
      String(sessionMax),
      String(ipMax),
      String(windowSeconds),
      String(cooldown),
    )) as [number, number];

    const status = Array.isArray(res) ? Number(res[0]) : 0;
    const ttl = Array.isArray(res) ? Number(res[1]) : 0;

    // TEMP DEBUG: log how full the session set / IP send-counter are after each
    // decision so we can confirm the per-IP cap is accumulating on staging.
    // try {
    //   const [sidCount, ipCount] = await Promise.all([
    //     redis.scard(`otp:sid:${sid}`),
    //     redis.get(`otp:ipc:${ip}`),
    //   ]);
    //   console.log(
    //     `[OTP][limit] status=${status} (0=ok,1=cd,2=session,3=ip) ` +
    //       `sid=${sidCount}/${sessionMax} ip=${Number(ipCount ?? 0)}/${ipMax} lock=${ttl}s ` +
    //       `ipKey=otp:ipc:${ip}`,
    //   );
    // } catch {
    //   /* logging only */
    // }

    if (status === 0) return { allowed: true, reason: "ok", lockSeconds: ttl };

    const reason =
      status === 1 ? "cooldown" : status === 2 ? "session_cap" : "ip_cap";
    return { allowed: false, reason, lockSeconds: ttl > 0 ? ttl : cooldown };
  } catch (error) {
    LogServerError({ error, type: "redis otpRateLimit failed" }, "/");
    return { allowed: true, reason: "error", lockSeconds: 0 };
  }
}


export async function flushOtpLimitsAction() {

  try {
    if (!redis) {
      return { success: false, message: "" };
    }

    let cursor = "0";
    let deletedCount = 0;

    do {
      const [nextCursor, keys] = await redis.scan(cursor, "MATCH", "otp:*", "COUNT", 100);
      cursor = nextCursor;

      if (keys.length > 0) {
        // حذف المفاتيح التي تم العثور عليها في هذه الدورة
        await redis.del(...keys);
        deletedCount += keys.length;
      }
    } while (cursor !== "0");


    if (deletedCount === 0) {
      return { success: true, message: "" };
    }

    return {
      success: true,
    };

  } catch (error) {
    LogServerError({ scenario: "clearing the OTP keys failed", error });
    return { success: false,};
  }
}
