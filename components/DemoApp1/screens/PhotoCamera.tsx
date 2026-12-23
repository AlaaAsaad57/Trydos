"use client";

import React, { useEffect, useRef, useState } from "react";
import { Skeleton } from "components/Server/Skeleton";
import { C } from "../demo1Layout";

/** A computer's file picker has no camera: there, the live camera shows in the photo box. A phone opens its own. */
export const usesLiveCamera = () =>
  typeof navigator !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia) &&
  window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches === true;

/** The live camera in the 350 px box, with a round button that takes the photo. */
export default function PhotoCamera({
  onPhoto,
  onFail,
  label,
}: {
  onPhoto: (file: File) => void;
  /** No camera, or the shopper said no. */
  onFail: (error: unknown) => void;
  label: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let left = false;
    let stream: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user" } })
      .then(async (opened) => {
        // Closed while the browser was asking: the camera's light must go off.
        if (left) return opened.getTracks().forEach((track) => track.stop());
        stream = opened;
        if (!video.current) return;
        video.current.srcObject = opened;
        await video.current.play();
        if (!left) setReady(true);
      })
      .catch((error) => {
        if (!left) onFail(error);
      });
    return () => {
      left = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  const take = () => {
    const el = video.current;
    if (!el?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    canvas.getContext("2d")?.drawImage(el, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) onPhoto(new File([blob], "photo.jpg", { type: "image/jpeg" }));
      else onFail(new Error("the camera's picture could not be read"));
    }, "image/jpeg");
  };
  return (
    <div data-pw="demo-photo-camera" className="absolute inset-0 overflow-hidden" style={{ borderRadius: 30 }}>
      <video ref={video} muted playsInline className="block w-full h-full object-cover" />
      {!ready && (
        <span className="absolute inset-0">
          <Skeleton height={350} borderRadius={30} />
        </span>
      )}
      {ready && (
        <button
          type="button"
          aria-label={label}
          data-pw="demo-photo-shutter"
          onClick={take}
          className="absolute cursor-pointer active:opacity-70"
          style={{ left: "50%", marginLeft: -25, bottom: 16, width: 50, height: 50, borderRadius: 25, background: C.white, border: `4px solid ${C.line}` }}
        />
      )}
    </div>
  );
}
