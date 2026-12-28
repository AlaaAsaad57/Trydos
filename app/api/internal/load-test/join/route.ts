import { NextRequest, NextResponse } from "next/server";
import { isAllowlistedTestPhone } from "utils/server/otpAllowlist";
import {
  disconnectParticipant,
  removeParticipant,
  upsertParticipant,
} from "utils/loadTest/roomStore";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = body?.action || "join";
    const id = String(body?.participantId || "").trim();

    if (!id) {
      return NextResponse.json(
        { ok: false, error: "participantId مطلوب" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (action === "leave") {
      const room = await removeParticipant(id);
      return NextResponse.json(
        { ok: true, serverTime: Date.now(), room },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (action === "disconnect") {
      const room = await disconnectParticipant(id);
      return NextResponse.json(
        { ok: true, serverTime: Date.now(), room },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    const name = String(body?.name || "").trim();
    const phone = String(body?.phone || "").trim();
    const locale = String(body?.locale || "sy-en").trim();
    const ready = Boolean(body?.ready);

    if (!name) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال الاسم" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const digits = phone.replace(/[^0-9]/g, "");
    if (digits.length < 6 || digits.length > 15) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال رقم هاتف صحيح (مع الرمز الدولي)" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const otpAllowlisted = isAllowlistedTestPhone(phone);
    const room = await upsertParticipant({
      id,
      name,
      phone,
      locale,
      ready,
      otpAllowlisted,
    });

    return NextResponse.json(
      {
        ok: true,
        otpAllowlisted,
        serverTime: Date.now(),
        room,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to join room",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
