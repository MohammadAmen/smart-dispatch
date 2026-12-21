export interface PreciseLocationFix {
  latitude: number;
  longitude: number;
  accuracy: number | null;
}

export type PreciseLocationErrorCode = "unavailable" | "denied" | "timeout";

export class PreciseLocationError extends Error {
  readonly code: PreciseLocationErrorCode;

  constructor(code: PreciseLocationErrorCode) {
    super(code);
    this.name = "PreciseLocationError";
    this.code = code;
  }
}

interface ReadPreciseLocationOptions {
  targetAccuracyM?: number;
  maxWaitMs?: number;
  signal?: AbortSignal;
  onProgress?: (fix: PreciseLocationFix) => void;
}

function asAccuracy(value: number): number | null {
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function betterFix(current: PreciseLocationFix | null, next: PreciseLocationFix): PreciseLocationFix {
  if (!current) {
    return next;
  }
  const currentAccuracy = current.accuracy ?? Number.POSITIVE_INFINITY;
  const nextAccuracy = next.accuracy ?? Number.POSITIVE_INFINITY;
  return nextAccuracy <= currentAccuracy ? next : current;
}

export function readPreciseLocation(
  options: ReadPreciseLocationOptions = {},
): Promise<PreciseLocationFix> {
  const targetAccuracyM = options.targetAccuracyM ?? 25;
  const maxWaitMs = options.maxWaitMs ?? 16_000;

  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new PreciseLocationError("unavailable"));
      return;
    }

    let settled = false;
    let watchId: number | null = null;
    let best: PreciseLocationFix | null = null;
    let waitTimer = 0;

    const finish = (result: PreciseLocationFix | PreciseLocationError): void => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(waitTimer);
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      options.signal?.removeEventListener("abort", onAbort);
      if (result instanceof PreciseLocationError) {
        reject(result);
        return;
      }
      resolve(result);
    };

    const onAbort = (): void => {
      finish(best ?? new PreciseLocationError("timeout"));
    };

    if (options.signal?.aborted) {
      finish(new PreciseLocationError("timeout"));
      return;
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });

    waitTimer = window.setTimeout(() => {
      finish(best ?? new PreciseLocationError("timeout"));
    }, maxWaitMs);

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const next: PreciseLocationFix = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: asAccuracy(position.coords.accuracy),
        };
        best = betterFix(best, next);
        options.onProgress?.(best);
        if (best.accuracy != null && best.accuracy <= targetAccuracyM) {
          finish(best);
        }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          finish(new PreciseLocationError("denied"));
          return;
        }
        if (best) {
          finish(best);
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: maxWaitMs,
      },
    );
  });
}

export async function reverseGeocodeLabel(latitude: number, longitude: number): Promise<string | null> {
  try {
    const response = await fetch(
      `/api/menu/geocode?lat=${encodeURIComponent(String(latitude))}&lng=${encodeURIComponent(String(longitude))}`,
      { cache: "no-store" },
    );
    const body = (await response.json()) as { ok?: boolean; label?: string | null };
    return typeof body.label === "string" && body.label.trim() ? body.label.trim() : null;
  } catch {
    return null;
  }
}
