// @vitest-environment node
//
// One picture -> one vector from the embedding model (Gemini). Every setting
// must match the backend job that wrote the catalogue vectors, or the
// comparison is random. The call itself is replaced here.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EmbeddingError,
  embedImage,
  embedSearchText,
  SEARCH_QUERY_PREFIX,
  toUnitLength,
} from "utils/server/imageEmbedding";

const fetchMock = vi.fn();
const picture = Buffer.from([1, 2, 3]);

const modelSends = (values: unknown, status = 200) =>
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify(status === 200 ? { embedding: { values } } : values), { status }),
  );
const sent = () => ({ url: fetchMock.mock.calls[0][0] as string, init: fetchMock.mock.calls[0][1], body: JSON.parse(fetchMock.mock.calls[0][1].body) });
const failure = async () => {
  try {
    await embedImage(picture, "image/jpeg");
  } catch (e) {
    return e as EmbeddingError;
  }
  throw new Error("embedImage did not fail");
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("GEMINI_EMBEDDING_API_KEY", "embed-key");
  vi.stubEnv("GEMINI_API_KEY", "shared-key");
  modelSends(Array.from({ length: 768 }, () => 2));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("embedImage", () => {
  it("asks the same model and size as the backend job, with one picture part and no task_type", async () => {
    await embedImage(picture, "image/jpeg");
    const { url, body } = sent();
    expect(url, "the wrong model was called").toContain("/models/gemini-embedding-2:embedContent");
    expect(body.output_dimensionality, "the size must be 768, or the model sends 3072 numbers").toBe(768);
    expect(body.content.parts, "several parts would give one combined vector").toHaveLength(1);
    expect(body.content.parts[0].inline_data, "the picture was not sent inline").toEqual({ mime_type: "image/jpeg", data: picture.toString("base64") });
    expect(body.task_type, "task_type must not be sent").toBeUndefined();
  });

  it("sends its own key in the header, never in the URL", async () => {
    await embedImage(picture, "image/jpeg");
    expect(sent().init.headers["x-goog-api-key"], "the photo search key was not used").toBe("embed-key");
    expect(sent().url, "the key is in the URL").not.toContain("key=");
  });

  it("falls back to the shared key, and refuses with no key at all", async () => {
    vi.stubEnv("GEMINI_EMBEDDING_API_KEY", "");
    await embedImage(picture, "image/jpeg");
    expect(sent().init.headers["x-goog-api-key"], "the shared key was not the fallback").toBe("shared-key");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect((await failure()).kind, "a call with no key was not refused").toBe("no-key");
  });

  it("returns a unit vector", async () => {
    const v = await embedImage(picture, "image/jpeg");
    const length = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    expect(length, "the vector is not unit length").toBeCloseTo(1, 10);
  });

  it.each([
    ["quota", 429, { error: { message: "quota" } }],
    ["invalid-image", 400, { error: { message: "Provided image is not valid." } }],
    ["refused", 400, { error: { message: "User location is not supported for the API use." } }],
    ["refused", 500, { error: { message: "boom" } }],
  ])("names a %s failure (status %s)", async (kind, status, body) => {
    modelSends(body, status);
    expect((await failure()).kind, `the ${status} answer was named wrongly`).toBe(kind);
  });

  it("refuses a vector that is not 768 numbers", async () => {
    modelSends(Array.from({ length: 3072 }, () => 1));
    expect((await failure()).kind, "a 3072-number vector was accepted").toBe("bad-vector");
    modelSends([...Array.from({ length: 767 }, () => 1), "x"]);
    expect((await failure()).kind, "a vector with a non-number was accepted").toBe("bad-vector");
  });
});

describe("embedSearchText", () => {
  it("sends the guide's search prefix before the words, as one text part with no task_type", async () => {
    await embedSearchText("فستان أحمر");
    const { url, body } = sent();
    expect(url, "the wrong model was called").toContain("/models/gemini-embedding-2:embedContent");
    expect(body.output_dimensionality, "the size must be 768").toBe(768);
    expect(body.content.parts, "the text was not sent as one text part").toEqual([
      { text: "task: search result | query: فستان أحمر" },
    ]);
    expect(SEARCH_QUERY_PREFIX, "the prefix must match the guide exactly").toBe("task: search result | query: ");
    expect(body.task_type, "task_type must not be sent").toBeUndefined();
  });

  it("refuses a bad answer the same way as a photo", async () => {
    modelSends({ error: { message: "quota" } }, 429);
    await expect(embedSearchText("red dress"), "a 429 was not refused").rejects.toMatchObject({ kind: "quota" });
  });

  describe("the second key", () => {
    const answer = (status: number) =>
      new Response(
        JSON.stringify(status === 200 ? { embedding: { values: Array.from({ length: 768 }, () => 1) } } : { error: { message: "no" } }),
        { status },
      );
    const keyOfCall = (n: number) => fetchMock.mock.calls[n][1].headers["x-goog-api-key"];

    it.each([
      ["a 429 (quota)", 429],
      ["a 403 (key blocked)", 403],
      ["a 503 (model busy)", 503],
    ])("tries the shared key after %s on the search key", async (_name, status) => {
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(status)).mockResolvedValueOnce(answer(200));
      const v = await embedSearchText("red dress");
      expect(keyOfCall(0), "the first call did not use the search key").toBe("embed-key");
      expect(keyOfCall(1), `after a ${status} the shared key was not tried`).toBe("shared-key");
      expect(v.length, "the shared key's vector was not returned").toBe(768);
    });

    it("tries the shared key after a network error on the search key", async () => {
      fetchMock.mockReset();
      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(answer(200));
      await embedSearchText("red dress");
      expect(keyOfCall(1), "after a network error the shared key was not tried").toBe("shared-key");
    });

    it("fails, so the word search runs, when both keys fail", async () => {
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(500));
      await expect(embedSearchText("red dress"), "a failure on both keys did not fail the call").rejects.toBeInstanceOf(EmbeddingError);
      expect(fetchMock.mock.calls.length > 2, "a third call was made").toBe(false);
    });

    it("reports the error that is not a 429, whichever key gave it", async () => {
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(403));
      await expect(embedSearchText("red dress"), "key 1 busy hid the real failure of key 2").rejects.toMatchObject({ kind: "refused" });

      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(403)).mockResolvedValueOnce(answer(429));
      await expect(embedSearchText("red dress"), "key 2 busy hid the real failure of key 1").rejects.toMatchObject({ kind: "refused" });

      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(429));
      await expect(embedSearchText("red dress"), "both keys busy must say busy").rejects.toMatchObject({ kind: "quota" });
    });

    it("does not try the shared key after a timeout, so the shopper does not wait twice", async () => {
      fetchMock.mockReset();
      fetchMock.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError")).mockResolvedValueOnce(answer(200));
      await expect(embedSearchText("red dress"), "a timeout did not fail the call").rejects.toMatchObject({ name: "TimeoutError" });
      expect(fetchMock.mock.calls[1], "the shared key was tried after a timeout").toBeUndefined();
    });

    it("calls only once when both env values hold the same key", async () => {
      vi.stubEnv("GEMINI_API_KEY", "embed-key");
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(200));
      await expect(embedSearchText("red dress"), "the same key was tried twice").rejects.toMatchObject({ kind: "quota" });
    });

    it("calls only once with the shared key when the search key is empty", async () => {
      vi.stubEnv("GEMINI_EMBEDDING_API_KEY", "");
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(answer(429)).mockResolvedValueOnce(answer(200));
      await expect(embedSearchText("red dress"), "the shared key was tried twice").rejects.toMatchObject({ kind: "quota" });
      expect(keyOfCall(0), "the shared key was not used when the search key is empty").toBe("shared-key");
    });
  });
});

describe("toUnitLength", () => {
  it("divides by the length, and leaves a zero vector alone", () => {
    expect(toUnitLength([3, 4]), "the vector was not divided by its length").toEqual([0.6, 0.8]);
    expect(toUnitLength([0, 0]), "a zero vector must not become NaN").toEqual([0, 0]);
  });
});
