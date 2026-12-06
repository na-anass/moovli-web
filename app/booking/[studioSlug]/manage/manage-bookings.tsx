"use client";

// "Gérer mes réservations" (V2-15, team answer #4).
//   - Not verified on this device → email + 6-digit code (same as step 2 of
//     the booking page; the confirmation email link signs in directly).
//   - Upcoming bookings with "Annuler": the confirm step says what happens
//     (free, pack kept, pack session used when late, paid session kept).
//   - Recent bookings below, cancelled ones flagged "tardive" when late.

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateFull, formatTimeRange } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CalendarIcon, MailCheckIcon, PhoneIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

type Effect = "free" | "pack_kept" | "pack_used" | "credit_pack" | "late_nothing_due";

interface MyBooking {
  id: string;
  reference: string | null;
  status: string;
  start_time: string | null;
  end_time: string | null;
  service: string | null;
  instructor: string | null;
  sale_type: string | null;
  payment_status: string | null;
  price_mad: number;
  formula: string | null;
  late_cancel: boolean;
  late_cancel_waived: boolean;
  cancellable: boolean;
  late: boolean;
  effect: Effect;
}

interface Props {
  entityId: string;
  studioSlug: string;
  studioPhone: string | null;
  currency: string;
  highlight: string | null;
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.success !== false, json };
};

export function ManageBookings({ entityId, studioSlug, studioPhone, currency, highlight }: Props) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const money = (n: number) => formatMoneyWhole(n, currency);

  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState<string | null>(null);
  const [data, setData] = useState<{ upcoming: MyBooking[]; past: MyBooking[]; freeHours: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Verify form
  const [input, setInput] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  // Cancel flow
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const errorText = (json: { message?: string; details?: { code?: string } }, fallback: string) => {
    const c = json?.details?.code;
    if (c && t.has(`manage.errors.${c}`)) return t(`manage.errors.${c}`);
    if (c && t.has(`steps.errors.${c}`)) return t(`steps.errors.${c}`);
    return json?.message || fallback;
  };

  const load = useCallback(async () => {
    const { ok, json } = await post("/api/booking/manage", { entityId });
    if (!ok) {
      setEmail(null);
      setData(null);
      return;
    }
    setEmail(json.data.email);
    setData({ upcoming: json.data.upcoming, past: json.data.past, freeHours: json.data.cancellation_free_hours });
  }, [entityId]);

  // Already verified on this device (code or the email link)?
  useEffect(() => {
    let alive = true;
    post("/api/booking/manage", { entityId })
      .then(({ ok, json }) => {
        if (!alive || !ok) return;
        setEmail(json.data.email);
        setData({ upcoming: json.data.upcoming, past: json.data.past, freeHours: json.data.cancellation_free_hours });
      })
      .catch(() => {})
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [entityId]);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { ok, json } = await post("/api/booking/verify/send", { email: input.trim(), entityId }).catch(() => ({
      ok: false,
      json: {},
    }));
    setBusy(false);
    if (!ok) return setError(errorText(json, t("steps.errors.generic")));
    setCodeSent(true);
    setCode("");
    setNotice(t("steps.codeSent", { email: input.trim() }));
  };

  const checkCode = async () => {
    setBusy(true);
    setError(null);
    const { ok, json } = await post("/api/booking/verify/check", { email: input.trim(), code: code.trim() }).catch(
      () => ({ ok: false, json: {} }),
    );
    if (!ok) {
      setBusy(false);
      return setError(errorText(json, t("steps.errors.CODE_INVALID")));
    }
    setNotice(null);
    await load();
    setBusy(false);
  };

  const forget = async () => {
    await fetch("/api/booking/me", { method: "DELETE" }).catch(() => {});
    setEmail(null);
    setData(null);
    setCodeSent(false);
    setInput("");
    setNotice(null);
  };

  const cancel = async (b: MyBooking) => {
    setCancelling(true);
    setError(null);
    const { ok, json } = await post("/api/booking/manage/cancel", { bookingId: b.id }).catch(() => ({
      ok: false,
      json: {},
    }));
    setCancelling(false);
    setConfirmId(null);
    if (!ok) {
      setError(errorText(json, t("steps.errors.generic")));
      await load();
      return;
    }
    setNotice(json.data.late ? t("manage.cancelledLate") : t("manage.cancelledFree"));
    await load();
  };

  const effectText = (b: MyBooking, hours: number) => {
    const key = b.effect === "late_nothing_due" && b.payment_status === "paid" ? "late_paid" : b.effect;
    return t(`manage.effect.${key}`, { hours });
  };

  const when = (b: MyBooking) =>
    b.start_time
      ? `${formatDateFull(b.start_time, locale)} · ${formatTimeRange(b.start_time, b.end_time ?? b.start_time)}`
      : "";

  const payment = (b: MyBooking) => {
    if (b.payment_status === "covered_by_pack") return t("manage.pay.pack", { formula: b.formula ?? "Pack" });
    if (b.payment_status === "paid") return t("manage.pay.paid");
    return t("manage.pay.toPay", { price: money(b.price_mad), formula: b.formula ?? t("steps.single") });
  };

  if (checking) return <p className="text-sm text-muted-foreground">{t("steps.loading")}</p>;

  // ---- Not verified on this device ----
  if (!email) {
    return (
      <div className="space-y-4 rounded-lg border p-5">
        <p className="text-sm text-muted-foreground">{t("manage.intro")}</p>
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("guestForm.emailLabel")}</label>
          <div className="mt-1 flex gap-2">
            <Input
              type="email"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setCodeSent(false);
              }}
              placeholder={t("guestForm.emailPlaceholder")}
              autoComplete="email"
            />
            <Button
              type="button"
              variant={codeSent ? "outline" : "default"}
              disabled={busy || !EMAIL_RE.test(input.trim())}
              onClick={sendCode}
              className="shrink-0"
            >
              {codeSent ? t("steps.resend") : t("steps.sendCode")}
            </Button>
          </div>
        </div>
        {codeSent && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              checkCode();
            }}
          >
            <label className="text-xs font-medium text-muted-foreground">{t("steps.codeLabel")}</label>
            <div className="mt-1 flex gap-2">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="font-mono tracking-[0.3em]"
              />
              <Button type="submit" disabled={busy || code.length !== 6} className="shrink-0">
                {t("steps.verify")}
              </Button>
            </div>
          </form>
        )}
        {notice && !error && <p className="text-xs text-muted-foreground">{notice}</p>}
        {error && <ErrorBox text={error} />}
      </div>
    );
  }

  // ---- Verified: list ----
  const upcoming = data?.upcoming ?? [];
  const past = data?.past ?? [];
  const hours = data?.freeHours ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
        <span className="flex items-center gap-2 text-sm">
          <MailCheckIcon className="size-4 text-emerald-600" />
          <span className="font-medium">{email}</span>
        </span>
        <button onClick={forget} className="text-xs text-muted-foreground underline underline-offset-2">
          {t("steps.notMe")}
        </button>
      </div>

      {notice && (
        <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" role="status">
          {notice}
        </p>
      )}
      {error && <ErrorBox text={error} />}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t("manage.upcoming")}</h2>
        {upcoming.length === 0 ? (
          <div className="rounded-lg border p-4 text-sm text-muted-foreground">
            {t("manage.noUpcoming")}{" "}
            <a href={`/booking/${studioSlug}`} className="font-medium text-primary underline underline-offset-2">
              {t("manage.bookOne")}
            </a>
          </div>
        ) : (
          upcoming.map((b) => (
            <div
              key={b.id}
              className={cn("space-y-3 rounded-lg border p-4", highlight && b.reference === highlight && "border-primary")}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{b.service ?? t("session.fallbackName")}</p>
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <CalendarIcon className="size-3.5" />
                    {when(b)}
                  </p>
                  {b.instructor && <p className="text-xs text-muted-foreground">{b.instructor}</p>}
                </div>
                {b.reference && (
                  <a
                    href={`/t/${b.reference}`}
                    className="shrink-0 text-xs font-medium text-primary underline underline-offset-2"
                  >
                    {t("manage.ticket")}
                  </a>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{payment(b)}</p>

              {confirmId === b.id ? (
                <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                  <p className={cn("text-sm", b.late && "text-amber-700 dark:text-amber-400")}>{effectText(b, hours)}</p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" disabled={cancelling} onClick={() => setConfirmId(null)}>
                      {t("manage.keep")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="flex-1"
                      disabled={cancelling}
                      onClick={() => cancel(b)}
                    >
                      {cancelling ? t("manage.cancelling") : t("manage.confirmCancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                b.cancellable && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full border-destructive/30 text-destructive hover:bg-destructive/5 hover:text-destructive"
                    onClick={() => {
                      setNotice(null);
                      setError(null);
                      setConfirmId(b.id);
                    }}
                  >
                    {t("manage.cancel")}
                  </Button>
                )
              )}
            </div>
          ))
        )}
        {upcoming.length > 0 && (
          <p className="text-xs text-muted-foreground">{t("manage.policy", { hours })}</p>
        )}
      </section>

      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold">{t("manage.past")}</h2>
          <ul className="divide-y rounded-lg border">
            {past.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span>
                  <span className="block font-medium">{b.service ?? t("session.fallbackName")}</span>
                  <span className="text-xs text-muted-foreground">{when(b)}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {b.status === "cancelled"
                    ? b.late_cancel && !b.late_cancel_waived
                      ? t("manage.status.lateCancel")
                      : t("manage.status.cancelled")
                    : t.has(`manage.status.${b.status}`)
                      ? t(`manage.status.${b.status}`)
                      : b.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {studioPhone && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <PhoneIcon className="size-3.5" />
          {t("manage.callStudio")}{" "}
          <a href={`tel:${studioPhone}`} className="font-medium underline underline-offset-2">
            {studioPhone}
          </a>
        </p>
      )}
    </div>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="rounded border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      {text}
    </div>
  );
}
