"use client";

import React from "react";
import { C, WINDOW_COVER } from "../demo1Layout";
import { DIMMED, Layer } from "../ui";

/**
 * What shows while the QR screens' code loads (QrLinkFlow, on the first tap
 * only): the dimmed page they open over. A sheet's own first frame is this
 * dimmed page, and the camera's page is dark too, so nothing jumps when the
 * real screen takes its place.
 */
export default function QrLinkLoader({ z }: { z?: number }) {
  return (
    <Layer z={z} tint={DIMMED}>
      <div data-pw="qr-link-loading" style={{ ...WINDOW_COVER, background: C.backdrop }} />
    </Layer>
  );
}
