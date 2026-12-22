"use client";

import { useEffect, useState } from "react";
import { getMediaHotspotsJsonUrl } from "utils/mediaUrl";
import type { HotspotRegion, ProductImageHotspots } from "./types";

const MAX_CACHE_ENTRIES = 200;
const FETCH_TIMEOUT_MS = 6000;

interface InflightEntry {
  promise: Promise<ProductImageHotspots | null>;
  controller: AbortController;
  subscribers: number;
}

/**
 * Bounded session cache storing both found hotspot docs (200) and misses (404 -> null),
 * so revisiting a slide or opening the fullscreen modal never fires duplicate requests.
 */
const hotspotsCache = new Map<string, ProductImageHotspots | null>();
const inflightRequests = new Map<string, InflightEntry>();

function setCacheEntry(key: string, value: ProductImageHotspots | null) {
  if (hotspotsCache.has(key)) {
    hotspotsCache.delete(key);
  } else if (hotspotsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = hotspotsCache.keys().next().value;
    if (oldestKey !== undefined) hotspotsCache.delete(oldestKey);
  }
  hotspotsCache.set(key, value);
}

/** Exposed for unit tests to keep runs isolated. */
export function clearHotspotsCache() {
  hotspotsCache.clear();
  inflightRequests.clear();
}

export function getCachedHotspots(
  jsonUrl: string | null,
): ProductImageHotspots | null | undefined {
  if (!jsonUrl) return null;
  if (!hotspotsCache.has(jsonUrl)) return undefined;
  return hotspotsCache.get(jsonUrl) ?? null;
}

function parseHotspotsDoc(raw: unknown): ProductImageHotspots | null {
  if (!raw || typeof raw !== "object") return null;
  const doc = raw as Partial<ProductImageHotspots>;
  if (!Array.isArray(doc.regions) || doc.regions.length === 0) return null;
  return {
    version: doc.version,
    image: doc.image,
    languages: doc.languages,
    updatedAt: doc.updatedAt ?? null,
    regions: doc.regions,
  };
}

/**
 * Fetches a sidecar hotspot JSON with request deduplication, timeout protection,
 * and session caching (for both 200 and 404). Never throws and never hangs the UI.
 */
export function fetchHotspotsJson(
  jsonUrl: string,
  externalSignal?: AbortSignal,
): Promise<ProductImageHotspots | null> {
  if (hotspotsCache.has(jsonUrl)) {
    return Promise.resolve(hotspotsCache.get(jsonUrl) ?? null);
  }

  const existing = inflightRequests.get(jsonUrl);
  if (existing) {
    if (!externalSignal) return existing.promise;
    if (externalSignal.aborted) return Promise.resolve(null);
    existing.subscribers += 1;
    const onAbort = () => {
      existing.subscribers -= 1;
      if (existing.subscribers <= 0) {
        existing.controller.abort();
      }
    };
    externalSignal.addEventListener("abort", onAbort, { once: true });
    return existing.promise.finally(() => {
      externalSignal.removeEventListener("abort", onAbort);
    });
  }

  if (externalSignal?.aborted) {
    return Promise.resolve(null);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  const entry: InflightEntry = {
    promise: Promise.resolve(null),
    controller,
    subscribers: 1,
  };

  const onExternalAbort = () => {
    entry.subscribers -= 1;
    if (entry.subscribers <= 0) {
      controller.abort();
    }
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  const promise = (async (): Promise<ProductImageHotspots | null> => {
    try {
      const res = await fetch(jsonUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });

      if (res.status === 404) {
        setCacheEntry(jsonUrl, null);
        return null;
      }
      if (!res.ok) {
        return null;
      }

      const json = await res.json();
      const parsed = parseHotspotsDoc(json);
      setCacheEntry(jsonUrl, parsed);
      return parsed;
    } catch {
      // Aborted, offline, or malformed JSON — fail silently without caching transient errors.
      return null;
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", onExternalAbort);
      inflightRequests.delete(jsonUrl);
    }
  })();

  entry.promise = promise;
  inflightRequests.set(jsonUrl, entry);
  return promise;
}

export interface UseProductHotspotsResult {
  hotspots: ProductImageHotspots | null;
  regions: HotspotRegion[];
  hasHotspots: boolean;
  isLoading: boolean;
}

const EMPTY_REGIONS: HotspotRegion[] = [];

/**
 * Lazily fetches hotspot descriptors for the given product image ONLY when `enabled` is true.
 * Uses the shared session cache so repeated opens or swipes are instantaneous.
 */
export function useProductHotspots(
  imageInput: string | { file_path?: string | null } | null | undefined,
  enabled = true,
): UseProductHotspotsResult {
  const jsonUrl = enabled ? getMediaHotspotsJsonUrl(imageInput) : null;
  const cachedNow = jsonUrl ? getCachedHotspots(jsonUrl) : null;

  const [fetched, setFetched] = useState<{
    url: string | null;
    data: ProductImageHotspots | null;
  }>({
    url: jsonUrl,
    data: cachedNow ?? null,
  });

  useEffect(() => {
    if (!jsonUrl) return;

    const cached = getCachedHotspots(jsonUrl);
    if (cached !== undefined) {
      setFetched({ url: jsonUrl, data: cached });
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    fetchHotspotsJson(jsonUrl, controller.signal).then((doc) => {
      if (!cancelled) {
        setFetched({ url: jsonUrl, data: doc });
      }
    });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [jsonUrl]);

  if (!jsonUrl) {
    return {
      hotspots: null,
      regions: EMPTY_REGIONS,
      hasHotspots: false,
      isLoading: false,
    };
  }

  const resolvedData =
    cachedNow !== undefined
      ? cachedNow
      : fetched.url === jsonUrl
        ? fetched.data
        : null;
  const isLoading = cachedNow === undefined && fetched.url !== jsonUrl;
  const regions = resolvedData?.regions ?? EMPTY_REGIONS;

  return {
    hotspots: resolvedData,
    regions,
    hasHotspots: regions.length > 0,
    isLoading,
  };
}
