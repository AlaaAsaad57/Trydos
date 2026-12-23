"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import { AnimatePresence, motion } from "framer-motion";
import React, { useEffect, useRef, useState } from "react";
import { LogError } from "utils/functions";
import { C, SAFE_BOTTOM, SAFE_TOP, WINDOW_COVER } from "../demo1Layout";
import { Layer, Txt } from "../ui";
import { CloseIcon } from "./chatIcons";
import { CHAT } from "./chatTheme";
import { clock } from "./messages";

const PAGE = "#000000";

/** The video types a browser may record, the one every browser plays first. */
const VIDEO_TYPES = ["video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];

/** The camera and, for a video, the microphone; the camera alone when there is no microphone. */
async function openCamera(front: boolean, sound: boolean): Promise<MediaStream> {
  const video = { facingMode: front ? "user" : "environment", width: { ideal: 1280 }, height: { ideal: 720 } };
  if (!sound) return navigator.mediaDevices.getUserMedia({ video });
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: true });
  } catch {
    return navigator.mediaDevices.getUserMedia({ video });
  }
}

/**
 * The camera inside the chat (D-36b, no XD board): the call page's black page
 * with the camera over it. "Photo | Video" sits over the round shutter, the
 * switch to the other camera at its end. A photo goes to the photo preview;
 * a video is sent when the shutter stops it.
 *
 * `onFailed` runs when there is no camera or no permission: the composer then
 * opens the phone's own camera or the file window, as before.
 */
export default function CameraSheet({
  open,
  onClose,
  onPhoto,
  onVideo,
  onFailed,
  t,
}: {
  open: boolean;
  onClose: () => void;
  onPhoto: (file: File) => void;
  onVideo: (file: File, seconds: number) => void;
  onFailed: () => void;
  t: (key: DemoKey) => string;
}) {
  return (
    <AnimatePresence>
      {open && <Camera key="camera" onClose={onClose} onPhoto={onPhoto} onVideo={onVideo} onFailed={onFailed} t={t} />}
    </AnimatePresence>
  );
}

function Camera({
  onClose,
  onPhoto,
  onVideo,
  onFailed,
  t,
}: {
  onClose: () => void;
  onPhoto: (file: File) => void;
  onVideo: (file: File, seconds: number) => void;
  onFailed: () => void;
  t: (key: DemoKey) => string;
}) {
  const [mode, setMode] = useState<"photo" | "video">("photo");
  const [front, setFront] = useState(false);
  const [ready, setReady] = useState(false);
  /** When the recording started, in ms; null while none runs. */
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const view = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const failed = useRef(onFailed);

  // The camera runs while the page is up, and starts again for the other
  // camera or for the sound of a video.
  useEffect(() => {
    let gone = false;
    setReady(false);
    openCamera(front, mode === "video").then(
      (opened) => {
        if (gone) return opened.getTracks().forEach((track) => track.stop());
        stream.current = opened;
        if (view.current) view.current.srcObject = opened;
        setReady(true);
      },
      (error: unknown) => {
        if (gone) return;
        // Not allowed is the shopper's choice, not a fault to report.
        if ((error as Error)?.name !== "NotAllowedError")
          LogError({ error, scenario: "CameraSheet: the camera did not open (new chat)" });
        failed.current();
      },
    );
    return () => {
      gone = true;
      const running = recorder.current;
      recorder.current = null;
      if (running && running.state !== "inactive") {
        running.onstop = null;
        running.stop();
      }
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
    };
  }, [front, mode]);

  useEffect(() => {
    if (since === null) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [since]);

  const shoot = () => {
    const v = view.current;
    if (!v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const draw = canvas.getContext("2d");
    if (!draw) return;
    // The front camera is shown as a mirror, so the photo is one too.
    if (front) {
      draw.translate(canvas.width, 0);
      draw.scale(-1, 1);
    }
    draw.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => blob && onPhoto(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" })),
      "image/jpeg",
      0.92,
    );
  };

  const record = () => {
    if (recorder.current) return recorder.current.stop();
    if (!stream.current || typeof MediaRecorder === "undefined") return;
    const type = VIDEO_TYPES.find((v) => MediaRecorder.isTypeSupported?.(v));
    const chunks: Blob[] = [];
    const started = Date.now();
    const r = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    r.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    r.onstop = () => {
      recorder.current = null;
      setSince(null);
      const mime = (r.mimeType || type || "video/webm").split(";")[0];
      if (chunks.length)
        onVideo(
          new File(chunks, `camera-${started}.${mime.includes("mp4") ? "mp4" : "webm"}`, { type: mime }),
          Math.max(1, Math.round((Date.now() - started) / 1000)),
        );
    };
    recorder.current = r;
    r.start();
    setSince(started);
    setNow(started);
  };

  const recording = since !== null;
  return (
    <Layer z={55} tint={PAGE}>
      <motion.div
        style={{ ...WINDOW_COVER, background: PAGE }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      />
      <motion.div
        data-pw="demo-chat-camera-page"
        role="dialog"
        aria-modal="true"
        aria-label={t("Camera")}
        className="absolute inset-0 flex flex-col"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      >
        <div className="flex items-center shrink-0" style={{ paddingTop: SAFE_TOP, paddingInline: 8, height: 50 }}>
          <button
            type="button"
            data-pw="demo-chat-camera-close"
            aria-label={t("Close")}
            onClick={onClose}
            className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60"
            style={{ width: 44, height: 44 }}
          >
            <CloseIcon size={22} color={C.white} />
          </button>
          {recording && (
            <Txt size={14} color={CHAT.red} className="ms-auto" data-pw="demo-chat-camera-clock" style={{ marginInlineEnd: 12 }}>
              {clock(Math.max(0, (now - since) / 1000))}
            </Txt>
          )}
        </div>
        <div className="relative grow min-h-0 overflow-hidden" style={{ borderRadius: 12 }}>
          <video
            ref={view}
            autoPlay
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover"
            style={{ transform: front ? "scaleX(-1)" : undefined, opacity: ready ? 1 : 0, transition: "opacity 0.2s" }}
          />
        </div>
        <div className="flex justify-center shrink-0" style={{ marginTop: 14, gap: 24, opacity: recording ? 0 : 1 }}>
          {(["photo", "video"] as const).map((m) => (
            <button
              key={m}
              type="button"
              data-pw={`demo-chat-camera-mode-${m}`}
              aria-pressed={mode === m}
              disabled={recording}
              onClick={() => setMode(m)}
              className="cursor-pointer"
              style={{ padding: "4px 8px" }}
            >
              <Txt size={14} weight="medium" color={mode === m ? C.white : C.grey}>
                {t(m === "photo" ? "Photo" : "Video")}
              </Txt>
            </button>
          ))}
        </div>
        <div
          className="flex items-center shrink-0"
          style={{ height: 96, paddingInline: 28, marginBottom: `calc(12px + ${SAFE_BOTTOM})` }}
        >
          <span className="shrink-0" style={{ width: 44 }} />
          <motion.button
            type="button"
            data-pw="demo-chat-camera-shutter"
            data-recording={recording ? "true" : undefined}
            aria-label={t(mode === "photo" ? "Take Photo" : recording ? "Stop" : "Record")}
            disabled={!ready}
            onClick={mode === "photo" ? shoot : record}
            whileTap={{ scale: 0.92 }}
            className="flex items-center justify-center shrink-0 mx-auto cursor-pointer disabled:opacity-40"
            style={{ width: 72, height: 72, borderRadius: 36, border: `4px solid ${C.white}` }}
          >
            <motion.span
              className="block"
              animate={{ width: recording ? 26 : 54, height: recording ? 26 : 54, borderRadius: recording ? 6 : 27 }}
              transition={{ duration: 0.18 }}
              style={{ background: mode === "photo" ? C.white : CHAT.red }}
            />
          </motion.button>
          <button
            type="button"
            data-pw="demo-chat-camera-flip"
            aria-label={t("Switch camera")}
            disabled={recording}
            onClick={() => setFront((f) => !f)}
            className="flex items-center justify-center shrink-0 cursor-pointer active:opacity-60 disabled:opacity-0"
            style={{ width: 44, height: 44 }}
          >
            <svg viewBox="0 0 24 24" width={26} height={26} fill="none" stroke={C.white} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4.5 12a7.5 7.5 0 0 1 13-5.1L20 9.5M20 5v4.5h-4.5M19.5 12a7.5 7.5 0 0 1-13 5.1L4 14.5M4 19v-4.5h4.5" />
            </svg>
          </button>
        </div>
      </motion.div>
    </Layer>
  );
}
