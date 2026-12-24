// A camera that sees what the test shows it.
//
// The phone scanner reads a real video stream (`components/Login/QrScannerModal.tsx`).
// A test browser has no camera, so this file replaces the one browser call that
// opens it. The stream comes from a canvas: grey at first, and a screenshot of
// the other device once the test shows one. Everything after that is the app's
// own work — the video element, the frame loop and the QR reader.
//
// **Not Chromium's own fake camera** (`--use-file-for-fake-video-capture`). It
// needs its file before the browser starts, and the QR code does not exist yet.

import type { BrowserContext, Page } from "@playwright/test";

const WIDTH = 640;
const HEIGHT = 480;

/** The part of the page this file and its script share. */
type CameraWindow = Window & {
  __showToCamera?: (pictureUrl: string) => Promise<void>;
};

/** Give every page of this context the fake camera. Call it before the first
 *  page opens. */
export const installFakeCamera = async (
  context: BrowserContext,
): Promise<void> => {
  await context.addInitScript(
    ({ width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext("2d");
      let picture: HTMLImageElement | null = null;

      const paint = () => {
        if (!pen) return;
        pen.fillStyle = picture ? "#ffffff" : "#808080";
        pen.fillRect(0, 0, width, height);
        if (!picture) return;
        // Scaled to fit, with a white edge: a QR reader needs quiet space
        // around the code.
        const scale = Math.min(
          (width * 0.85) / picture.width,
          (height * 0.85) / picture.height,
        );
        const w = picture.width * scale;
        const h = picture.height * scale;
        pen.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h);
      };

      (window as CameraWindow).__showToCamera = async (pictureUrl) => {
        const image = new Image();
        image.src = pictureUrl;
        await image.decode();
        picture = image;
        paint();
      };

      // A canvas stream sends a frame only when the canvas is painted, so it is
      // painted again and again. A camera that opens late still gets a picture.
      let painting: ReturnType<typeof setInterval> | null = null;
      const openCamera = async (): Promise<MediaStream> => {
        paint();
        painting ??= setInterval(paint, 100);
        return canvas.captureStream(10);
      };

      if (navigator.mediaDevices) {
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
          configurable: true,
          value: openCamera,
        });
      }
    },
    { width: WIDTH, height: HEIGHT },
  );
};

/** Hold a picture in front of this page's camera. */
export const showToCamera = async (
  page: Page,
  picture: Buffer,
): Promise<void> => {
  await page.evaluate(
    (url) => {
      const show = (window as CameraWindow).__showToCamera;
      if (!show) throw new Error("this page has no fake camera");
      return show(url);
    },
    `data:image/png;base64,${picture.toString("base64")}`,
  );
};
