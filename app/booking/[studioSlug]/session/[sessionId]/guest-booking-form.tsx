"use client";

// Public booking in 3 steps (v2.0.0, V2-13 — team answers 1c):
//   1. Séance     — what is being booked
//   2. Vous       — email confirmed by a 6-digit code (remembered 30 days on
//                   this device via an httpOnly cookie), phone required, name
//   3. Confirmer  — offer + recap (V2-14 adds pack / trial choices here)
// All calls go through /api/booking/* route handlers so the verified-email
// token never reaches page JavaScript.

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CheckCircleIcon, CheckIcon, MailCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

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
  const price = formatMoneyWhole(priceMad, currency);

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
  const [confirmation, setConfirmation] = useState<{ bookingId: string; qrCode: string } | null>(null);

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
      });
      if (!ok) {
        if (json?.details?.code === "EMAIL_NOT_VERIFIED") {
          setVerifiedEmail(null);
          setStep(2);
        }
        return setError(errorText(json, t("guestForm.bookingFailed")));
      }
      setConfirmation({ bookingId: json.data.bookingId, qrCode: json.data.qrCode });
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
          {t.rich("guestForm.confirmationBody", {
            price,
            strong: (chunks) => <strong className="text-foreground">{chunks}</strong>,
          })}
        </p>
        {confirmation.qrCode && (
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
        {confirmation.qrCode && (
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
          <div className="rounded-md border px-3 py-2.5 flex items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-medium">{t("steps.single")}</span>
              <span className="text-xs text-muted-foreground">{t("session.payAtStudioShort")}</span>
            </span>
            <span className="text-sm font-semibold tabular-nums">{price}</span>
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
            <Button className="flex-1" disabled={busy} onClick={reserve}>
              {busy ? t("guestForm.reserving") : t("guestForm.reserveCta", { price })}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground text-center">{t("guestForm.terms")}</p>
        </div>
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
