"use client";

import {
  Briefcase,
  Check,
  GraduationCap,
  Home,
  LoaderCircle,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Store,
  Trash2,
} from "lucide-react";
import { AnimatePresence, m } from "framer-motion";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { useLocale } from "@/components/providers/locale-provider";
import { PreciseLocationError, readPreciseLocation, reverseGeocodeLabel } from "@/lib/geo/precise-location";
import {
  addressKindMessageKey,
  CUSTOMER_ADDRESS_KINDS,
  resolveCustomerAddressKind,
  type CustomerAddressKind,
} from "@/lib/stores/customer-address-kinds";
import {
  fetchCustomerAddresses,
  readCachedCustomerAddresses,
  removeCustomerAddress,
  saveCustomerAddress,
  selectCustomerAddress,
  type CustomerAddress,
} from "@/lib/stores/customer-addresses-client";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus-visible:border-amber-400 focus-visible:ring-3 focus-visible:ring-amber-400/25 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

const KIND_ICONS: Record<CustomerAddressKind, typeof Home> = {
  home: Home,
  work: Briefcase,
  shop: Store,
  school: GraduationCap,
};

interface AddressFormState {
  kind: CustomerAddressKind | "";
  customLabel: string;
  street: string;
  apartment: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
}

const emptyForm: AddressFormState = {
  kind: "home",
  customLabel: "",
  street: "",
  apartment: "",
  notes: "",
  latitude: null,
  longitude: null,
  accuracy: null,
};

function displayAddressLabel(
  label: string,
  t: (path: string, vars?: Record<string, string | number>) => string,
): string {
  const kind = resolveCustomerAddressKind(label);
  return kind ? t(addressKindMessageKey(kind)) : label;
}

export function CustomerAddressBook({
  compact = false,
  onSelected,
}: {
  compact?: boolean;
  onSelected?: (address: CustomerAddress) => void;
}): ReactNode {
  const { t } = useLocale();
  const [addresses, setAddresses] = useState<CustomerAddress[]>(() => readCachedCustomerAddresses());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<AddressFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locateAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    void fetchCustomerAddresses()
      .then(setAddresses)
      .catch(() => undefined);
    return () => {
      locateAbort.current?.abort();
    };
  }, []);

  const stopLocate = (): void => {
    locateAbort.current?.abort();
    locateAbort.current = null;
    setLocating(false);
  };

  const openCreate = (): void => {
    stopLocate();
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (address: CustomerAddress): void => {
    stopLocate();
    const kind = resolveCustomerAddressKind(address.label);
    setEditingId(address.id);
    setForm({
      kind: kind ?? "",
      customLabel: kind ? "" : address.label,
      street: address.street,
      apartment: address.apartment,
      notes: address.notes,
      latitude: address.latitude,
      longitude: address.longitude,
      accuracy: null,
    });
    setError(null);
    setFormOpen(true);
  };

  const pinCurrentLocation = async (): Promise<void> => {
    locateAbort.current?.abort();
    const controller = new AbortController();
    locateAbort.current = controller;
    setLocating(true);
    setError(null);
    try {
      const fix = await readPreciseLocation({
        signal: controller.signal,
        onProgress: (progress) => {
          if (controller.signal.aborted) {
            return;
          }
          setForm((current) => ({
            ...current,
            latitude: progress.latitude,
            longitude: progress.longitude,
            accuracy: progress.accuracy,
          }));
        },
      });
      if (controller.signal.aborted) {
        return;
      }
      const label = await reverseGeocodeLabel(fix.latitude, fix.longitude);
      setForm((current) => ({
        ...current,
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy: fix.accuracy,
        street: label ? label.slice(0, 180) : current.street,
      }));
    } catch (caught: unknown) {
      if (controller.signal.aborted) {
        return;
      }
      const code = caught instanceof PreciseLocationError ? caught.code : "denied";
      setError(code === "unavailable" ? t("menu.gpsUnavailable") : t("menu.gpsDenied"));
    } finally {
      if (locateAbort.current === controller) {
        locateAbort.current = null;
        setLocating(false);
      }
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const label = form.kind || form.customLabel.trim();
    if (label.length < 2) {
      setError(t("menu.addressNeedKind"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await saveCustomerAddress(
        {
          label,
          street: form.street,
          apartment: form.apartment,
          notes: form.notes,
          latitude: form.latitude,
          longitude: form.longitude,
        },
        editingId ?? undefined,
      );
      if (!result.ok) {
        setError(result.error === "limit" ? t("menu.addressLimit") : t("menu.addressSaveFailed"));
        return;
      }
      stopLocate();
      setAddresses(result.addresses);
      setFormOpen(false);
      const active = result.addresses[0];
      if (active) {
        onSelected?.(active);
      }
    } catch {
      setError(t("menu.addressSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const pinned = form.latitude != null && form.longitude != null;
  const accuracyText =
    form.accuracy != null
      ? t("menu.addressAccuracy", { meters: Math.max(1, Math.round(form.accuracy)) })
      : null;

  return (
    <div className="space-y-3">
      {addresses.length === 0 && !formOpen ? (
        <p className="rounded-2xl bg-slate-50 px-3 py-4 text-center text-xs leading-5 text-slate-500 dark:bg-slate-900">
          {t("menu.addressEmpty")}
        </p>
      ) : null}

      {addresses.map((address, index) => {
        const active = index === 0;
        const kind = resolveCustomerAddressKind(address.label);
        const Icon = kind ? KIND_ICONS[kind] : MapPin;
        const hasPin = address.latitude != null && address.longitude != null;
        return (
          <article
            key={address.id}
            className={cn(
              "rounded-2xl border px-3 py-3",
              active
                ? "border-amber-300 bg-amber-50/80 dark:border-amber-500/40 dark:bg-amber-500/10"
                : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950",
            )}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-700">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {displayAddressLabel(address.label, t)}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-slate-500">
                  {[address.street, address.apartment, address.notes].filter(Boolean).join(" — ")}
                </p>
                {active ? (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">{t("menu.addressActive")}</p>
                ) : null}
                {hasPin ? (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {t("menu.addressPinned")}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {!active ? (
                <button
                  type="button"
                  onClick={() => {
                    void selectCustomerAddress(address.id).then((next) => {
                      setAddresses(next);
                      if (next[0]) {
                        onSelected?.(next[0]);
                      }
                    });
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-amber-400 px-3 text-[11px] font-bold text-slate-900"
                >
                  <Check className="size-3.5" />
                  {t("menu.addressUse")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => openEdit(address)}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-200 px-3 text-[11px] font-semibold text-slate-600 dark:border-slate-700"
              >
                <Pencil className="size-3.5" />
                {t("menu.addressEdit")}
              </button>
              {!compact ? (
                <button
                  type="button"
                  onClick={() => {
                    void removeCustomerAddress(address.id).then((next) => {
                      setAddresses(next);
                      if (next[0]) {
                        onSelected?.(next[0]);
                      }
                    });
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-rose-200 px-3 text-[11px] font-semibold text-rose-600"
                >
                  <Trash2 className="size-3.5" />
                  {t("menu.addressDelete")}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}

      <AnimatePresence initial={false}>
        {formOpen ? (
          <m.form
            key="address-form"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onSubmit={(event) => void onSubmit(event)}
            className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">{t("menu.addressLabel")}</p>
              <div className="grid grid-cols-2 gap-2">
                {CUSTOMER_ADDRESS_KINDS.map((kind) => {
                  const Icon = KIND_ICONS[kind];
                  const selected = form.kind === kind;
                  return (
                    <m.button
                      key={kind}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setForm((current) => ({ ...current, kind, customLabel: "" }))}
                      className={cn(
                        "inline-flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-bold",
                        selected
                          ? "border-amber-400 bg-amber-400 text-slate-900 shadow-sm shadow-amber-500/20"
                          : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200",
                      )}
                    >
                      <Icon className="size-4" />
                      {t(addressKindMessageKey(kind))}
                    </m.button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{t("menu.addressPinTitle")}</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">{t("menu.addressPinHint")}</p>
              <m.button
                type="button"
                whileTap={{ scale: 0.98 }}
                disabled={locating}
                onClick={() => {
                  void pinCurrentLocation();
                }}
                className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-3 text-sm font-bold text-white disabled:opacity-70 dark:bg-amber-400 dark:text-slate-900"
              >
                {locating ? <LoaderCircle className="size-4 shrink-0 animate-spin" /> : <Navigation className="size-4 shrink-0" />}
                <span className="whitespace-nowrap">{locating ? t("menu.addressPinning") : t("menu.addressPinLocation")}</span>
              </m.button>
              {pinned ? (
                <p className="mt-2 text-center text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  {locating ? t("menu.addressPinning") : t("menu.addressPinned")}
                  {accuracyText ? ` · ${accuracyText}` : ""}
                </p>
              ) : null}
            </div>

            <label className="block space-y-1 text-xs font-medium text-slate-500">
              {t("menu.street")}
              <input
                required
                value={form.street}
                onChange={(event) => setForm((current) => ({ ...current, street: event.target.value }))}
                placeholder={t("menu.streetHint")}
                className={fieldClass}
                maxLength={180}
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-slate-500">
              {t("menu.apartment")}
              <input
                value={form.apartment}
                onChange={(event) => setForm((current) => ({ ...current, apartment: event.target.value }))}
                placeholder={t("menu.apartmentHint")}
                className={fieldClass}
                maxLength={80}
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-slate-500">
              {t("menu.notes")}
              <input
                value={form.notes}
                onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                placeholder={t("menu.notesHint")}
                className={fieldClass}
                maxLength={240}
              />
            </label>
            {error ? <p className="text-center text-xs font-medium text-rose-600">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  stopLocate();
                  setFormOpen(false);
                }}
                className="h-10 flex-1 rounded-2xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
              >
                {t("common.cancel")}
              </button>
              <button
                type="submit"
                disabled={saving || locating}
                className="h-10 flex-1 rounded-2xl bg-amber-400 text-xs font-bold text-slate-900 disabled:opacity-60"
              >
                {saving ? t("common.loading") : t("menu.addressSave")}
              </button>
            </div>
          </m.form>
        ) : (
          <m.button
            key="address-add"
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={openCreate}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 text-sm font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
          >
            <Plus className="size-4" />
            {t("menu.addressAdd")}
          </m.button>
        )}
      </AnimatePresence>
    </div>
  );
}
