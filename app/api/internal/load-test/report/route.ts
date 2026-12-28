import { NextRequest, NextResponse } from "next/server";
import { reportParticipantStep } from "utils/loadTest/roomStore";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const participantId = String(body?.participantId || "").trim();
    const runId = String(body?.runId || "").trim();

    if (!participantId || !runId) {
      return NextResponse.json(
        { ok: false, error: "participantId and runId are required" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const room = await reportParticipantStep({
      participantId,
      runId,
      stepId: body?.stepId,
      stepResult: body?.stepResult,
      product: body?.product,
      participantStatus: body?.participantStatus,
      totalDurationMs: body?.totalDurationMs,
    });

    return NextResponse.json(
      { ok: true, serverTime: Date.now(), room },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Report failed",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
