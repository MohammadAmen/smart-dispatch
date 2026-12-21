"use client";

import { AnimatePresence, m } from "framer-motion";
import { LockKeyhole, Phone, Sparkles, UserRound, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";

import { BrandMark } from "@/components/brand/brand-mark";
import { useLocale } from "@/components/providers/locale-provider";
import { Button } from "@/components/ui/button";
import {
  CUSTOMER_AUTH_EVENT,
  CUSTOMER_READY_EVENT,
  clearPendingCustomerAction,
  consumePendingCustomerAction,
  fetchCustomerProfile,
  rememberCustomerProfile,
  type CustomerProfile,
} from "@/lib/auth/customer-client";
import {
  readCheckoutDraft,
  writeCheckoutDraft,
} from "@/lib/stores/menu-checkout";
import { useMenuUiStore } from "@/stores/menu-ui-store";

type AuthMode = "login" | "register" | "setup";

/**
 * Browse-first customer auth. Opens only when cart, favorites, or ordering
 * needs an account — never as a first-visit wall.
 */
export function CustomerPhoneGate(): ReactElement | null {
  const { t, locale } = useLocale();
  const titleId = useId();
  const closeCart = useMenuUiStore((state) => state.closeCart);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const openGate = useCallback((): void => {
    closeCart();
    const draft = readCheckoutDraft();
    if (draft.guestName) {
      setName(draft.guestName);
    }
    if (draft.phone) {
      setPhone(draft.phone);
    }
    setPassword("");
    setConfirmPassword("");
    setMode("login");
    setError(null);
    setOpen(true);
  }, [closeCart]);

  const closeGate = useCallback((): void => {
    clearPendingCustomerAction();
    setOpen(false);
    setError(null);
    setWorking(false);
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    let cancelled = false;
    void fetchCustomerProfile().then((profile) => {
      if (cancelled || !profile?.name || !profile.phone) {
        return;
      }
      const draft = readCheckoutDraft(profile.phone);
      writeCheckoutDraft({
        ...draft,
        phone: profile.phone,
        guestName: profile.name,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [mounted]);

  useEffect(() => {
    const onRequest = (): void => {
      openGate();
    };
    window.addEventListener(CUSTOMER_AUTH_EVENT, onRequest);
    return () => window.removeEventListener(CUSTOMER_AUTH_EVENT, onRequest);
  }, [openGate]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const applyError = (code: string | undefined, nextName?: string): void => {
    if (code === "staff-phone") {
      setError(t("menu.phoneGate.staff"));
      return;
    }
    if (code === "phone-taken") {
      setError(t("menu.phoneGate.phoneTaken"));
      setMode("login");
      return;
    }
    if (code === "setup-required") {
      if (nextName?.trim()) {
        setName(nextName);
      }
      setMode("setup");
      setError(t("menu.phoneGate.setupHint"));
      return;
    }
    if (code === "password-mismatch") {
      setError(t("menu.phoneGate.passwordMismatch"));
      return;
    }
    if (code === "password-short") {
      setError(t("menu.phoneGate.passwordShort"));
      return;
    }
    if (code === "unavailable") {
      setError(t("menu.phoneGate.unavailable"));
      return;
    }
    setError(mode === "login" ? t("menu.phoneGate.loginInvalid") : t("menu.phoneGate.invalid"));
  };

  const finishAuth = (user: CustomerProfile): void => {
    rememberCustomerProfile(user);
    setWorking(false);
    setOpen(false);
    window.setTimeout(() => {
      const draft = readCheckoutDraft(user.phone);
      writeCheckoutDraft({
        ...draft,
        phone: user.phone,
        guestName: user.name,
      });
      window.dispatchEvent(
        new CustomEvent<CustomerProfile>(CUSTOMER_READY_EVENT, { detail: user }),
      );
      consumePendingCustomerAction();
    }, 0);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setWorking(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/auth/customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          name,
          phone,
          password,
          confirmPassword,
        }),
        signal: controller.signal,
      });
      const body = (await response.json()) as {
        ok?: boolean;
        error?: string;
        name?: string;
        user?: CustomerProfile;
      };
      if (!body.ok || !body.user) {
        applyError(body.error, body.name);
        return;
      }
      finishAuth(body.user);
    } catch {
      setError(t("menu.phoneGate.unavailable"));
    } finally {
      window.clearTimeout(timeoutId);
      setWorking(false);
    }
  };

  if (!mounted || !open) {
    return null;
  }

  const title =
    mode === "register"
      ? t("menu.phoneGate.registerTitle")
      : mode === "setup"
        ? t("menu.phoneGate.setupTitle")
        : t("menu.phoneGate.loginTitle");
  const body =
    mode === "register"
      ? t("menu.phoneGate.registerBody")
      : mode === "setup"
        ? t("menu.phoneGate.setupBody")
        : t("menu.phoneGate.loginBody");
  const submitLabel =
    mode === "register"
      ? t("menu.phoneGate.registerSubmit")
      : mode === "setup"
        ? t("menu.phoneGate.setupSubmit")
        : t("menu.phoneGate.loginSubmit");

  return createPortal(
    <AnimatePresence>
      <m.div
        key="customer-phone-gate"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[420] flex items-end justify-center sm:items-center"
      >
        <button
          type="button"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#fde68a66,transparent_52%),linear-gradient(180deg,#fffdf9e8,#f8f1e4f2)]"
          aria-label={t("common.close")}
          onClick={closeGate}
        />

        <m.form
          initial={{ y: 48, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 28, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          onSubmit={(event) => void onSubmit(event)}
          className="relative z-10 mb-0 max-h-[min(92dvh,44rem)] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-amber-100 bg-[linear-gradient(180deg,#ffffff_0%,#fffdf9_58%,#fff8ec_100%)] px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-slate-900 shadow-[0_-28px_80px_-28px_rgba(245,158,11,0.45)] sm:mb-6 sm:rounded-[2rem]"
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <button
            type="button"
            onClick={closeGate}
            className="absolute end-4 top-4 inline-flex size-9 items-center justify-center rounded-full bg-slate-50 text-slate-500 ring-1 ring-slate-200"
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>

          <div className="pointer-events-none absolute -top-24 left-1/2 size-56 -translate-x-1/2 rounded-full bg-amber-300/35 blur-3xl" />

          <div className="relative flex flex-col items-center text-center">
            <div className="mb-4 flex size-16 items-center justify-center rounded-[1.35rem] bg-amber-400/15 ring-1 ring-amber-200">
              <BrandMark size={40} rounded={false} className="h-10 w-10 border-0 shadow-none" />
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.22em] text-amber-700 uppercase">
              <Sparkles className="size-3.5" />
              BEEV
            </p>
            <h2 id={titleId} className="mt-2 font-heading text-[1.65rem] font-bold tracking-tight text-slate-900">
              {title}
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">{body}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200">
              <LockKeyhole className="size-3.5" />
              {t("menu.phoneGate.requiredHint")}
            </p>
          </div>

          {mode !== "setup" ? (
            <div className="relative mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1 ring-1 ring-slate-200">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`h-10 rounded-xl text-sm font-semibold ${
                  mode === "login" ? "bg-amber-400 text-slate-950 shadow-sm" : "text-slate-500"
                }`}
              >
                {t("menu.phoneGate.loginTab")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`h-10 rounded-xl text-sm font-semibold ${
                  mode === "register" ? "bg-amber-400 text-slate-950 shadow-sm" : "text-slate-500"
                }`}
              >
                {t("menu.phoneGate.registerTab")}
              </button>
            </div>
          ) : null}

          <div className="relative mt-5 space-y-3">
            {mode !== "login" ? (
              <label className="block text-start text-xs font-medium text-slate-500">
                {t("menu.phoneGate.name")}
                <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-300/30">
                  <UserRound className="size-4 shrink-0 text-amber-600" />
                  <input
                    required
                    autoComplete="name"
                    autoFocus
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("menu.phoneGate.nameHint")}
                    className="h-full w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </span>
              </label>
            ) : null}

            <label className="block text-start text-xs font-medium text-slate-500">
              {t("menu.phoneGate.phone")}
              <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-300/30">
                <Phone className="size-4 shrink-0 text-amber-600" />
                <input
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  autoFocus={mode === "login"}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={t("menu.phoneGate.phoneHint")}
                  className="h-full w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  dir="ltr"
                />
              </span>
            </label>

            <label className="block text-start text-xs font-medium text-slate-500">
              {t("menu.phoneGate.password")}
              <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-300/30">
                <LockKeyhole className="size-4 shrink-0 text-amber-600" />
                <input
                  required
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t("menu.phoneGate.passwordHint")}
                  className="h-full w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
              </span>
            </label>

            {mode !== "login" ? (
              <label className="block text-start text-xs font-medium text-slate-500">
                {t("menu.phoneGate.confirmPassword")}
                <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-300/30">
                  <LockKeyhole className="size-4 shrink-0 text-amber-600" />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder={t("menu.phoneGate.confirmPasswordHint")}
                    className="h-full w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </span>
              </label>
            ) : null}

            {error ? (
              <p className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-center text-sm text-rose-700">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              isDisabled={working}
              className="mt-2 h-13 w-full bg-amber-400 text-slate-950 hover:bg-amber-300"
            >
              {working ? t("menu.phoneGate.working") : submitLabel}
            </Button>
          </div>
        </m.form>
      </m.div>
    </AnimatePresence>,
    document.body,
  );
}
