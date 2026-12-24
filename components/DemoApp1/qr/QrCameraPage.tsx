"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type jsQR from "jsqr";
import { parseQrPayload, type ScannedQr } from "services/qrLogin";
import { LogError } from "utils/functions";
import { C, SAFE_BOTTOM, SAFE_TOP, WINDOW_COVER, lineBox } from "../demo1Layout";
import { Layer } from "../ui";
import { CloseIcon } from "../chat/chatIcons";

const PAGE = "#000000";

/** The square the code is held in. Its four corner marks are 30 long, 3 wide, with a 10 px corner. */
const AIM = 240;

/** How long the green corners show before the next step, in ms. */
const HIT_MS = 180;

/** The four corner marks, in the square's own px. */
const CORNERS = [
  "M1.5 30V11.5a10 10 0 0 1 10-10H30",
  "M210 1.5h18.5a10 10 0 0 1 10 10V30",
  "M238.5 210v18.5a10 10 0 0 1-10 10H210",
  "M30 238.5H11.5a10 10 0 0 1-10-10V210",
] as const;

/**
 * The camera that reads a Trydos QR code (item 8.10; the file has no board
 * for it). It is the chat camera's page (CameraSheet, D-36b): a black page
 * with the camera over it and the close mark at the top. Here the page has no
 * shutter: four corner marks show where to hold the code, and the first
 * Trydos code the camera sees is taken. Any other code is passed over.
 *
 * The reader (jsQR, 45 KB) loads only when this page opens, together with the
 * camera, so neither waits for the other.
 *
 * `link`: a word under the camera, for another way (the signed-in profile:
 * "Sign in on your phone" shows this device's own code).
 */
export default function QrCameraPage({
  onDetected,
  onClose,
  t,
  z = 55,
  link,
}: {
  /** A Trydos QR link was read. */
  onDetected: (qr: ScannedQr) => void;
  onClose: () => void;
  t: (key: string) => string;
  /** The layer's z. The login page is over every layer, so it gives a higher one. */
  z?: number;
  link?: { label: string; onPress: () => void; testId: string };
}) {
  const view = useRef<HTMLVideoElement>(null);
  const detected = useRef(onDetected);
  const [ready, setReady] = useState(false);
  const [hit, setHit] = useState(false);
  /** An English key: why the camera cannot read. */
  const [fault, setFault] = useState("");

  useEffect(() => {
    detected.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let gone = false;
    let stream: MediaStream | null = null;
    let frame = 0;
    let after: ReturnType<typeof setTimeout> | undefined;
    let read: typeof jsQR | null = null;
    const canvas = document.createElement("canvas");

    const stop = () => {
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
    };

    const look = () => {
      const video = view.current;
      const draw = canvas.getContext("2d", { willReadFrequently: true });
      if (!video || !draw || !read || video.readyState !== video.HAVE_ENOUGH_DATA || !video.videoWidth) {
        frame = requestAnimationFrame(look);
        return;
      }
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      draw.drawImage(video, 0, 0);
      const picture = draw.getImageData(0, 0, canvas.width, canvas.height);
      const found = read(picture.data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
      const qr = found ? parseQrPayload(found.data) : null;
      if (!qr) {
        frame = requestAnimationFrame(look);
        return;
      }
      // The camera's light goes off at once; the green corners show for a moment.
      stop();
      setHit(true);
      after = setTimeout(() => detected.current(qr), HIT_MS);
    };

    (async () => {
      // Both start together, so the reader does not wait for the camera.
      const reader = import("jsqr").catch(() => null);
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        // Closed while the browser was asking: the camera's light must go off.
        if (gone) return opened.getTracks().forEach((track) => track.stop());
        stream = opened;
        if (view.current) {
          view.current.srcObject = opened;
          await view.current.play();
        }
      } catch (error) {
        if (gone) return;
        // Not allowed is the shopper's choice, not a fault to report.
        if ((error as Error)?.name !== "NotAllowedError")
          LogError({ error, scenario: "QrCameraPage: the camera did not open (QR login)" });
        setFault("Camera unavailable — allow camera access to scan");
        return;
      }
      const loaded = await reader;
      if (gone) return;
      if (!loaded) {
        stop();
        setFault("Something went wrong");
        return;
      }
      read = loaded.default;
      setReady(true);
      frame = requestAnimationFrame(look);
    })();

    return () => {
      gone = true;
      clearTimeout(after);
      stop();
    };
  }, []);

  const markColor = hit ? C.safeGreen : C.white;
  return (
    <Layer z={z} tint={PAGE}>
      <div style={{ ...WINDOW_COVER, background: PAGE }} />
      <motion.div
        data-pw="qr-camera-page"
        role="dialog"
        aria-modal="true"
        aria-label={t("Scan to sign in")}
        className="absolute inset-0 flex flex-col"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
      >
        <div className="flex items-center shrink-0" style={{ paddingTop: SAFE_TOP, paddingInline: 8, height: 50 }}>
          <button
            type="button"
            data-pw="qr-scanner-close"
            aria-label={t("Close")}
            onClick={onClose}
            className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60"
            style={{ width: 44, height: 44 }}
          >
            <CloseIcon size={22} color={C.white} />
          </button>
        </div>

        <div className="relative grow min-h-0 overflow-hidden" style={{ borderRadius: 12 }}>
          <video
            ref={view}
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
            style={{ opacity: ready || hit ? 1 : 0, transition: "opacity 0.2s" }}
          />

          {/* The title and the line under it, over the camera's top. */}
          <div className="absolute inset-x-0 top-0 flex flex-col items-center" style={{ paddingTop: 24, paddingInline: 30 }}>
            <h2
              className="m-0 text-center font-bold"
              style={{ fontSize: 18, lineHeight: `${lineBox(18)}px`, color: C.white }}
            >
              {t("Scan to sign in")}
            </h2>
            <p
              className="text-center font-normal"
              style={{ margin: "8px 0 0", fontSize: 13, lineHeight: `${lineBox(13)}px`, color: C.white, opacity: 0.8 }}
            >
              {t("Point at the QR on your other screen")}
            </p>
          </div>

          {/* Where to hold the code. */}
          <svg
            aria-hidden="true"
            data-pw="qr-aim"
            data-hit={hit ? "true" : undefined}
            viewBox={`0 0 ${AIM} ${AIM}`}
            width={AIM}
            height={AIM}
            fill="none"
            stroke={markColor}
            strokeWidth={3}
            strokeLinecap="round"
            className="absolute"
            style={{ left: "50%", top: "50%", marginLeft: -AIM / 2, marginTop: -AIM / 2, transition: "stroke 0.15s" }}
          >
            {CORNERS.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>

          {fault && (
            <p
              data-pw="qr-camera-fault"
              className="absolute m-0 text-center font-normal"
              style={{
                insetInline: 24,
                bottom: 24,
                padding: "12px 16px",
                borderRadius: 15,
                background: "rgba(29, 29, 29, 0.7)",
                color: C.white,
                fontSize: 13,
                lineHeight: `${lineBox(13)}px`,
              }}
            >
              {t(fault)}
            </p>
          )}
        </div>

        <div
          className="flex items-center justify-center shrink-0"
          style={{ minHeight: 64, marginBottom: `calc(12px + ${SAFE_BOTTOM})` }}
        >
          {link && (
            <button
              type="button"
              data-pw={link.testId}
              onClick={link.onPress}
              className="cursor-pointer font-medium bg-transparent active:opacity-60"
              style={{ padding: "8px 16px", color: C.white, fontSize: 14, lineHeight: `${lineBox(14)}px` }}
            >
              {link.label}
            </button>
          )}
        </div>
      </motion.div>
    </Layer>
  );
}
