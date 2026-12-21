"use client";

import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { useLocale } from "@/components/providers/locale-provider";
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

interface AddressFormState {
  label: string;
  street: string;
  apartment: string;
  notes: string;
}

const emptyForm: AddressFormState = {
  label: "",
  street: "",
  apartment: "",
  notes: "",
};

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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchCustomerAddresses()
      .then(setAddresses)
      .catch(() => undefined);
  }, []);

  const openCreate = (): void => {
    setEditingId(null);
    setForm(emptyForm);
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (address: CustomerAddress): void => {
    setEditingId(address.id);
    setForm({
      label: address.label,
      street: address.street,
      apartment: address.apartment,
      notes: address.notes,
    });
    setError(null);
    setFormOpen(true);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const current = addresses.find((item) => item.id === editingId);
      const result = await saveCustomerAddress(
        {
          label: form.label,
          street: form.street,
          apartment: form.apartment,
          notes: form.notes,
          latitude: current?.latitude ?? null,
          longitude: current?.longitude ?? null,
        },
        editingId ?? undefined,
      );
      if (!result.ok) {
        setError(result.error === "limit" ? t("menu.addressLimit") : t("menu.addressSaveFailed"));
        return;
      }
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

  return (
    <div className="space-y-3">
      {addresses.length === 0 && !formOpen ? (
        <p className="rounded-2xl bg-slate-50 px-3 py-4 text-center text-xs leading-5 text-slate-500 dark:bg-slate-900">
          {t("menu.addressEmpty")}
        </p>
      ) : null}

      {addresses.map((address, index) => {
        const active = index === 0;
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
                <MapPin className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{address.label}</p>
                <p className="mt-0.5 text-xs leading-5 text-slate-500">
                  {[address.street, address.apartment, address.notes].filter(Boolean).join(" — ")}
                </p>
                {active ? (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">{t("menu.addressActive")}</p>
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

      {formOpen ? (
        <form onSubmit={(event) => void onSubmit(event)} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
          <label className="block space-y-1 text-xs font-medium text-slate-500">
            {t("menu.addressLabel")}
            <input
              required
              value={form.label}
              onChange={(event) => setForm((current) => ({ ...current, label: event.target.value }))}
              placeholder={t("menu.addressLabelHint")}
              className={fieldClass}
              maxLength={40}
            />
          </label>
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
              onClick={() => setFormOpen(false)}
              className="h-10 flex-1 rounded-2xl border border-slate-200 text-xs font-semibold dark:border-slate-700"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-10 flex-1 rounded-2xl bg-amber-400 text-xs font-bold text-slate-900 disabled:opacity-60"
            >
              {saving ? t("common.loading") : t("menu.addressSave")}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 text-sm font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
        >
          <Plus className="size-4" />
          {t("menu.addressAdd")}
        </button>
      )}
    </div>
  );
}
