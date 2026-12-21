import "server-only";

import { isValidLatitude, isValidLongitude } from "@/lib/geo";

export interface RoadRouteResult {
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
}

interface CacheEntry {
  expiresAt: number;
  value: RoadRouteResult;
}

const CACHE_TTL_MS = 25_000;
const cache = new Map<string, CacheEntry>();

function roundCoord(value: number): string {
  return value.toFixed(4);
}

function cacheKey(fromLat: number, fromLng: number, toLat: number, toLng: number): string {
  return `${roundCoord(fromLat)},${roundCoord(fromLng)}>${roundCoord(toLat)},${roundCoord(toLng)}`;
}

function straightRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): RoadRouteResult {
  return {
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    distanceM: 0,
    durationS: 0,
  };
}

export async function fetchRoadRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<RoadRouteResult> {
  if (
    !isValidLatitude(fromLat) ||
    !isValidLongitude(fromLng) ||
    !isValidLatitude(toLat) ||
    !isValidLongitude(toLng)
  ) {
    return straightRoute(fromLat, fromLng, toLat, toLng);
  }

  const key = cacheKey(fromLat, fromLng, toLat, toLng);
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const fallback = straightRoute(fromLat, fromLng, toLat, toLng);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${fromLng},${fromLat};${toLng},${toLat}` +
      `?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return fallback;
    }
    const body = (await response.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: unknown };
      }>;
    };
    const route = body.routes?.[0];
    const raw = route?.geometry?.coordinates;
    if (!Array.isArray(raw) || raw.length < 2) {
      return fallback;
    }
    const coordinates = raw.flatMap((pair) => {
      if (!Array.isArray(pair) || pair.length < 2) {
        return [];
      }
      const lng = pair[0];
      const lat = pair[1];
      if (typeof lat !== "number" || typeof lng !== "number") {
        return [];
      }
      if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
        return [];
      }
      return [[lat, lng] as [number, number]];
    });
    if (coordinates.length < 2) {
      return fallback;
    }
    const value: RoadRouteResult = {
      coordinates,
      distanceM: typeof route?.distance === "number" ? route.distance : 0,
      durationS: typeof route?.duration === "number" ? route.duration : 0,
    };
    cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
    return value;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeoutId);
  }
}
