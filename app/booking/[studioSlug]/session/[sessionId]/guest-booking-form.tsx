"use client";

// Public booking in 2 steps (v2.0.0 booking-flow UI; rules from V2-13/14):
//   1. Vos coordonnées — email confirmed by a 6-digit code (remembered 30 days
//                        on this device via an httpOnly cookie), name, phone
//   2. Confirmation    — offer + what to pay (V2-14): the customer's pack is
//                        picked automatically; trial once per studio; a pack
//                        can be bought (paid at the studio); else a single
// The class itself is chosen on the planning ("Réserver"), so it is not a step.
// All calls go through /api/booking/* route handlers so the verified-email
// token never reaches page JavaScript. No QR on the confirmation: the
// reference is enough (team decision); remaining places are never shown.

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, studioInstantMs } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CalendarPlusIcon, CheckIcon, InfoIcon, MapPinIcon, WalletIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

interface Props {
  sessionId: string;
  entityId: string;
  serviceId: string;
  channelId: string;
  studioSlug: string;
  priceMad: number;
  currency: string;
  /** Recap card of the class, shown on every step. */
  summary?: ReactNode;
  /** For "Add to calendar". */
  calendar?: { title: string; startTime: string; endTime: string; location: string | null };
  studioName?: string;
  studioAddress?: string | null;
  /** "Back to schedule" — closes the sheet; falls back to the planning link. */
  onDone?: () => void;
  className?: string;
}

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const RESEND_SECONDS = 30;

type Step = 1 | 2;

interface OfferOptions {
  single: { price: number };
  trial: { offer_id: string; name: string; price: number; eligible: boolean; status?: "available" | "used" | "known" } | null;
  packs: { pack_id: string; label: string; available: number; sessions_total: number; expires_at: string | null }[];
  pack_offers: { offer_id: string; name: string; price: number; sessions: number; validity_days: number | null }[];
  pending_pack: { label: string } | null;
  /** Why the customer's pack can't cover this session (#22, #23). */
  pack_notice:
    | { reason: "expires_before"; label: string; expires_at: string }
    | { reason: "all_booked"; label: string }
    | { reason: "expired"; label: string; expires_at: string; left: number }
    | { reason: "exhausted"; label: string }
    | null;
}
type Choice =
  | { type: "single" }
  | { type: "trial"; offerId: string }
  | { type: "pack"; packId: string }
  | { type: "buy_pack"; offerId: string };
const sameChoice = (a: Choice | null, b: Choice) => JSON.stringify(a) === JSON.stringify(b);
/** Errors that mean the options changed: reload them. */
const STALE_CHOICE = ["TRIAL_ALREADY_USED", "TRIAL_NOT_NEW_CUSTOMER", "NO_USABLE_PACK", "PACK_UNPAID", "OFFER_INVALID"];

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.success !== false, json };
};

/** Studio wall clock (= UTC) → iCalendar UTC stamp. */
const icsStamp = (value: string) =>
  new Date(studioInstantMs(value)).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");

const downloadIcs = (c: NonNullable<Props["calendar"]>, uid: string) => {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Moovli//Booking//FR",
    "BEGIN:VEVENT",
    `UID:${uid}@moovli.app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART:${icsStamp(c.startTime)}`,
    `DTEND:${icsStamp(c.endTime)}`,
    `SUMMARY:${icsText(c.title)}`,
    ...(c.location ? [`LOCATION:${icsText(c.location)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "moovli-booking.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function GuestBookingForm({
  sessionId,
  entityId,
  serviceId,
  channelId,
  studioSlug,
  priceMad,
  currency,
  summary,
  calendar,
  studioName,
  studioAddress,
  onDone,
  className,
}: Props) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const money = (n: number) => formatMoneyWhole(n, currency);
  const price = money(priceMad);

  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  // Code input: resend is allowed again after RESEND_SECONDS.
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [checkingDevice, setCheckingDevice] = useState(true);

  // Step 2 — email + code
  const [email, setEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  // Step 2 — contact
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    bookingId: string;
    reference: string;
    covered: boolean;
    due: string;
  } | null>(null);

  // Step 3 — offer
  const [options, setOptions] = useState<OfferOptions | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [loadingOptions, setLoadingOptions] = useState(false);

  const loadOptions = useCallback(async () => {
    setLoadingOptions(true);
    try {
      const { ok, json } = await post("/api/booking/offers", { entityId, sessionId, phone: phone.trim() });
      if (!ok) {
        setOptions(null);
        setChoice({ type: "single" });
        return;
      }
      const o = json.data as OfferOptions;
      setOptions(o);
      // A usable pack is used by default (expiring first).
      setChoice(o.packs[0] ? { type: "pack", packId: o.packs[0].pack_id } : { type: "single" });
    } catch {
      setChoice({ type: "single" });
    } finally {
      setLoadingOptions(false);
    }
  }, [entityId, sessionId, phone]);

  // Is an email already verified on this device?
  useEffect(() => {
    let alive = true;
    fetch(`/api/booking/me?entityId=${entityId}`)
      .then((r) => r.json())
      .then((json) => {
        if (!alive || !json?.data?.email) return;
        setVerifiedEmail(json.data.email);
        setEmail(json.data.email);
        if (json.data.name) setName(json.data.name);
        if (json.data.phone) setPhone(json.data.phone);
      })
      .catch(() => {})
      .finally(() => alive && setCheckingDevice(false));
    return () => {
      alive = false;
    };
  }, [entityId]);

  const errorText = (json: { message?: string; details?: { code?: string } }, fallback: string) => {
    const c = json?.details?.code;
    return c && t.has(`steps.errors.${c}`) ? t(`steps.errors.${c}`) : json?.message || fallback;
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const { ok, json } = await post("/api/booking/verify/send", { email: email.trim(), entityId });
      if (!ok) return setError(errorText(json, t("steps.errors.generic")));
      setCodeSent(true);
      setCode("");
      setResendIn(RESEND_SECONDS);
    } catch {
      setError(t("guestForm.networkError"));
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const { ok, json } = await post("/api/booking/verify/check", { email: email.trim(), code: code.trim() });
      if (!ok) return setError(errorText(json, t("steps.errors.CODE_INVALID")));
      setVerifiedEmail(json.data.email);
        // Prefill what the studio already knows about this customer.
      const me = await fetch(`/api/booking/me?entityId=${entityId}`).then((r) => r.json()).catch(() => null);
      if (me?.data?.name && !name) setName(me.data.name);
      if (me?.data?.phone && !phone) setPhone(me.data.phone);
    } catch {
      setError(t("guestForm.networkError"));
    } finally {
      setBusy(false);
    }
  };

  const forgetEmail = async () => {
    await fetch("/api/booking/me", { method: "DELETE" }).catch(() => {});
    setVerifiedEmail(null);
    setCodeSent(false);
    setCode("");
    setEmail("");
    setName("");
    setPhone("");
  };

  const reserve = async () => {
    if (!verifiedEmail) return;
    setBusy(true);
    setError(null);
    try {
      const { ok, json } = await post("/api/booking/reserve", {
        sessionId,
        entityId,
        serviceId,
        channelId,
        guestEmail: verifiedEmail,
        guestName: name.trim(),
        guestPhone: phone.trim(),
        notes: notes.trim() || undefined,
        choice: choice ?? { type: "single" },
      });
      if (!ok) {
        const code = json?.details?.code;
        if (code === "EMAIL_NOT_VERIFIED") {
          setVerifiedEmail(null);
          setStep(1);
        }
        if (STALE_CHOICE.includes(code)) void loadOptions();
        return setError(errorText(json, t("guestForm.bookingFailed")));
      }
      setConfirmation({
        bookingId: json.data.bookingId,
        reference: json.data.qrCode,
        covered: json.data.paymentStatus === "covered_by_pack",
        due: money(Number(json.data.priceMadAtBooking ?? priceMad)),
      });
      // Refresh the planning behind (a now-full class shows "Complet").
      router.refresh();
    } catch {
      setError(t("guestForm.networkError"));
    } finally {
      setBusy(false);
    }
  };

  if (confirmation) {
    const mapsUrl =
      studioAddress &&
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([studioName, studioAddress].filter(Boolean).join(", "))}`;
    return (
      <div className={cn("flex flex-1 flex-col gap-4", className)}>
        <div className="space-y-2 pt-2">
          <span className="flex size-11 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
            <CheckIcon className="size-5" />
          </span>
          <h2 className="text-xl font-bold">{t("flow.bookedTitle")}</h2>
          {verifiedEmail && (
            <p className="text-sm text-muted-foreground">
              {t.rich("flow.sentTo", {
                email: verifiedEmail,
                strong: (chunks) => <strong className="font-medium text-foreground">{chunks}</strong>,
              })}
            </p>
          )}
        </div>
        {summary}
        {studioAddress && (
          <div className="flex items-start gap-2.5 rounded-xl border px-4 py-3">
            <MapPinIcon className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0 text-sm">
              {studioName && <p className="font-medium">{studioName}</p>}
              <p className="text-xs text-muted-foreground">{studioAddress}</p>
              {mapsUrl && (
                <a href={mapsUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-medium text-primary">
                  {t("flow.directions")} →
                </a>
              )}
            </div>
          </div>
        )}
        <PayNote covered={confirmation.covered} amount={confirmation.due} />
        <div className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm">
          <span className="text-muted-foreground">{t("flow.reference")}</span>
          <code className="font-mono text-sm font-semibold">{confirmation.reference || confirmation.bookingId.slice(0, 8)}</code>
        </div>
        <div className="mt-auto space-y-2 pt-2">
          {calendar && (
            <Button variant="outline" className="h-11 w-full" onClick={() => downloadIcs(calendar, confirmation.bookingId)}>
              <CalendarPlusIcon className="size-4" /> {t("flow.addToCalendar")}
            </Button>
          )}
          {onDone ? (
            <Button className="h-11 w-full" onClick={onDone}>
              {t("flow.backToSchedule")}
            </Button>
          ) : (
            <Button asChild className="h-11 w-full">
              <Link href={`/booking/${studioSlug}`}>{t("flow.backToSchedule")}</Link>
            </Button>
          )}
        </div>
      </div>
    );
  }

  const contactValid = name.trim().length >= 2 && phone.replace(/\D/g, "").length >= 8;
  const goConfirm = () => {
    setError(null);
    setStep(2);
    void loadOptions();
  };

  // ---- Footer action for the current state ---------------------------------
  let cta: ReactNode = null;
  if (step === 1 && !checkingDevice) {
    if (!verifiedEmail && !codeSent) {
      cta = (
        <Button className="h-11 w-full" disabled={busy || !EMAIL_RE.test(email.trim())} onClick={sendCode}>
          {t("steps.sendCode")}
        </Button>
      );
    } else if (!verifiedEmail) {
      cta = (
        <Button className="h-11 w-full" disabled={busy || code.length !== 6} onClick={checkCode}>
          {t("steps.verify")}
        </Button>
      );
    } else {
      cta = (
        <Button className="h-11 w-full" disabled={!contactValid} onClick={goConfirm}>
          {t("steps.continue")}
        </Button>
      );
    }
  } else if (step === 2) {
    cta = (
      <>
        <Button className="h-11 w-full" disabled={busy || loadingOptions || !choice} onClick={reserve}>
          {busy
            ? t("guestForm.reserving")
            : choice?.type === "pack"
              ? t("flow.confirmPack")
              : t("flow.confirmCta", { price: money(choicePrice(options, choice, priceMad)) })}
        </Button>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">{t("guestForm.terms")}</p>
      </>
    );
  }

  // Unavailable trial goes last; everything usable comes first.
  const trialUsable = options?.trial?.eligible;

  return (
    <div className={cn("flex flex-1 flex-col gap-4", className)}>
      {/* Progress */}
      <div className="grid grid-cols-2 gap-2">
        {(["details", "confirm"] as const).map((k, i) => (
          <div key={k} className="space-y-1.5">
            <div className={cn("h-1 rounded-full", step >= i + 1 ? "bg-primary" : "bg-muted")} />
            <p className={cn("text-[11px] font-medium", step === i + 1 ? "text-foreground" : step > i + 1 ? "text-primary" : "text-muted-foreground")}>
              {i + 1}. {t(`flow.steps.${k}`)}
            </p>
          </div>
        ))}
      </div>

      {summary}

      {/* Step 1 — email (code) + contact */}
      {step === 1 && (
        <div className="space-y-4">
          {checkingDevice ? (
            <p className="text-sm text-muted-foreground">{t("steps.loading")}</p>
          ) : !verifiedEmail && !codeSent ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (EMAIL_RE.test(email.trim()) && !busy) void sendCode();
              }}
            >
              <div>
                <h2 className="text-lg font-bold">{t("flow.emailTitle")}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{t("flow.emailBody")}</p>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">{t("steps.recapEmail")}</span>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("guestForm.emailPlaceholder")}
                  autoComplete="email"
                  className="h-11"
                />
              </label>
            </form>
          ) : !verifiedEmail ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === 6 && !busy) void checkCode();
              }}
            >
              <div>
                <h2 className="text-lg font-bold">{t("flow.codeTitle")}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {t.rich("flow.codeBody", {
                    email: email.trim(),
                    strong: (chunks) => <strong className="font-medium text-foreground">{chunks}</strong>,
                  })}
                </p>
              </div>
              <CodeInput
                value={code}
                invalid={Boolean(error)}
                label={t("steps.codeLabel")}
                onChange={(v) => {
                  setCode(v);
                  if (error) setError(null);
                }}
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                {resendIn > 0 ? (
                  <span className="text-muted-foreground">{t("flow.resendIn", { s: resendIn })}</span>
                ) : (
                  <button type="button" disabled={busy} onClick={sendCode} className="font-medium text-primary hover:underline">
                    {t("flow.resend")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCodeSent(false);
                    setCode("");
                    setError(null);
                  }}
                  className="font-medium text-primary hover:underline"
                >
                  {t("flow.changeEmail")}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{verifiedEmail}</p>
                  <p className="text-xs text-muted-foreground">{t("flow.verified")}</p>
                </div>
                <button onClick={forgetEmail} className="shrink-0 whitespace-nowrap text-xs font-medium text-primary hover:underline">
                  {t("flow.notYou")}
                </button>
              </div>
              <h2 className="pt-1 text-lg font-bold">{t("flow.detailsTitle")}</h2>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">{t("guestForm.nameLabel")}</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  placeholder={t("guestForm.namePlaceholder")}
                  className="h-11"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">{t("steps.phoneLabel")}</span>
                <Input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  placeholder={t("guestForm.phonePlaceholder")}
                  className="h-11"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium">
                  {t("guestForm.notesLabel")} <span className="font-normal text-muted-foreground">{t("guestForm.optional")}</span>
                </span>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("guestForm.notesPlaceholder")}
                  className="h-11"
                />
              </label>
            </div>
          )}
          {error && <ErrorText text={error} />}
        </div>
      )}

      {/* Step 2 — offer + confirm */}
      {step === 2 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold">{t("flow.howTitle")}</h2>
          {loadingOptions || !choice ? (
            <p className="text-sm text-muted-foreground">{t("steps.loading")}</p>
          ) : (
            <div className="space-y-2" role="radiogroup">
              {options?.pack_notice && (
                <Notice>
                  {t(`steps.offer.packNotice.${options.pack_notice.reason}`, {
                    label: options.pack_notice.label,
                    date: "expires_at" in options.pack_notice ? formatDate(options.pack_notice.expires_at, locale) : "",
                    left: "left" in options.pack_notice ? options.pack_notice.left : 0,
                  })}
                </Notice>
              )}
              {options?.packs.map((p) => (
                <OfferCard
                  key={p.pack_id}
                  active={sameChoice(choice, { type: "pack", packId: p.pack_id })}
                  onSelect={() => setChoice({ type: "pack", packId: p.pack_id })}
                  title={t("steps.offer.usePack", { label: p.label })}
                  hint={[
                    t("steps.offer.packLeft", { n: p.available }),
                    p.expires_at ? t("steps.offer.packExpires", { date: formatDate(p.expires_at, locale) }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  right={t("steps.offer.included")}
                />
              ))}
              {options?.trial && trialUsable && (
                <OfferCard
                  active={sameChoice(choice, { type: "trial", offerId: options.trial.offer_id })}
                  onSelect={() => setChoice({ type: "trial", offerId: options.trial!.offer_id })}
                  title={options.trial.name}
                  hint={t("steps.offer.trialHint")}
                  right={money(options.trial.price)}
                />
              )}
              <OfferCard
                active={sameChoice(choice, { type: "single" })}
                onSelect={() => setChoice({ type: "single" })}
                title={t("steps.single")}
                hint={t("session.payAtStudioShort")}
                right={price}
              />
              {options?.pack_offers.map((o) => (
                <OfferCard
                  key={o.offer_id}
                  active={sameChoice(choice, { type: "buy_pack", offerId: o.offer_id })}
                  onSelect={() => setChoice({ type: "buy_pack", offerId: o.offer_id })}
                  title={t("steps.offer.buyPack", { name: o.name })}
                  hint={[
                    t("steps.offer.packSessions", { n: o.sessions }),
                    o.validity_days ? t("steps.offer.packValidity", { days: o.validity_days }) : null,
                    t("steps.offer.buyPackHint"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  right={money(o.price)}
                />
              ))}
              {options?.trial && !trialUsable && (
                <OfferCard
                  active={false}
                  disabled
                  tag={t("flow.unavailable")}
                  onSelect={() => {}}
                  title={options.trial.name}
                  hint={options.trial.status === "known" ? t("steps.offer.trialKnown") : t("steps.offer.trialUsed")}
                  right={money(options.trial.price)}
                />
              )}
              {options?.pending_pack && (
                <Notice>{t("steps.offer.pendingPack", { label: options.pending_pack.label })}</Notice>
              )}
            </div>
          )}
          {choice && !loadingOptions && (
            <PayNote covered={choice.type === "pack"} amount={money(choicePrice(options, choice, priceMad))} />
          )}
          <div className="flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{name.trim()}</p>
              <p className="truncate text-xs text-muted-foreground">
                {phone.trim()} · {verifiedEmail}
              </p>
            </div>
            <button type="button" onClick={() => setStep(1)} className="shrink-0 text-xs font-medium text-primary hover:underline">
              {t("flow.edit")}
            </button>
          </div>
          {error && <ErrorText text={error} />}
        </div>
      )}

      {cta && (
        <div className="sticky bottom-0 -mx-5 mt-auto border-t bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pb-0">
          {cta}
        </div>
      )}
    </div>
  );
}

/** Amount to pay at the studio for the chosen offer. */
function choicePrice(options: OfferOptions | null, choice: Choice | null, fallback: number): number {
  if (!options || !choice) return fallback;
  if (choice.type === "trial") return options.trial?.price ?? fallback;
  if (choice.type === "buy_pack") return options.pack_offers.find((o) => o.offer_id === choice.offerId)?.price ?? fallback;
  if (choice.type === "pack") return 0;
  return options.single.price;
}

/** 6 boxes over one real input: paste, SMS/e-mail autofill and backspace just work. */
function CodeInput({
  value,
  onChange,
  invalid,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  label: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <div className="relative">
      <input
        aria-label={label}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        value={value}
        placeholder="123456"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 outline-none"
      />
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const current = focused && (i === value.length || (i === 5 && value.length === 6));
          return (
            <div
              key={i}
              className={cn(
                "flex h-12 items-center justify-center rounded-xl border text-lg font-semibold tabular-nums transition-colors",
                invalid ? "border-destructive/60" : current ? "border-primary ring-2 ring-primary/20" : "border-input",
              )}
            >
              {value[i] ?? ""}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PayNote({ covered, amount }: { covered: boolean; amount: string }) {
  const t = useTranslations("booking");
  return covered ? (
    <div className="flex items-start gap-2.5 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm">
      <CheckIcon className="mt-0.5 size-4 shrink-0 text-emerald-600" />
      <div>
        <p className="font-medium text-emerald-700 dark:text-emerald-400">{t("flow.nothingToPay")}</p>
        <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80">{t("flow.coveredByPack")}</p>
      </div>
    </div>
  ) : (
    <div className="flex items-center gap-2.5 rounded-xl bg-primary/10 px-4 py-3 text-sm">
      <WalletIcon className="size-4 shrink-0 text-primary" />
      <p className="font-medium text-primary">{t("flow.payAtStudio", { price: amount })}</p>
    </div>
  );
}

function OfferCard({
  active,
  disabled,
  tag,
  onSelect,
  title,
  hint,
  right,
}: {
  active: boolean;
  disabled?: boolean;
  tag?: string;
  onSelect: () => void;
  title: string;
  hint?: string;
  right: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex w-full items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors",
        active ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50",
        disabled && "cursor-not-allowed bg-muted/30 opacity-60 hover:bg-muted/30",
      )}
    >
      <span className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            active && "border-primary",
          )}
        >
          {active && <span className="size-2 rounded-full bg-primary" />}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
            {title}
            {tag && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{tag}</span>
            )}
          </span>
          {hint && <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{right}</span>
    </button>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 rounded-xl bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
      <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function ErrorText({ text }: { text: string }) {
  return <p className="text-sm font-medium text-destructive">{text}</p>;
}
