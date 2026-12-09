"use client";

// Public booking in 3 steps (v2.0.0, V2-13 — team answers 1c):
//   1. Séance     — what is being booked
//   2. Vous       — email confirmed by a 6-digit code (remembered 30 days on
//                   this device via an httpOnly cookie), phone required, name
//   3. Confirmer  — offer + recap (V2-14): the customer's pack is picked
//                   automatically; trial once per studio; a pack can be
//                   bought (paid at the studio); otherwise a single session
// All calls go through /api/booking/* route handlers so the verified-email
// token never reaches page JavaScript.

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CheckCircleIcon, CheckIcon, InfoIcon, MailCheckIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { SHOW_BOOKING_QR } from "@/lib/booking/qr";

interface Props {
  sessionId: string;
  entityId: string;
  serviceId: string;
  channelId: string;
  studioSlug: string;
  priceMad: number;
  currency: string;
}

const BOOKING_BASE = process.env.NEXT_PUBLIC_BOOKING_BASE_URL || "http://localhost:3001";
const EMAIL_RE = /^\S+@\S+\.\S+$/;

type Step = 1 | 2 | 3;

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

export function GuestBookingForm({ sessionId, entityId, serviceId, channelId, priceMad, currency }: Props) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const money = (n: number) => formatMoneyWhole(n, currency);
  const price = money(priceMad);

  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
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
  const [info, setInfo] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    bookingId: string;
    qrCode: string;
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
    setInfo(null);
    try {
      const { ok, json } = await post("/api/booking/verify/send", { email: email.trim(), entityId });
      if (!ok) return setError(errorText(json, t("steps.errors.generic")));
      setCodeSent(true);
      setCode("");
      setInfo(t("steps.codeSent", { email: email.trim() }));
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
      setInfo(null);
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
          setStep(2);
        }
        if (STALE_CHOICE.includes(code)) void loadOptions();
        return setError(errorText(json, t("guestForm.bookingFailed")));
      }
      setConfirmation({
        bookingId: json.data.bookingId,
        qrCode: json.data.qrCode,
        covered: json.data.paymentStatus === "covered_by_pack",
        due: money(Number(json.data.priceMadAtBooking ?? priceMad)),
      });
      // Re-render the session details above (places remaining) with the new count.
      router.refresh();
    } catch {
      setError(t("guestForm.networkError"));
    } finally {
      setBusy(false);
    }
  };

  if (confirmation) {
    return (
      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-6 text-center space-y-3">
        <CheckCircleIcon className="size-12 text-emerald-600 mx-auto" />
        <h2 className="text-lg font-semibold">{t("guestForm.confirmationTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {confirmation.covered
            ? t("steps.offer.confirmationCovered")
            : t.rich("guestForm.confirmationBody", {
                price: confirmation.due,
                strong: (chunks) => <strong className="text-foreground">{chunks}</strong>,
              })}
        </p>
        {SHOW_BOOKING_QR && confirmation.qrCode && (
          <div className="flex flex-col items-center gap-2 pt-2">
            <div className="rounded-lg bg-white p-3">
              <QRCodeSVG value={`${BOOKING_BASE}/t/${confirmation.qrCode}`} size={148} level="M" />
            </div>
            <p className="text-[11px] text-muted-foreground">{t("guestForm.qrHint")}</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {t("guestForm.reference")}{" "}
          <code className="font-mono">{confirmation.qrCode || confirmation.bookingId.slice(0, 8)}</code>
        </p>
        {SHOW_BOOKING_QR && confirmation.qrCode && (
          <a
            href={`${BOOKING_BASE}/t/${confirmation.qrCode}`}
            className="inline-block text-xs font-medium text-primary underline underline-offset-2"
          >
            {t("guestForm.viewTicket")}
          </a>
        )}
      </div>
    );
  }

  const contactValid = name.trim().length >= 2 && phone.replace(/\D/g, "").length >= 8;

  return (
    <div className="rounded-lg border p-5 space-y-5">
      {/* Step indicator */}
      <ol className="flex items-center gap-2 text-xs">
        {([1, 2, 3] as const).map((s, i) => (
          <li key={s} className="flex items-center gap-2 flex-1">
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                step > s && "border-primary bg-primary text-primary-foreground",
                step === s && "border-primary text-primary",
                step < s && "text-muted-foreground",
              )}
            >
              {step > s ? <CheckIcon className="size-3.5" /> : s}
            </span>
            <span className={cn("font-medium", step === s ? "text-foreground" : "text-muted-foreground")}>
              {t(`steps.labels.${s}`)}
            </span>
            {i < 2 && <span className="h-px flex-1 bg-border" />}
          </li>
        ))}
      </ol>

      {/* Step 1 — the session (details are shown above the form) */}
      {step === 1 && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("guestForm.subtitle", { price })}</p>
          <Button className="w-full" onClick={() => setStep(2)}>
            {t("steps.continue")}
          </Button>
        </div>
      )}

      {/* Step 2 — email (code) + contact */}
      {step === 2 && (
        <div className="space-y-4">
          {checkingDevice ? (
            <p className="text-sm text-muted-foreground">{t("steps.loading")}</p>
          ) : verifiedEmail ? (
            <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
              <span className="flex items-center gap-2 text-sm">
                <MailCheckIcon className="size-4 text-emerald-600" />
                <span>
                  <span className="block text-[11px] text-muted-foreground">{t("steps.verifiedAs")}</span>
                  <span className="font-medium">{verifiedEmail}</span>
                </span>
              </span>
              <button onClick={forgetEmail} className="text-xs text-muted-foreground underline underline-offset-2">
                {t("steps.notMe")}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">{t("guestForm.emailLabel")}</label>
                <div className="mt-1 flex gap-2">
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setCodeSent(false);
                    }}
                    placeholder={t("guestForm.emailPlaceholder")}
                    autoComplete="email"
                  />
                  <Button
                    type="button"
                    variant={codeSent ? "outline" : "default"}
                    disabled={busy || !EMAIL_RE.test(email.trim())}
                    onClick={sendCode}
                    className="shrink-0"
                  >
                    {codeSent ? t("steps.resend") : t("steps.sendCode")}
                  </Button>
                </div>
                {!codeSent && <p className="mt-1 text-[11px] text-muted-foreground">{t("steps.whyCode")}</p>}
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
            </div>
          )}

          {verifiedEmail && (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">{t("guestForm.nameLabel")}</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1"
                  autoComplete="name"
                  placeholder={t("guestForm.namePlaceholder")}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">{t("steps.phoneLabel")}</label>
                <Input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1"
                  autoComplete="tel"
                  placeholder={t("guestForm.phonePlaceholder")}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">
                  {t("guestForm.notesLabel")} <span className="text-[10px]">{t("guestForm.optional")}</span>
                </label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1"
                  placeholder={t("guestForm.notesPlaceholder")}
                />
              </div>
            </div>
          )}

          {info && !error && <p className="text-xs text-muted-foreground">{info}</p>}
          {error && <ErrorBox text={error} />}

          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              {t("steps.back")}
            </Button>
            <Button
              className="flex-1"
              disabled={!verifiedEmail || !contactValid}
              onClick={() => {
                setError(null);
                setStep(3);
                void loadOptions();
              }}
            >
              {t("steps.continue")}
            </Button>
          </div>
        </div>
      )}

      {/* Step 3 — offer + confirm */}
      {step === 3 && (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-xs font-medium text-muted-foreground">{t("steps.offer.title")}</p>
            {loadingOptions || !choice ? (
              <p className="text-sm text-muted-foreground">{t("steps.loading")}</p>
            ) : (
              <div className="space-y-2" role="radiogroup">
                {options?.pack_notice && (
                  <p className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
                    <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                    {t(`steps.offer.packNotice.${options.pack_notice.reason}`, {
                      label: options.pack_notice.label,
                      date:
                        "expires_at" in options.pack_notice
                          ? formatDate(options.pack_notice.expires_at, locale)
                          : "",
                      left: "left" in options.pack_notice ? options.pack_notice.left : 0,
                    })}
                  </p>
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
                {options?.trial && (
                  <OfferCard
                    active={sameChoice(choice, { type: "trial", offerId: options.trial.offer_id })}
                    disabled={!options.trial.eligible}
                    onSelect={() => setChoice({ type: "trial", offerId: options.trial!.offer_id })}
                    title={options.trial.name}
                    hint={
                      options.trial.eligible
                        ? t("steps.offer.trialHint")
                        : options.trial.status === "known"
                          ? t("steps.offer.trialKnown")
                          : t("steps.offer.trialUsed")
                    }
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
                {options?.pending_pack && (
                  <p className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
                    <InfoIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                    {t("steps.offer.pendingPack", { label: options.pending_pack.label })}
                  </p>
                )}
              </div>
            )}
          </div>
          <dl className="space-y-1 text-sm">
            {[
              [t("steps.recapName"), name.trim()],
              [t("steps.recapEmail"), verifiedEmail],
              [t("steps.recapPhone"), phone.trim()],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-medium text-right break-all">{v}</dd>
              </div>
            ))}
          </dl>
          {error && <ErrorBox text={error} />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(2)}>
              {t("steps.back")}
            </Button>
            <Button className="flex-1" disabled={busy || loadingOptions || !choice} onClick={reserve}>
              {busy
                ? t("guestForm.reserving")
                : choice?.type === "pack"
                  ? t("steps.offer.reserveWithPack")
                  : t("guestForm.reserveCta", { price: money(choicePrice(options, choice, priceMad)) })}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground text-center">{t("guestForm.terms")}</p>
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

function OfferCard({
  active,
  disabled,
  onSelect,
  title,
  hint,
  right,
}: {
  active: boolean;
  disabled?: boolean;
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
        "flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-colors",
        active ? "border-primary bg-primary/5" : "hover:bg-muted/50",
        disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
      )}
    >
      <span className="flex items-start gap-2.5">
        <span
          className={cn(
            "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
            active && "border-primary",
          )}
        >
          {active && <span className="size-2 rounded-full bg-primary" />}
        </span>
        <span>
          <span className="block text-sm font-medium">{title}</span>
          {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </span>
      </span>
      <span className="shrink-0 text-sm font-semibold tabular-nums">{right}</span>
    </button>
  );
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div className="rounded border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      {text}
    </div>
  );
}
