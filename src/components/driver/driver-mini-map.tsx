"use client";

import type { ReactNode } from "react";

import { DeliveryLiveMapHost } from "@/components/map/delivery-live-map-host";
import { useLocale } from "@/components/providers/locale-provider";
import type { DriverAssignment } from "@/lib/driver/types";
import type { LatLngTuple } from "@/lib/live-map";
import { MAP_CENTER } from "@/lib/live-map";

interface DriverMiniMapProps {
  assignment: DriverAssignment;
  driverPoint: LatLngTuple | null;
}

export function DriverMiniMap({
  assignment,
  driverPoint,
}: DriverMiniMapProps): ReactNode {
  const { t } = useLocale();
  const destination = assignment.destination ?? MAP_CENTER;
  const goingToPickup = assignment.status === "ASSIGNED" && assignment.pickup != null;
  const routeTarget = goingToPickup && assignment.pickup ? assignment.pickup : destination;

  return (
    <DeliveryLiveMapHost
      driver={driverPoint}
      destination={destination}
      routeTarget={routeTarget}
      title={t("driver.gpsLive")}
      subtitle={goingToPickup ? t("map.routeToPickup") : t("map.routeToCustomer")}
    />
  );
}
