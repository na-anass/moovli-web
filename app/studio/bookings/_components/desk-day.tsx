"use client";

// "Check-in du jour" (v2.0.0, V2-08): the desk's day view.
// Left: the day's sessions. Right: participants of the selected session with
// payment (à régler / payé / pack) and attendance (présent / absent), the
// "Encaisser" sheet, and "Clôturer la séance".
// Payment never blocks check-in; attendance and payment are independent.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BanIcon,
  BanknoteIcon,
  CheckCheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CreditCardIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
  LockIcon,
  SearchIcon,
  WalletIcon,
} from "lucide-react";
import { FormSheet } from "@/components/shared/form-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api/client";
import {
  studioApi,
  type DeskAttendance,
  type DeskBooking,
  type DeskPaymentMethod,
  type DeskSaleKind,
  type DeskSession,
  type StudioOffer,
} from "@/lib/api/studio";
import { formatStudioClock, formatTime, localDateStr, studioInstantMs, studioTodayStr } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ParticipantCard, ParticipantRow, type ParticipantContext } from "./desk-participants";

const VIEW_KEY = "moovli.desk.view";
type DeskView = "grid" | "list";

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

  const [date, setDate] = useState(() => studioTodayStr());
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

  // Grid (touch, tap a card) or list (mouse, big classes): remembered per device.
  const [view, setView] = useState<DeskView>("grid");
  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_KEY);
    if (saved === "grid" || saved === "list") setView(saved);
  }, []);
  const changeView = (v: DeskView) => {
    setView(v);
    window.localStorage.setItem(VIEW_KEY, v);
  };
  const [search, setSearch] = useState("");
  const [cancelling, setCancelling] = useState<DeskBooking | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  // Last attendance change, with "Annuler" (undo) for a few seconds.
  const [undo, setUndo] = useState<{ text: string; revert: () => void } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const id = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(id);
  }, [undo]);
  // Re-render every minute: check-in opens / session starts while the page is open.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  const load = useCallback(
    async () => {
      setLoading(true);
      try {
        const res = await studioApi.getDeskDay(entityId, date);
        setSessions(res.data);
        // Keep the session the user picked (a late response must not undo a click);
        // otherwise default to the session running now or the next one.
        setSelectedId((prev) => {
          if (prev && res.data.some((s) => s.id === prev)) return prev;
          const current = res.data.find((s) => studioInstantMs(s.end_time) > Date.now());
          return (current ?? res.data[0])?.id ?? null;
        });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [entityId, date],
  );

  useEffect(() => {
    load();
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
      "BOOKING_NOT_CANCELLABLE",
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

  /** Change attendance right away on screen, then on the server (reverted on error). */
  const setLocalAttendance = (ids: string[], value: DeskAttendance) =>
    setSessions((list) =>
      list.map((s) => ({
        ...s,
        bookings: s.bookings.map((b) =>
          ids.includes(b.id)
            ? { ...b, attendance_status: value, checked_in_at: value === "present" ? new Date().toISOString() : null }
            : b,
        ),
      })),
    );

  const applyAttendance = async (items: { b: DeskBooking; value: DeskAttendance }[]) => {
    const before = items.map(({ b }) => ({ b, value: b.attendance_status }));
    for (const { b, value } of items) setLocalAttendance([b.id], value);
    setError(null);
    setBusy("attendance");
    try {
      for (const { b, value } of items) await studioApi.setAttendance(entityId, b.id, value);
      return before;
    } catch (e) {
      for (const { b, value } of before) setLocalAttendance([b.id], value);
      setError(explain(e));
      return null;
    } finally {
      setBusy(null);
      load();
      onChanged?.();
    }
  };

  const mark = async (b: DeskBooking, value: DeskAttendance) => {
    const before = await applyAttendance([{ b, value }]);
    if (!before) return;
    setUndo({
      text: t(`undo.${value}`, { name: b.name }),
      revert: () => {
        setUndo(null);
        applyAttendance(before);
      },
    });
  };

  const markAllPresent = async () => {
    if (!selected) return;
    const todo = selected.bookings.filter((b) => b.attendance_status === "unmarked");
    if (!todo.length) return;
    const before = await applyAttendance(todo.map((b) => ({ b, value: "present" as const })));
    if (!before) return;
    setUndo({
      text: t("undo.all", { n: todo.length }),
      revert: () => {
        setUndo(null);
        applyAttendance(before);
      },
    });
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

  const unmarkedCount = selected?.bookings.filter((b) => b.attendance_status === "unmarked").length ?? 0;
  const presentCount = selected?.bookings.filter((b) => b.attendance_status === "present").length ?? 0;
  const absentCount = selected?.bookings.filter((b) => b.attendance_status === "absent").length ?? 0;
  const toPayCount = selected?.bookings.filter((b) => b.payment_status === "to_pay").length ?? 0;
  const sessionStarted = selected ? studioInstantMs(selected.start_time) <= Date.now() : false;
  // Same window as the API: present opens 1 h before the start.
  const opensAtMs = selected ? studioInstantMs(selected.start_time) - 3_600_000 : 0;
  const checkinOpen = !!selected && Date.now() >= opensAtMs;

  const q = search.trim().toLowerCase();
  const visible = (selected?.bookings ?? []).filter(
    (b) => !q || [b.name, b.email, b.phone, b.reference].some((v) => v?.toLowerCase().includes(q)),
  );

  const ctx: ParticipantContext = {
    checkinOpen,
    started: sessionStarted,
    opensAt: formatStudioClock(new Date(opensAtMs).toISOString(), locale),
    busy: busy !== null,
    locale,
    money,
    onMark: mark,
    onUsePack: (b) => run(b.id, () => studioApi.usePack(entityId, b.id)),
    onCollect: (b) => {
      setCollecting(b);
      // Preselect what the customer chose online (V2-14).
      setChoice(
        b.offer_id && b.sale_type && !(b.sale_type === "trial" && b.trial_status !== "available")
          ? { kind: b.sale_type, offerId: b.offer_id }
          : { kind: "single" },
      );
      setMethod("cash");
      setDiscount({ on: false, type: "percent", value: "", reason: "" });
    },
    onCancel: (b) => {
      setCancelReason("");
      setCancelling(b);
    },
  };

  return (
    <div className="space-y-4">
      {/* Day picker */}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => setDate((d) => shiftDay(d, -1))} aria-label={t("prevDay")}>
          <ChevronLeftIcon className="size-4" />
        </Button>
        <DatePicker value={date} onChange={(v) => v && setDate(v)} className="w-44" />
        <Button variant="outline" size="icon" onClick={() => setDate((d) => shiftDay(d, 1))} aria-label={t("nextDay")}>
          <ChevronRightIcon className="size-4" />
        </Button>
        {date !== studioTodayStr() && (
          <Button variant="ghost" size="sm" onClick={() => setDate(studioTodayStr())}>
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
        <div className="grid gap-4 xl:grid-cols-[260px_1fr]">
          {/* Sessions: a column on wide screens, a scrollable strip on laptops/tablets */}
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 xl:mx-0 xl:block xl:space-y-2 xl:overflow-visible xl:px-0 xl:pb-0">
            {sessions.map((s) => {
              const present = s.bookings.filter((b) => b.attendance_status === "present").length;
              const toPay = s.bookings.filter((b) => b.payment_status === "to_pay").length;
              return (
                <button
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={cn(
                    "w-56 shrink-0 rounded-xl border p-3 text-left transition xl:w-full",
                    s.id === selectedId ? "border-primary bg-primary/5" : "hover:bg-accent",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatTime(s.start_time, locale)} – {formatTime(s.end_time, locale)}
                    </span>
                    {!s.closed_at &&
                      studioInstantMs(s.end_time) < Date.now() &&
                      s.bookings.some((b) => b.attendance_status === "unmarked") && (
                        <span className="size-2 rounded-full bg-amber-500" title={t("toMark")} />
                      )}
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
            <div className="min-w-0 rounded-xl border">
              <div className="space-y-3 border-b p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">{selected.service?.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatTime(selected.start_time, locale)} – {formatTime(selected.end_time, locale)}
                      {selected.provider?.name ? ` · ${selected.provider.name}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {checkinOpen && !selected.closed_at && unmarkedCount > 0 && (
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={markAllPresent}>
                        <CheckCheckIcon className="size-3.5 mr-1.5" />
                        {t("markAllPresent", { n: unmarkedCount })}
                      </Button>
                    )}
                    {!selected.closed_at && sessionStarted && (
                      <Button size="sm" variant="outline" onClick={() => setClosing(true)}>
                        <LockIcon className="size-3.5 mr-1.5" />
                        {t("close.action")}
                      </Button>
                    )}
                    <div className="inline-flex overflow-hidden rounded-lg border" role="group" aria-label={t("view.label")}>
                      {(["grid", "list"] as const).map((v) => {
                        const Icon = v === "grid" ? LayoutGridIcon : ListIcon;
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={view === v}
                            aria-label={t(`view.${v}`)}
                            title={t(`view.${v}`)}
                            onClick={() => changeView(v)}
                            className={cn(
                              "flex size-8 items-center justify-center transition-colors",
                              view === v ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted",
                            )}
                          >
                            <Icon className="size-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {selected.bookings.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                      <div className="bg-emerald-500" style={{ width: `${(presentCount / selected.bookings.length) * 100}%` }} />
                      <div className="bg-red-400" style={{ width: `${(absentCount / selected.bookings.length) * 100}%` }} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("progress", { present: presentCount, total: selected.bookings.length })}
                      {absentCount > 0 && ` · ${t("progressAbsent", { n: absentCount })}`}
                      {unmarkedCount > 0 && ` · ${t("progressPending", { n: unmarkedCount })}`}
                      {toPayCount > 0 && <span className="text-amber-700"> · {t("toPayCount", { n: toPayCount })}</span>}
                    </p>
                  </div>
                )}

                {selected.bookings.length > 8 && (
                  <div className="relative">
                    <SearchIcon className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t("searchParticipant")}
                      className="h-9 pl-8"
                    />
                  </div>
                )}
              </div>

              {selected.bookings.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t("noParticipants")}</p>
              ) : visible.length === 0 ? (
                <p className="p-6 text-center text-sm text-muted-foreground">{t("noMatch")}</p>
              ) : view === "grid" ? (
                <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
                  {visible.map((b) => (
                    <ParticipantCard key={b.id} b={b} ctx={ctx} />
                  ))}
                </div>
              ) : (
                <ul className="divide-y">
                  {visible.map((b) => (
                    <ParticipantRow key={b.id} b={b} ctx={ctx} />
                  ))}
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

      {/* Undo the last attendance change */}
      {undo && (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-foreground px-4 py-2.5 text-sm text-background shadow-lg">
          <span>{undo.text}</span>
          <button type="button" className="font-semibold text-primary-foreground underline underline-offset-2" onClick={undo.revert}>
            {t("undo.action")}
          </button>
        </div>
      )}

      {/* Annuler la réservation */}
      <FormSheet
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={t("cancelBooking.title")}
        subtitle={cancelling?.name}
        icon={BanIcon}
        iconAccent="rose"
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelling(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy === "cancel"}
              onClick={async () => {
                if (!cancelling) return;
                const ok = await run("cancel", () => studioApi.cancelBooking(entityId, cancelling.id, cancelReason.trim()));
                if (ok) setCancelling(null);
              }}
            >
              {t("cancelBooking.confirm")}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">{t("cancelBooking.hint")}</p>
          <Textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder={t("cancelBooking.reason")}
            rows={3}
          />
          {error && cancelling && (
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
