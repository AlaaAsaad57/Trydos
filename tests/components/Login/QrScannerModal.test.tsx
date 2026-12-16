// The camera view of the phone scanner.
//
// jsQR, the library that reads the code, is 45 KB. Every page of the shop loaded
// it, because the sign-in screens sit in the navbar. It must load only when the
// scanner opens, and the scanner must still read a code.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reader = { loaded: false, fails: false, read: vi.fn() };

import { renderWithProviders, screen, waitFor } from "../../render";

const ID = "3f2b8c1e-7a4d-4e8b-9c2f-1a2b3c4d5e6f";
const stopTrack = vi.fn();
const getUserMedia = vi.fn();

beforeEach(() => {
  vi.resetModules();
  reader.loaded = false;
  reader.fails = false;
  // Registered again for every test: the stand-in runs once and is then kept.
  vi.doMock("jsqr", () => {
    reader.loaded = true;
    if (reader.fails) throw new Error("the file did not load");
    return { default: reader.read };
  });
  reader.read.mockReset().mockReturnValue({ data: `trydos://qr/web/${ID}` });
  stopTrack.mockReset();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  // jsdom has no camera, no video playback and no canvas.
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  } as any);
});

afterEach(() => {
  vi.doUnmock("jsqr");
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

async function openScanner() {
  const { default: QrScannerModal } = await import("components/Login/QrScannerModal");
  const loadedBeforeOpen = reader.loaded;
  const onDetected = vi.fn();
  await renderWithProviders(
    <QrScannerModal isRtl={false} language="en" onDetected={onDetected} onClose={vi.fn()} />,
  );
  return { loadedBeforeOpen, onDetected };
}

describe("the phone scanner's camera view", () => {
  it("loads the code reader only when the scanner opens", async () => {
    const { loadedBeforeOpen } = await openScanner();
    expect(loadedBeforeOpen, "jsQR loaded with the page, before anyone opened the scanner").toBe(false);
    await waitFor(() => expect(reader.loaded, "opening the scanner did not load jsQR").toBe(true));
  });

  it("reads a Trydos code from the camera and turns the camera off", async () => {
    const { onDetected } = await openScanner();
    await waitFor(() =>
      expect(onDetected, "the code in front of the camera was not reported").toHaveBeenCalledWith({
        kind: "web",
        requestId: ID,
      }),
    );
    expect(stopTrack, "the camera stayed on after the code was read").toHaveBeenCalled();
  });

  it("blames the camera only when the camera is refused", async () => {
    getUserMedia.mockRejectedValue(new Error("denied"));
    await openScanner();
    expect(
      await screen.findByText(/camera unavailable/i),
      "a refused camera must be explained",
    ).toBeInTheDocument();
  });

  it("says something went wrong, and turns the camera off, when the reader does not load", async () => {
    reader.fails = true;
    await openScanner();
    expect(
      await screen.findByText(/something went wrong/i),
      "a reader that did not load must not look like a working scanner",
    ).toBeInTheDocument();
    expect(stopTrack, "the camera stayed on although nothing can read the code").toHaveBeenCalled();
  });
});
