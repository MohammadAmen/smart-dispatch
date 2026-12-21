"use client";

import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { DeliveryLiveMapHost } from "@/components/map/delivery-live-map-host";
import { useLocale } from "@/components/providers/locale-provider";
import type { LatLngTuple } from "@/lib/live-map";

interface LiveTrackPayload {
  status: string;
  addressText: string;
  deliveryLat: number;
  deliveryLng: number;
  driverLat: number | null;
  driverLng: number | null;
  driverName: string | null;
}

const LIVE_POLL_MS = 3000;

export function OrderLiveTrackSheet({
  token,
  orderNumber,
  onClose,
}: {
  token: string;
  orderNumber: string;
  onClose: () => void;
}): ReactNode {
  const { t } = useLocale();
  const [mounted, setMounted] = useState(false);
  const [live, setLive] = useState<LiveTrackPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const load = async (): Promise<void> => {
      try {
        const response = await fetch(`/api/menu/orders/live?token=${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        const body = (await response.json()) as { ok?: boolean; live?: LiveTrackPayload };
        if (cancelled) {
          return;
        }
        if (!body.ok || !body.live) {
          setError(t("map.trackUnavailable"));
          return;
        }
        setError(null);
        setLive(body.live);
      } catch {
        if (!cancelled) {
          setError(t("map.trackUnavailable"));
        }
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, LIVE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [t, token]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (!mounted) {
    return null;
  }

  const destination: LatLngTuple | null =
    live && Number.isFinite(live.deliveryLat) && Number.isFinite(live.deliveryLng)
      ? [live.deliveryLat, live.deliveryLng]
      : null;
  const driver: LatLngTuple | null =
    live?.driverLat != null && live.driverLng != null ? [live.driverLat, live.driverLng] : null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-950/55 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
      <div className="mx-auto flex h-full w-full max-w-lg flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-2xl dark:bg-slate-950">
        <header className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-amber-700 uppercase">{t("map.liveTrack")}</p>
            <h2 className="truncate font-heading text-lg font-bold text-slate-900 dark:text-slate-50">
              {orderNumber}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex size-10 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700"
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 px-3 pb-3">
          {destination ? (
            <DeliveryLiveMapHost
              driver={driver}
              destination={destination}
              routeTarget={destination}
              title={live?.driverName || t("menu.courierCard")}
              subtitle={live?.addressText}
              heightClass="h-full min-h-[22rem]"
              className="flex h-full flex-col"
            />
          ) : (
            <p className="px-2 py-8 text-center text-sm text-slate-500">
              {error ?? t("map.loading")}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
