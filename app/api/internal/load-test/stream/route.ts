import { NextRequest } from "next/server";
import {
  getRoomState,
  registerParticipantStream,
  subscribeToRoom,
} from "utils/loadTest/roomStore";

export async function GET(request: NextRequest) {
  const participantId = (
    request.nextUrl.searchParams.get("participantId") || ""
  ).trim();

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let releasePresence: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closed = false;

  const initialRoom = await getRoomState();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const sendEvent = (eventName: string, payload: unknown) => {
        if (closed) return;
        try {
          const chunk = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
          clearInterval(heartbeat);
          heartbeat = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
        if (releasePresence) {
          releasePresence();
          releasePresence = null;
        }
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      if (participantId) {
        releasePresence = registerParticipantStream(participantId);
      }

      // Initial snapshot + server clock for millisecond countdown sync
      sendEvent("state", {
        serverTime: Date.now(),
        room: initialRoom,
      });

      unsubscribe = subscribeToRoom((room) => {
        sendEvent("state", {
          serverTime: Date.now(),
          room,
        });
      });

      // Keepalive comment every 15s for nginx / Cloudflare idle timeouts
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
        } catch {
          cleanup();
        }
      }, 15_000);

      request.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      if (unsubscribe) unsubscribe();
      if (releasePresence) releasePresence();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
