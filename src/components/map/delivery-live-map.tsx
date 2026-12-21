"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";

import { headingDegrees } from "@/lib/geo/heading";
import type { LatLngTuple } from "@/lib/live-map";
import { MAP_CENTER } from "@/lib/live-map";

import "leaflet/dist/leaflet.css";
import "./leaflet.css";

const LIGHT_TILES = "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
const DARK_TILES = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const ROUTE_COLOR = "#e9b71f";

function destinationIcon(): L.DivIcon {
  return L.divIcon({
    className: "sd-live-pin",
    html: `<span class="sd-live-dest" aria-hidden="true">
      <span class="sd-live-dest-pulse"></span>
      <svg viewBox="0 0 48 56" width="40" height="48">
        <path d="M24 2c-10.5 0-19 8.3-19 18.6 0 13.4 16.2 31.4 18.1 33.4a1.3 1.3 0 0 0 1.8 0C26.8 52 43 34 43 20.6 43 10.3 34.5 2 24 2z" fill="#e9b71f"/>
        <circle cx="24" cy="20.5" r="8.2" fill="#111827"/>
        <path d="M24 15.2c2.6 0 4.8 2.1 4.8 4.8 0 3.5-4.8 8.2-4.8 8.2s-4.8-4.7-4.8-8.2c0-2.7 2.2-4.8 4.8-4.8z" fill="#e9b71f"/>
      </svg>
    </span>`,
    iconSize: [40, 48],
    iconAnchor: [20, 46],
  });
}

function motorcycleIcon(heading: number): L.DivIcon {
  return L.divIcon({
    className: "sd-live-pin",
    html: `<span class="sd-live-moto" style="transform:rotate(${heading}deg)" aria-hidden="true">
      <span class="sd-live-moto-pulse"></span>
      <svg viewBox="0 0 64 64" width="46" height="46">
        <circle cx="32" cy="32" r="30" fill="#111827" stroke="#e9b71f" stroke-width="3"/>
        <g fill="none" stroke="#e9b71f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="18" cy="40" r="7"/>
          <circle cx="46" cy="40" r="7"/>
          <path d="M18 40h10l6-12h8l6 12"/>
          <path d="M34 28h8l4-7"/>
          <path d="M28 28h-6"/>
        </g>
      </svg>
    </span>`,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
}

function MapReady({
  points,
  resizeToken,
}: {
  points: LatLngTuple[];
  resizeToken: string;
}): null {
  const map = useMap();
  const fitted = useRef("");
  const pointsRef = useRef(points);

  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [map, resizeToken]);

  useEffect(() => {
    const current = pointsRef.current;
    const fitKey = `${resizeToken}:${current.length > 1 ? "pair" : "single"}`;
    if (current.length === 0 || fitted.current === fitKey) {
      return;
    }
    fitted.current = fitKey;
    if (current.length === 1) {
      map.setView(current[0], 16, { animate: true });
      return;
    }
    map.fitBounds(L.latLngBounds(current), {
      padding: [48, 48],
      maxZoom: 16,
      animate: true,
    });
  }, [map, points.length, resizeToken]);

  return null;
}

function SmoothDriverMarker({
  point,
  heading,
}: {
  point: LatLngTuple;
  heading: number;
}): ReactNode {
  const [shown, setShown] = useState<LatLngTuple>(point);
  const shownRef = useRef(point);
  const frameRef = useRef(0);

  useEffect(() => {
    const from = shownRef.current;
    const start = performance.now();
    const duration = 900;
    window.cancelAnimationFrame(frameRef.current);

    const tick = (now: number): void => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const next: LatLngTuple = [
        from[0] + (point[0] - from[0]) * eased,
        from[1] + (point[1] - from[1]) * eased,
      ];
      shownRef.current = next;
      setShown(next);
      if (t < 1) {
        frameRef.current = window.requestAnimationFrame(tick);
      }
    };

    frameRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameRef.current);
  }, [point]);

  const icon = useMemo(() => motorcycleIcon(heading), [heading]);

  return <Marker position={shown} icon={icon} zIndexOffset={700} />;
}

export default function DeliveryLiveMap({
  driver,
  destination,
  route,
  isDark,
  resizeToken,
}: {
  driver: LatLngTuple | null;
  destination: LatLngTuple;
  route: LatLngTuple[];
  isDark: boolean;
  resizeToken: string;
}): ReactNode {
  const destIcon = useMemo(() => destinationIcon(), []);
  const heading = useMemo(() => {
    if (!driver || route.length < 2) {
      return 0;
    }
    const next = route[Math.min(1, route.length - 1)] ?? destination;
    return headingDegrees(driver[0], driver[1], next[0], next[1]);
  }, [destination, driver, route]);

  const fitPoints = useMemo(() => {
    const points: LatLngTuple[] = [destination];
    if (driver) {
      points.unshift(driver);
    }
    return points;
  }, [destination, driver]);

  return (
    <MapContainer
      center={driver ?? destination ?? MAP_CENTER}
      zoom={15}
      scrollWheelZoom
      className="sd-map-canvas"
      zoomControl
    >
      <TileLayer
        key={isDark ? "dark" : "light"}
        attribution="&copy; OSM &copy; CARTO"
        url={isDark ? DARK_TILES : LIGHT_TILES}
      />
      <MapReady points={fitPoints} resizeToken={resizeToken} />
      {route.length >= 2 ? (
        <Polyline
          positions={route}
          pathOptions={{
            color: ROUTE_COLOR,
            weight: 5,
            opacity: 0.95,
            lineCap: "round",
            lineJoin: "round",
            className: "sd-live-route",
          }}
        />
      ) : null}
      <Marker position={destination} icon={destIcon} zIndexOffset={500} />
      {driver ? <SmoothDriverMarker point={driver} heading={heading} /> : null}
    </MapContainer>
  );
}
