import { NextRequest, NextResponse } from "next/server";
import {
  removeParticipant,
  resetRoom,
  startRoomRun,
} from "utils/loadTest/roomStore";
import { extractProductSlug } from "utils/loadTest/variantPicker";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = String(body?.action || "");

    if (action === "start") {
      const testMode = body?.testMode === "api" ? "api" : "full";
      const productMode = body?.productMode === "specific" ? "specific" : "auto";
      const specificProductSlug = extractProductSlug(
        String(body?.specificProductSlug || ""),
      );
      const countdownSeconds = Number(body?.countdownSeconds ?? 4);
      const startedBy = String(body?.startedBy || "المدير");

      const result = await startRoomRun({
        testMode,
        productMode,
        specificProductSlug,
        countdownSeconds,
        startedBy,
      });

      return NextResponse.json(
        {
          ok: result.ok,
          error: result.error,
          serverTime: Date.now(),
          room: result.room,
        },
        {
          status: result.statusCode ?? (result.ok ? 200 : 400),
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    if (action === "reset") {
      const room = await resetRoom(false);
      return NextResponse.json(
        { ok: true, serverTime: Date.now(), room },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (action === "clear_all") {
      const room = await resetRoom(true);
      return NextResponse.json(
        { ok: true, serverTime: Date.now(), room },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (action === "kick") {
      const participantId = String(body?.participantId || "").trim();
      if (!participantId) {
        return NextResponse.json(
          { ok: false, error: "participantId مطلوب" },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }
      const room = await removeParticipant(participantId);
      return NextResponse.json(
        { ok: true, serverTime: Date.now(), room },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { ok: false, error: "إجراء غير معروف" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Control action failed",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
