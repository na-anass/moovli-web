"use client";

// "Check-in du jour" (v2.0.0, V2-08): the desk's day view.
// Left: the day's sessions. Right: participants of the selected session with
// payment (à régler / payé / pack) and attendance (présent / absent), the
// "Encaisser" sheet, and "Clôturer la séance".
// Payment never blocks check-in; attendance and payment are independent.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BanknoteIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CreditCardIcon,
  LandmarkIcon,
  LockIcon,
  RotateCcwIcon,
  TicketIcon,
  UserXIcon,
  WalletIcon,
} from "lucide-react";
import { FormSheet } from "@/components/shared/form-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api/client";
import {
  studioApi,
  type DeskBooking,
  type DeskPaymentMethod,
  type DeskSaleKind,
  type DeskSession,
  type StudioOffer,
} from "@/lib/api/studio";
import { formatTime, localDateStr } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";

const METHODS: { id: DeskPaymentMethod; icon: React.ElementType }[] = [
  { id: "cash", icon: BanknoteIcon },
  { id: "card_tpe", icon: CreditCardIcon },
  { id: "transfer", icon: LandmarkIcon },
];

const shiftDay = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDateStr(d);
};

export function DeskDay({
  entityId,
  currency,
  onChanged,
}: {
  entityId: string;
  currency: string;
  /** Called after a desk action (check-in, payment…), e.g. to refresh the KPI cards. */
  onChanged?: () => void;
}) {
  const t = useTranslations("studioMain.desk");
  const locale = useLocale();
  const money = (v: number) => formatMoneyWhole(v, currency, locale);

  const [date, setDate] = useState(() => localDateStr(new Date()));
  const [sessions, setSessions] = useState<DeskSession[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offers, setOffers] = useState<StudioOffer[]>([]);

  const [collecting, setCollecting] = useState<DeskBooking | null>(null);
  const [choice, setChoice] = useState<{ kind: DeskSaleKind; offerId?: string }>({ kind: "single" });
  const [method, setMethod] = useState<DeskPaymentMethod>("cash");
  // Counter discount (V2-10): amount or %, reason required.
  const [discount, setDiscount] = useState({ on: false, type: "percent" as "percent" | "amount", value: "", reason: "" });
  const [closing, setClosing] = useState(false);

  const load = useCallback(
    async (keepSelection = true) => {
      setLoading(true);
      try {
        const res = await studioApi.getDeskDay(entityId, date);
        setSessions(res.data);
        setSelectedId((prev) =>
          keepSelection && prev && res.data.some((s) => s.id === prev) ? prev : res.data[0]?.id ?? null,
        );
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [entityId, date],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  useEffect(() => {
    studioApi
      .getOffers(entityId)
      .then((res) => setOffers(res.data))
      .catch(console.error);
  }, [entityId]);

  const selected = sessions.find((s) => s.id === selectedId) ?? null;

  /** Readable message for API refusals (codes from desk.service / checkinWindow). */
  const explain = (e: unknown) => {
    const code =
      e instanceof ApiRequestError ? (e.details as { code?: string } | undefined)?.code : undefined;
    const known = [
      "CHECKIN_TOO_EARLY",
      "CHECKIN_SESSION_ENDED",
      "SESSION_NOT_STARTED",
      "ALREADY_SETTLED",
      "TRIAL_ALREADY_USED",
      "TRIAL_NOT_NEW_CUSTOMER",
      "TRIAL_NOT_FOR_SERVICE",
      "NO_USABLE_PACK",
      "BOOKING_NOT_ACTIVE",
    ];
    return code && known.includes(code) ? t(`errors.${code}`) : (e as Error).message;
  };

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await load();
      onChanged?.();
      return true;
    } catch (e) {
      setError(explain(e));
      return false;
    } finally {
      setBusy(null);
    }
  };

  // Offers that apply to the booking being collected.
  const collectOptions = useMemo(() => {
    if (!collecting || !selected) return [];
    const serviceId = selected.service?.id;
    const opts: { kind: DeskSaleKind; offerId?: string; label: string; price: number; hint?: string; disabled?: boolean }[] = [
      { kind: "single", label: t("collect.single"), price: collecting.single_price_mad ?? collecting.price_mad },
    ];
    offers
      .filter((o) => o.kind === "trial" && serviceId && o.service_ids.includes(serviceId))
      .forEach((o) =>
        opts.push({
          kind: "trial",
          offerId: o.id,
          label: o.name,
          price: o.price_mad,
          // Same rule as the booking page and the customer page.
          disabled: collecting.trial_status !== "available",
          hint:
            collecting.trial_status === "used"
              ? t("collect.trialUsed")
              : collecting.trial_status === "known"
                ? t("collect.trialKnown")
                : t("collect.trialHint"),
        }),
      );
    offers
      .filter((o) => o.kind === "pack")
      .forEach((o) =>
        opts.push({
          kind: "pack",
          offerId: o.id,
          label: o.name,
          price: o.price_mad,
          hint: t("collect.packHint", { n: o.sessions_count }),
        }),
      );
    return opts;
  }, [collecting, selected, offers, t]);

  const chosen = collectOptions.find((o) => o.kind === choice.kind && o.offerId === choice.offerId);
  const discountValue = discount.on ? Math.max(0, Number(discount.value) || 0) : 0;
  const discountMad = chosen
    ? discount.type === "percent"
      ? Math.round(chosen.price * Math.min(discountValue, 100)) / 100
      : Math.min(discountValue, chosen.price)
    : 0;
  const toPay = chosen ? Math.max(0, chosen.price - discountMad) : 0;
  const discountInvalid = discount.on && discountValue > 0 && !discount.reason.trim();

  const paymentChip = (b: DeskBooking) => {
    if (b.payment_status === "covered_by_pack") {
      const pack = b.packs.find((p) => p.pack_id === b.customer_pack_id);
      return (
        <Badge variant="secondary" className="gap-1">
          <TicketIcon className="size-3" />
          {pack ? t("chips.packBalance", { remaining: pack.remaining, total: pack.sessions_total }) : t("chips.pack")}
        </Badge>
      );
    }
    if (b.payment_status === "paid") {
      return (
        <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700 gap-1">
          <CheckIcon className="size-3" />
          {t("chips.paid", { method: t(`methods.${b.sale?.payment_method ?? "cash"}`) })}
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
        {t("chips.toPay", { amount: money(b.price_mad) })}
      </Badge>
    );
  };

  const attendanceChip = (b: DeskBooking) =>
    b.attendance_status === "present" ? (
      <Badge className="bg-emerald-600 hover:bg-emerald-600">{t("chips.present")}</Badge>
    ) : b.attendance_status === "absent" ? (
      <Badge variant="destructive">{t("chips.absent")}</Badge>
    ) : null;

  const unmarkedCount = selected?.bookings.filter((b) => b.attendance_status === "unmarked").length ?? 0;
  const sessionStarted = selected ? new Date(selected.start_time).getTime() <= Date.now() : false;

  return (
    <div className="space-y-4">
      {/* Day picker */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => setDate((d) => shiftDay(d, -1))} aria-label={t("prevDay")}>
          <ChevronLeftIcon className="size-4" />
        </Button>
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
        />
        <Button variant="outline" size="icon" onClick={() => setDate((d) => shiftDay(d, 1))} aria-label={t("nextDay")}>
          <ChevronRightIcon className="size-4" />
        </Button>
        {date !== localDateStr(new Date()) && (
          <Button variant="ghost" size="sm" onClick={() => setDate(localDateStr(new Date()))}>
            {t("today")}
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</div>
      )}

      {!loading && sessions.length === 0 ? (
        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          {t("noSessions")}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          {/* Sessions */}
          <div className="space-y-2">
            {sessions.map((s) => {
              const present = s.bookings.filter((b) => b.attendance_status === "present").length;
              const toPay = s.bookings.filter((b) => b.payment_status === "to_pay").length;
              return (
                <button
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={cn(
                    "w-full rounded-xl border p-3 text-left transition",
                    s.id === selectedId ? "border-primary bg-primary/5" : "hover:bg-accent",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatTime(s.start_time, locale)} – {formatTime(s.end_time, locale)}
                    </span>
                    {s.closed_at && (
                      <Badge variant="outline" className="gap-1 text-[10px]">
                        <LockIcon className="size-2.5" />
                        {t("closed")}
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm mt-0.5 truncate">{s.service?.name}</p>
                  {s.provider?.name && <p className="text-xs text-muted-foreground truncate">{s.provider.name}</p>}
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {t("sessionStats", { booked: s.bookings.length, capacity: s.capacity, present })}
                    {toPay > 0 && <span className="text-amber-700"> · {t("toPayCount", { n: toPay })}</span>}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Participants */}
          {selected && (
            <div className="rounded-xl border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
                <div>
                  <p className="font-semibold text-sm">{selected.service?.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatTime(selected.start_time, locale)} – {formatTime(selected.end_time, locale)}
                  </p>
                </div>
                {!selected.closed_at && sessionStarted && (
                  <Button size="sm" variant="outline" onClick={() => setClosing(true)}>
                    <LockIcon className="size-3.5 mr-1.5" />
                    {t("close.action")}
                  </Button>
                )}
              </div>

              {selected.bookings.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t("noParticipants")}</p>
              ) : (
                <ul className="divide-y">
                  {selected.bookings.map((b) => {
                    const canUsePack = b.payment_status === "to_pay" && b.packs.length > 0;
                    const settled = b.payment_status === "paid" || b.payment_status === "covered_by_pack";
                    return (
                      <li key={b.id} className="flex flex-wrap items-center gap-3 p-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{b.name}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {[b.phone, b.email].filter(Boolean).join(" · ")}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {paymentChip(b)}
                            {attendanceChip(b)}
                            {canUsePack && (
                              <span className="text-[11px] text-muted-foreground">
                                {t("chips.hasPack", {
                                  remaining: b.packs[0].remaining,
                                  total: b.packs[0].sessions_total,
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {b.attendance_status === "unmarked" ? (
                            <>
                              <Button
                                size="sm"
                                disabled={busy === b.id}
                                onClick={() => run(b.id, () => studioApi.setAttendance(entityId, b.id, "present"))}
                              >
                                <CheckIcon className="size-3.5 mr-1" />
                                {t("actions.present")}
                              </Button>
                              {sessionStarted && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy === b.id}
                                  onClick={() => run(b.id, () => studioApi.setAttendance(entityId, b.id, "absent"))}
                                >
                                  <UserXIcon className="size-3.5 mr-1" />
                                  {t("actions.absent")}
                                </Button>
                              )}
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy === b.id}
                              onClick={() => run(b.id, () => studioApi.setAttendance(entityId, b.id, "unmarked"))}
                            >
                              <RotateCcwIcon className="size-3.5 mr-1" />
                              {t("actions.reset")}
                            </Button>
                          )}
                          {canUsePack && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === b.id}
                              onClick={() => run(b.id, () => studioApi.usePack(entityId, b.id))}
                            >
                              <TicketIcon className="size-3.5 mr-1" />
                              {t("actions.usePack")}
                            </Button>
                          )}
                          {!settled && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === b.id}
                              onClick={() => {
                                setCollecting(b);
                                // Preselect what the customer chose online (V2-14).
                                setChoice(
                                  b.offer_id && b.sale_type && !(b.sale_type === "trial" && b.trial_status !== "available")
                                    ? { kind: b.sale_type, offerId: b.offer_id }
                                    : { kind: "single" },
                                );
                                setMethod("cash");
                                setDiscount({ on: false, type: "percent", value: "", reason: "" });
                              }}
                            >
                              <WalletIcon className="size-3.5 mr-1" />
                              {t("actions.collect")}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Encaisser */}
      <FormSheet
        open={!!collecting}
        onOpenChange={(o) => !o && setCollecting(null)}
        title={t("collect.title")}
        subtitle={collecting?.name}
        icon={WalletIcon}
        iconAccent="emerald"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCollecting(null)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={!chosen || busy === "collect" || discountInvalid}
              onClick={async () => {
                if (!collecting || !chosen) return;
                const ok = await run("collect", () =>
                  studioApi.collectPayment(entityId, collecting.id, {
                    kind: chosen.kind,
                    offer_id: chosen.offerId,
                    method,
                    discount:
                      discountMad > 0
                        ? { type: discount.type, value: discountValue, reason: discount.reason.trim() }
                        : null,
                  }),
                );
                if (ok) setCollecting(null);
              }}
            >
              {chosen ? t("collect.confirm", { amount: money(toPay) }) : t("collect.confirmEmpty")}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("collect.what")}</p>
            {collectOptions.map((o) => {
              const active = choice.kind === o.kind && choice.offerId === o.offerId;
              return (
                <button
                  key={`${o.kind}-${o.offerId ?? "single"}`}
                  onClick={() => setChoice({ kind: o.kind, offerId: o.offerId })}
                  disabled={o.disabled}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2.5 text-left flex items-center justify-between gap-3",
                    active ? "border-primary bg-primary/5" : "hover:bg-accent",
                    o.disabled && "cursor-not-allowed opacity-50 hover:bg-transparent",
                  )}
                >
                  <span>
                    <span className="text-sm font-medium block">{o.label}</span>
                    {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(o.price)}</span>
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("collect.how")}</p>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => setMethod(id)}
                  className={cn(
                    "rounded-lg border px-2 py-3 text-xs font-medium flex flex-col items-center gap-1.5",
                    method === id ? "border-primary bg-primary/5" : "hover:bg-accent",
                  )}
                >
                  <Icon className="size-4" />
                  {t(`methods.${id}`)}
                </button>
              ))}
            </div>
          </div>
          {/* Counter discount (V2-10) */}
          <div className="space-y-2 rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={discount.on}
                onChange={(e) => setDiscount({ ...discount, on: e.target.checked })}
              />
              {t("collect.discount")}
            </label>
            {discount.on && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={discount.value}
                    onChange={(e) => setDiscount({ ...discount, value: e.target.value })}
                    className="w-28 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                  />
                  <select
                    value={discount.type}
                    onChange={(e) => setDiscount({ ...discount, type: e.target.value as "percent" | "amount" })}
                    className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                  >
                    <option value="percent">%</option>
                    <option value="amount">{currency}</option>
                  </select>
                </div>
                <input
                  value={discount.reason}
                  placeholder={t("collect.discountReason")}
                  onChange={(e) => setDiscount({ ...discount, reason: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                />
                {chosen && discountMad > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {t("collect.discountSummary", {
                      catalog: money(chosen.price),
                      discount: money(discountMad),
                      total: money(toPay),
                    })}
                  </p>
                )}
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t("collect.receiptHint")}</p>
          {error && collecting && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{error}</div>
          )}
        </div>
      </FormSheet>

      {/* Clôturer */}
      <FormSheet
        open={closing}
        onOpenChange={setClosing}
        title={t("close.title")}
        icon={LockIcon}
        iconAccent="slate"
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosing(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy === "close"}
              onClick={async () => {
                if (!selected) return;
                const ok = await run("close", () => studioApi.closeSession(entityId, selected.id, true));
                if (ok) setClosing(false);
              }}
            >
              {t("close.confirm")}
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <p>
            {unmarkedCount > 0 ? t("close.withUnmarked", { n: unmarkedCount }) : t("close.allMarked")}
          </p>
          <p className="text-xs text-muted-foreground">{t("close.hint")}</p>
        </div>
      </FormSheet>
    </div>
  );
}
