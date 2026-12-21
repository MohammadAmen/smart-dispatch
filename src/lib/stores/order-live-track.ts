import "server-only";

import { prisma } from "@/lib/db";
import { isTrackingToken } from "@/lib/stores/tracking-token";

export interface OrderLiveTrack {
  status: string;
  fulfillment: string;
  addressText: string;
  deliveryLat: number;
  deliveryLng: number;
  pickupLat: number | null;
  pickupLng: number | null;
  driverLat: number | null;
  driverLng: number | null;
  driverName: string | null;
  driverUpdatedAt: string | null;
}

export async function readOwnedOrderLiveTrack(
  token: string,
  customerId: string,
  customerPhone: string,
): Promise<OrderLiveTrack | null> {
  if (!isTrackingToken(token)) {
    return null;
  }

  const order = await prisma.order.findFirst({
    where: {
      trackingToken: token,
      OR: [{ customerId }, { customerId: null, customerPhone }],
    },
    select: {
      status: true,
      fulfillment: true,
      addressText: true,
      deliveryLat: true,
      deliveryLng: true,
      pickupLat: true,
      pickupLng: true,
      driver: {
        select: {
          latitude: true,
          longitude: true,
          lastActive: true,
          user: { select: { name: true } },
        },
      },
    },
  });

  if (!order) {
    return null;
  }

  const live = order.status === "ASSIGNED" || order.status === "IN_TRANSIT";
  return {
    status: order.status,
    fulfillment: order.fulfillment,
    addressText: order.addressText,
    deliveryLat: order.deliveryLat,
    deliveryLng: order.deliveryLng,
    pickupLat: order.pickupLat,
    pickupLng: order.pickupLng,
    driverLat: live ? (order.driver?.latitude ?? null) : null,
    driverLng: live ? (order.driver?.longitude ?? null) : null,
    driverName: live ? (order.driver?.user.name ?? null) : null,
    driverUpdatedAt: live && order.driver?.lastActive ? order.driver.lastActive.toISOString() : null,
  };
}
