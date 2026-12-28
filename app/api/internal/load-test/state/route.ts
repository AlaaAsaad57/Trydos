import { NextRequest, NextResponse } from "next/server";
import { getRoomState } from "utils/loadTest/roomStore";

export async function GET(request: NextRequest) {
  void request.url;
  const room = await getRoomState();
  return NextResponse.json(
    {
      serverTime: Date.now(),
      room,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
