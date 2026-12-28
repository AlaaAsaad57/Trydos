import { NextRequest, NextResponse } from "next/server";
import { getRoomState } from "utils/loadTest/roomStore";
import { sampleServerMetrics } from "utils/loadTest/serverMetrics";

export async function GET(request: NextRequest) {
  void request.url;
  try {
    const room = await getRoomState();
    const recordPeak =
      room.status === "countdown" || room.status === "running";
    const sampled = await sampleServerMetrics({ recordPeak });

    return NextResponse.json(
      {
        ok: true,
        serverTime: Date.now(),
        current: sampled.current,
        timeline: sampled.timeline,
        telemetry: sampled.telemetry ?? room.telemetry ?? null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Failed to sample metrics",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
