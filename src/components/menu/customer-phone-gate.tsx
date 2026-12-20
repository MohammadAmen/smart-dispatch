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
    const draft = readCheckoutDraft(user.phone);
    writeCheckoutDraft({
      ...draft,
      phone: user.phone,
      guestName: user.name,
    });
    window.dispatchEvent(
      new CustomEvent<CustomerProfile>(CUSTOMER_READY_EVENT, { detail: user }),
    );
    setOpen(false);
    consumePendingCustomerAction();
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setWorking(true);
    setError(null);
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
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,#f59e0b33,transparent_55%),linear-gradient(180deg,#020617f2,#0f172af5)]"
          aria-label={t("common.close")}
          onClick={closeGate}
        />

        <m.form
          initial={{ y: 48, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 28, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          onSubmit={(event) => void onSubmit(event)}
          className="relative z-10 mb-0 max-h-[min(92dvh,44rem)] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-white/10 bg-[linear-gradient(165deg,#111827_0%,#020617_55%,#0b1220_100%)] px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white shadow-[0_-40px_100px_-24px_rgba(245,158,11,0.35)] sm:mb-6 sm:rounded-[2rem]"
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <button
            type="button"
            onClick={closeGate}
            className="absolute end-4 top-4 inline-flex size-9 items-center justify-center rounded-full bg-white/8 text-white/80 ring-1 ring-white/10"
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>

          <div className="pointer-events-none absolute -top-24 left-1/2 size-56 -translate-x-1/2 rounded-full bg-amber-400/20 blur-3xl" />

          <div className="relative flex flex-col items-center text-center">
            <div className="mb-4 flex size-16 items-center justify-center rounded-[1.35rem] bg-amber-400/15 ring-1 ring-amber-300/35">
              <BrandMark size={40} rounded={false} className="h-10 w-10 border-0 shadow-none" />
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.22em] text-amber-300 uppercase">
              <Sparkles className="size-3.5" />
              BEEV
            </p>
            <h2 id={titleId} className="mt-2 font-heading text-[1.65rem] font-bold tracking-tight">
              {title}
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-300">{body}</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-[11px] font-medium text-amber-100/90 ring-1 ring-white/10">
              <LockKeyhole className="size-3.5" />
              {t("menu.phoneGate.requiredHint")}
            </p>
          </div>

          {mode !== "setup" ? (
            <div className="relative mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-1 ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`h-10 rounded-xl text-sm font-semibold ${
                  mode === "login" ? "bg-amber-400 text-slate-950" : "text-slate-300"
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
                  mode === "register" ? "bg-amber-400 text-slate-950" : "text-slate-300"
                }`}
              >
                {t("menu.phoneGate.registerTab")}
              </button>
            </div>
          ) : null}

          <div className="relative mt-5 space-y-3">
            {mode !== "login" ? (
              <label className="block text-start text-xs font-medium text-slate-400">
                {t("menu.phoneGate.name")}
                <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-3 focus-within:border-amber-300/70 focus-within:ring-2 focus-within:ring-amber-300/25">
                  <UserRound className="size-4 shrink-0 text-amber-300/90" />
                  <input
                    required
                    autoComplete="name"
                    autoFocus
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={t("menu.phoneGate.nameHint")}
                    className="h-full w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  />
                </span>
              </label>
            ) : null}

            <label className="block text-start text-xs font-medium text-slate-400">
              {t("menu.phoneGate.phone")}
              <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-3 focus-within:border-amber-300/70 focus-within:ring-2 focus-within:ring-amber-300/25">
                <Phone className="size-4 shrink-0 text-amber-300/90" />
                <input
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  autoFocus={mode === "login"}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={t("menu.phoneGate.phoneHint")}
                  className="h-full w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  dir="ltr"
                />
              </span>
            </label>

            <label className="block text-start text-xs font-medium text-slate-400">
              {t("menu.phoneGate.password")}
              <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-3 focus-within:border-amber-300/70 focus-within:ring-2 focus-within:ring-amber-300/25">
                <LockKeyhole className="size-4 shrink-0 text-amber-300/90" />
                <input
                  required
                  type="password"
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t("menu.phoneGate.passwordHint")}
                  className="h-full w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                />
              </span>
            </label>

            {mode !== "login" ? (
              <label className="block text-start text-xs font-medium text-slate-400">
                {t("menu.phoneGate.confirmPassword")}
                <span className="mt-1.5 flex h-12 items-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-3 focus-within:border-amber-300/70 focus-within:ring-2 focus-within:ring-amber-300/25">
                  <LockKeyhole className="size-4 shrink-0 text-amber-300/90" />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder={t("menu.phoneGate.confirmPasswordHint")}
                    className="h-full w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                  />
                </span>
              </label>
            ) : null}

            {error ? (
              <p className="rounded-2xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-center text-sm text-rose-100">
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
