"use client";

import { CheckCircle2, ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { MenuCheckoutSheet } from "@/components/menu/menu-checkout-sheet";
import { useLocale } from "@/components/providers/locale-provider";
import {
  CUSTOMER_READY_EVENT,
  fetchCustomerProfile,
  requestCustomerAuth,
  type CustomerProfile,
} from "@/lib/auth/customer-client";
import { planPickupRoute } from "@/lib/stores/delivery-fee";
import { cartTotals, groupCartByStore, MENU_CART_KEY } from "@/lib/stores/menu-cart";
import { composeDeliveryAddress, type MenuCheckoutDraft } from "@/lib/stores/menu-checkout";
import { rememberTrackingToken } from "@/lib/stores/menu-track-store";
import { formatMoney } from "@/lib/stores/pricing";
import { customerOrderTrackingPath } from "@/lib/stores/public-url";
import type { DeliveryTier } from "@/lib/platform/delivery-tiers";
import { DEFAULT_DELIVERY_TIERS } from "@/lib/platform/delivery-tiers";
import { useMenuCartStore } from "@/stores/menu-cart-store";

export function MenuPersistentCart({
  draft,
  locating,
  checkoutOpen,
  onDraftChange,
  onLocate,
  onCheckoutOpenChange,
  dineIn,
  deliveryTiers = DEFAULT_DELIVERY_TIERS,
}: {
  draft: MenuCheckoutDraft;
  locating: boolean;
  checkoutOpen: boolean;
  onDraftChange: (patch: Partial<MenuCheckoutDraft>) => void;
  onLocate: () => void;
  onCheckoutOpenChange: (open: boolean) => void;
  dineIn?: { storeId: string; tableId: string; tableLabel: string } | null;
  deliveryTiers?: DeliveryTier[];
}): ReactNode {
  const { t } = useLocale();
  const router = useRouter();

  useEffect(() => {
    const onReady = (event: Event): void => {
      const profile = (event as CustomEvent<CustomerProfile>).detail;
      if (!profile?.phone) {
        return;
      }
      onDraftChange({
        phone: profile.phone,
        guestName: profile.name,
      });
    };
    window.addEventListener(CUSTOMER_READY_EVENT, onReady);
    return () => window.removeEventListener(CUSTOMER_READY_EVENT, onReady);
  }, [onDraftChange]);
  const lines = useMenuCartStore((state) => state.lines);
  const storeNotes = useMenuCartStore((state) => state.storeNotes);
  const hydrated = useMenuCartStore((state) => state.hydrated);
  const hydrate = useMenuCartStore((state) => state.hydrate);
  const increase = useMenuCartStore((state) => state.increase);
  const remove = useMenuCartStore((state) => state.remove);
  const setNote = useMenuCartStore((state) => state.setNote);
  const clear = useMenuCartStore((state) => state.clear);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [placedNumber, setPlacedNumber] = useState<string | null>(null);
  const placingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const nextIdempotencyKey = (): string => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `ik_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  };

  useEffect(() => {
    hydrate();
    const onStorage = (event: StorageEvent): void => {
      if (event.key === MENU_CART_KEY || event.key?.startsWith(`${MENU_CART_KEY}:`)) {
        hydrate();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, [hydrate]);

  useEffect(() => {
    if (lines.length === 0) {
      setConfirmClear(false);
    }
  }, [lines.length]);

  const visibleLines = useMemo(
    () => (dineIn ? lines.filter((line) => line.storeId === dineIn.storeId) : lines),
    [dineIn, lines],
  );
  const groups = useMemo(() => groupCartByStore(visibleLines), [visibleLines]);
  const totals = useMemo(() => cartTotals(visibleLines), [visibleLines]);
  const quote = useMemo(
    () =>
      planPickupRoute(
        groups.map((group) => ({
          id: group.storeId,
          name: group.storeName,
          latitude: group.storeLat,
          longitude: group.storeLng,
        })),
        draft.latitude != null && draft.longitude != null
          ? { latitude: draft.latitude, longitude: draft.longitude }
          : null,
        deliveryTiers,
      ),
    [deliveryTiers, draft.latitude, draft.longitude, groups],
  );

  const placeOrder = async (): Promise<void> => {
    if (placingRef.current || pending) {
      return;
    }
    placingRef.current = true;

    try {
      const authed = await fetchCustomerProfile();
      if (!authed) {
        placingRef.current = false;
        onCheckoutOpenChange(false);
        requestCustomerAuth(() => {
          void placeOrder();
        });
        return;
      }
      if (!draft.phone.trim()) {
        onDraftChange({
          phone: authed.phone,
          guestName: draft.guestName.trim() || authed.name,
        });
      }
      const addressText = dineIn ? dineIn.tableLabel : composeDeliveryAddress(draft);
      if (!dineIn && (!(draft.phone.trim() || authed.phone) || !addressText)) {
        setError(t("menu.addressMissing"));
        onCheckoutOpenChange(true);
        return;
      }
      if (!addressText) {
        setError(t("menu.addressMissing"));
        onCheckoutOpenChange(true);
        return;
      }
      if (visibleLines.length === 0) {
        onCheckoutOpenChange(false);
        setError(null);
        return;
      }

      setPending(true);
      setError(null);

      const idempotencyKey = idempotencyKeyRef.current ?? nextIdempotencyKey();
      idempotencyKeyRef.current = idempotencyKey;

      const response = await fetch("/api/orders/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          phone: draft.phone.trim() || authed.phone,
          addressText,
          latitude: draft.latitude,
          longitude: draft.longitude,
          items: visibleLines.map((line) => ({
            productId: line.productId,
            quantity: line.quantity,
            optionValueIds: line.optionValueIds,
            note: line.note,
          })),
          storeNotes,
          fulfillment: dineIn ? "DINE_IN" : "DELIVERY",
          tableId: dineIn?.tableId ?? null,
          tableLabel: dineIn?.tableLabel ?? null,
          guestName: dineIn ? draft.guestName.trim() || null : null,
          idempotencyKey,
        }),
      });
      const body = (await response.json()) as {
        ok?: boolean;
        error?: string;
        orderNumber?: string;
        trackingToken?: string;
        duplicate?: boolean;
      };
      if (!body.ok || !body.orderNumber || !body.trackingToken) {
        // Keep the same key on conflict/busy so a user retry is still safe.
        setError(body.error ?? t("menu.placeFailed"));
        return;
      }
      // Success (or safe replay) — rotate the key for the next distinct order.
      idempotencyKeyRef.current = null;
      clear();
      setPlacedNumber(body.orderNumber);
      onCheckoutOpenChange(false);
      rememberTrackingToken(body.trackingToken);
      if (!dineIn) {
        window.setTimeout(() => {
          router.push(customerOrderTrackingPath(body.trackingToken as string));
        }, 700);
      }
    } catch {
      // Network drop: keep idempotencyKeyRef so a retry replays instead of duplicating.
      setError(t("menu.placeFailed"));
    } finally {
      placingRef.current = false;
      setPending(false);
    }
  };

  return (
    <>
      {hydrated && totals.itemCount > 0 && !checkoutOpen ? (
        <div className="fixed inset-x-0 bottom-[calc(4.85rem+env(safe-area-inset-bottom))] z-40 mx-auto w-full max-w-lg px-4">
          <button
            type="button"
            onClick={() => onCheckoutOpenChange(true)}
            className="glass-strong flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-start shadow-[0_18px_40px_-24px_color-mix(in_oklch,var(--primary)_35%,transparent)]"
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <ShoppingBag className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">
                {t("menu.cartCount", { count: totals.itemCount })}
                {groups.length > 1 ? ` · ${t("menu.storeCount", { count: groups.length })}` : ""}
              </span>
              <span className="block font-heading text-base font-semibold">
                {formatMoney(totals.subtotal + (dineIn ? 0 : quote.fee))} {t("menu.currency")}
              </span>
            </span>
            <span className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
              {t("menu.checkout")}
            </span>
          </button>
        </div>
      ) : null}

      <MenuCheckoutSheet
        open={checkoutOpen}
        draft={draft}
        groups={groups}
        storeNotes={storeNotes}
        subtotal={totals.subtotal}
        deliveryFee={dineIn ? 0 : quote.fee}
        dineInLabel={dineIn?.tableLabel}
        distanceKm={quote.distanceKm}
        stopCount={quote.stopCount}
        itemCount={totals.itemCount}
        locating={locating}
        pending={pending}
        error={error}
        confirmClear={confirmClear}
        onClose={() => onCheckoutOpenChange(false)}
        onChange={onDraftChange}
        onNote={setNote}
        onIncrease={increase}
        onDecrease={remove}
        onLocate={onLocate}
        onConfirm={() => {
          void placeOrder();
        }}
        onClear={() => setConfirmClear(true)}
        onConfirmClear={() => {
          clear();
          setConfirmClear(false);
          onCheckoutOpenChange(false);
        }}
        onCancelClear={() => setConfirmClear(false)}
      />

      {placedNumber ? (
        <div className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-success/30 bg-background/95 px-4 py-3 shadow-lg">
          <CheckCircle2 className="size-5 text-success" />
          <p className="text-sm font-medium">
            {dineIn
              ? t("menu.dineInPlaced", { orderNumber: placedNumber })
              : t("menu.placed", { orderNumber: placedNumber })}
          </p>
        </div>
      ) : null}
    </>
  );
}
