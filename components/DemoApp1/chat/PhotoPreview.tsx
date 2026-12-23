"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useRef, useState } from "react";
import ReactCrop, { type PercentCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { LogError } from "utils/functions";
import { C } from "../demo1Layout";
import { Txt } from "../ui";

/** The whole picture. */
const WHOLE: PercentCrop = { unit: "%", x: 0, y: 0, width: 100, height: 100 };

/** The part of the picture inside `crop`, as a new JPEG file with the same name. */
function cut(image: HTMLImageElement, crop: PercentCrop, name: string): Promise<File> {
  const part = (percent: number, of: number) => Math.round((percent / 100) * of);
  const x = part(crop.x, image.naturalWidth);
  const y = part(crop.y, image.naturalHeight);
  const w = Math.max(1, part(crop.width, image.naturalWidth));
  const h = Math.max(1, part(crop.height, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")?.drawImage(image, x, y, w, h, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(new File([blob], name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" }))
          : reject(new Error("The canvas gave no picture")),
      "image/jpeg",
      0.92,
    ),
  );
}

/**
 * The picked photo before it goes (D-36b, no XD board): the picture, with the
 * crop frame over it at its full size, and Cancel and Send under it. The
 * shopper drags the frame's corners to send a part. A frame left as it was
 * sends the file untouched.
 */
export default function PhotoPreview({
  file,
  url,
  onCancel,
  onSend,
  t,
}: {
  file: File;
  url: string;
  onCancel: () => void;
  onSend: (file: File) => void;
  t: (key: DemoKey) => string;
}) {
  const [crop, setCrop] = useState<PercentCrop>(WHOLE);
  const picture = useRef<HTMLImageElement>(null);
  const cropped = crop.width > 0 && crop.height > 0 && (crop.width < 99.5 || crop.height < 99.5);

  const send = () => {
    if (!cropped || !picture.current?.naturalWidth) return onSend(file);
    cut(picture.current, crop, file.name).then(onSend, (error: unknown) => {
      LogError({ error, scenario: "PhotoPreview: cropping the photo failed (new chat)" });
      onSend(file);
    });
  };

  const answer = (testId: string, label: DemoKey, onClick: () => void, main: boolean) => (
    <button
      type="button"
      data-pw={testId}
      onClick={onClick}
      className="grow cursor-pointer active:opacity-60"
      style={{ height: 44, borderRadius: 12, background: main ? C.purple : C.field }}
    >
      <Txt center size={15} weight="medium" color={main ? C.white : undefined}>
        {t(label)}
      </Txt>
    </button>
  );

  return (
    <div className="flex flex-col items-center w-full" style={{ padding: "24px 20px 32px" }}>
      {/* The frame is measured from the left on every page. */}
      <div dir="ltr" data-pw="demo-chat-photo-crop" className="flex justify-center w-full">
        <ReactCrop crop={crop} onChange={(_, percent) => setCrop(percent)} keepSelection minWidth={40} minHeight={40}>
          <img ref={picture} src={url} alt="" className="block max-w-full object-contain" style={{ maxHeight: 460 }} />
        </ReactCrop>
      </div>
      <Txt center size={12} color={C.grey} mt={10}>
        {t("Drag the corners to crop")}
      </Txt>
      <div className="flex w-full" style={{ marginTop: 14, gap: 12 }}>
        {answer("demo-chat-photo-cancel", "Cancel", onCancel, false)}
        {answer("demo-chat-photo-send", "Send", send, true)}
      </div>
    </div>
  );
}
