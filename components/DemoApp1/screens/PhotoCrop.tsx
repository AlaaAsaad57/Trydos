"use client";

import React, { useEffect, useRef, useState } from "react";
import AvatarEditor from "react-avatar-editor";
import { C, lineBox } from "../demo1Layout";

/** The longest side of a saved profile photo: sharp in the 350 px box on every screen. */
const MAX_SIDE = 1080;

/** Gives the cut photo as a file, or null when this browser cannot read the picture. */
export type CropPhoto = () => Promise<File | null>;

/**
 * The picked photo in the 350 px box: a drag moves it, the bar zooms it. The
 * file has no board for this step; it stays inside the box of `Home Page – 14`.
 */
export default function PhotoCrop({
  photo,
  crop,
  zoomLabel,
  onReady,
}: {
  photo: string;
  /** Filled with the function that cuts the photo as it lies now. */
  crop: React.RefObject<CropPhoto | null>;
  zoomLabel: string;
  /**
   * The photo can be cut now: the picture is drawn in the box, or this browser
   * cannot read it (then the picked file is sent as it is). Before this, a
   * save would send the whole photo with no cut.
   */
  onReady?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const editor = useRef<AvatarEditor>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (el) setSize({ w: el.clientWidth, h: el.clientHeight });
  }, []);
  useEffect(() => {
    crop.current = async () => {
      if (failed || !editor.current) return null;
      const full = editor.current.getImage();
      const scale = Math.min(1, MAX_SIDE / Math.max(full.width, full.height));
      const out = document.createElement("canvas");
      out.width = Math.round(full.width * scale);
      out.height = Math.round(full.height * scale);
      out.getContext("2d")?.drawImage(full, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob | null>((done) => out.toBlob(done, "image/jpeg", 0.9));
      return blob && new File([blob], "photo.jpg", { type: "image/jpeg" });
    };
    return () => {
      crop.current = null;
    };
  }, [failed]);
  useEffect(() => {
    if (failed) onReady?.();
  }, [failed]);
  return (
    <div ref={box} data-pw="demo-photo-crop" className="absolute inset-0 overflow-hidden" style={{ background: C.card }}>
      {failed ? (
        <img src={photo} alt="" className="block w-full h-full object-cover" />
      ) : (
        size && (
          <AvatarEditor
            ref={editor}
            image={photo}
            width={size.w}
            height={size.h}
            border={0}
            scale={zoom}
            onImageReady={() => onReady?.()}
            onLoadFailure={() => setFailed(true)}
            style={{ width: size.w, height: size.h, cursor: "grab", touchAction: "none" }}
          />
        )
      )}
      {!failed && (
        <label
          className="absolute flex items-center font-medium"
          style={{ left: 40, right: 40, bottom: 16, height: 30, gap: 10, paddingInline: 14, borderRadius: 15, background: "rgba(255,255,255,0.9)", color: C.ink, fontSize: 11, lineHeight: `${lineBox(11)}px` }}
        >
          {zoomLabel}
          <input
            type="range"
            data-pw="demo-photo-zoom"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="grow min-w-0 cursor-pointer"
            style={{ accentColor: C.purple }}
          />
        </label>
      )}
    </div>
  );
}
