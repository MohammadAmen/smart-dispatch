"use client";

import { LocateFixed, Maximize2, Minimize2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useDarkClass } from "@/components/map/use-dark-class";
import { useLocale } from "@/components/providers/locale-provider";
import { calculateDistance } from "@/lib/geo";
import type { LatLngTuple } from "@/lib/live-map";
import { cn } from "@/lib/utils";

const DeliveryLiveMap = dynamic(() => import("@/components/map/delivery-live-map"), {
  ssr: false,
  loading: () => <MapLoading />,
});

interface RoadRoutePayload {
  coordinates: LatLngTuple[];
  distanceM: number;
  durationS: number;
}

function MapLoading(): ReactNode {
  const { t } = useLocale();
  return (
    <div className="flex h-full items-center justify-center bg-slate-100 dark:bg-slate-900">
      <span className="sr-only">{t("map.loading")}</span>
      <span className="size-10 animate-pulse rounded-full bg-amber-400/40" />
    </div>
  );
}

function routeKey(from: LatLngTuple, to: LatLngTuple): string {
  return `${from[0].toFixed(4)},${from[1].toFixed(4)}>${to[0].toFixed(4)},${to[1].toFixed(4)}`;
}

export function DeliveryLiveMapHost({
  driver,
  destination,
  routeTarget,
  title,
  subtitle,
  className,
  heightClass = "h-56",
}: {
  driver: LatLngTuple | null;
  destination: LatLngTuple;
  routeTarget: LatLngTuple;
  title: string;
  subtitle?: string;
  className?: string;
  heightClass?: string;
}): ReactNode {
  const { t } = useLocale();
  const isDark = useDarkClass();
  const [fullscreen, setFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [route, setRoute] = useState<LatLngTuple[]>([]);
  const [etaMin, setEtaMin] = useState<number | null>(null);
  const [fitToken, setFitToken] = useState(0);
  const lastRouteKey = useMemo(
    () => (driver ? routeKey(driver, routeTarget) : ""),
    [driver, routeTarget],
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!driver) {
      setRoute([destination]);
      setEtaMin(null);
      return;
    }

    const fallback: LatLngTuple[] = [driver, routeTarget];
    setRoute(fallback);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch(
        `/api/menu/route?fromLat=${encodeURIComponent(String(driver[0]))}&fromLng=${encodeURIComponent(String(driver[1]))}&toLat=${encodeURIComponent(String(routeTarget[0]))}&toLng=${encodeURIComponent(String(routeTarget[1]))}`,
        { cache: "no-store", signal: controller.signal },
      )
        .then(async (response) => {
          const body = (await response.json()) as { ok?: boolean; route?: RoadRoutePayload };
          if (!body.ok || !body.route || !Array.isArray(body.route.coordinates)) {
            return;
          }
          const coordinates = body.route.coordinates.filter(
            (point): point is LatLngTuple =>
              Array.isArray(point) &&
              point.length >= 2 &&
              typeof point[0] === "number" &&
              typeof point[1] === "number",
          );
          if (coordinates.length >= 2) {
            setRoute(coordinates);
          }
          if (body.route.durationS > 0) {
            setEtaMin(Math.max(1, Math.round(body.route.durationS / 60)));
          }
        })
        .catch(() => undefined);
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [destination, driver, lastRouteKey, routeTarget]);

  useEffect(() => {
    if (!fullscreen) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [fullscreen]);

  const distanceKm =
    driver != null
      ? calculateDistance(driver[0], driver[1], routeTarget[0], routeTarget[1])
      : null;

  const chrome = (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <div className="min-w-0">
        <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-50">{title}</p>
        <p className="truncate text-[11px] text-slate-500">
          {etaMin != null
            ? t("map.etaMinutes", { minutes: etaMin })
            : (subtitle ??
              (distanceKm != null
                ? t("map.distanceKm", { km: distanceKm.toFixed(1) })
                : t("map.waitingDriver")))}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFitToken((value) => value + 1)}
          className="inline-flex size-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          aria-label={t("map.recenter")}
        >
          <LocateFixed className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setFullscreen((value) => !value)}
          className="inline-flex size-9 items-center justify-center rounded-full bg-amber-400 text-slate-900"
          aria-label={fullscreen ? t("map.exitFullscreen") : t("map.fullscreen")}
        >
          {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
      </div>
    </div>
  );

  const mapBody = (
    <div
      className={cn(
        "sd-live-map relative overflow-hidden",
        fullscreen || heightClass.includes("h-full") ? "min-h-0 flex-1" : heightClass,
      )}
    >
      <DeliveryLiveMap
        driver={driver}
        destination={destination}
        route={route}
        isDark={isDark}
        resizeToken={`${fullscreen ? "full" : "mini"}-${fitToken}`}
      />
    </div>
  );

  const panel = (
    <section
      className={cn(
        "overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950",
        fullscreen &&
          "fixed inset-0 z-[80] flex flex-col rounded-none border-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
        className,
      )}
    >
      {chrome}
      {mapBody}
    </section>
  );

  if (fullscreen && mounted) {
    return createPortal(panel, document.body);
  }

  return panel;
}
