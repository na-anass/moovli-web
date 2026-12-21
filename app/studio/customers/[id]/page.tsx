"use client";

// Fiche client (V2-12): packs and balance, purchase and session history,
// pack correction, void a payment, possible duplicates (merge / dismiss).
// Managers correct packs, void payments and merge; staff can sell and edit.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BanIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PencilIcon,
  ShoppingBagIcon,
  SlidersHorizontalIcon,
  TriangleAlertIcon,
  UserPenIcon,
  WalletIcon,
} from "lucide-react";
import { BaseLayout } from "@/components/layout/base-layout";
import { FormSheet } from "@/components/shared/form-sheet";
import {
  CounterSaleFields,
  counterSaleSummary,
  emptyCounterSale,
  type CounterSaleState,
} from "@/components/studio/counter-sale-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import {
  studioApi,
  type CustomerPack,
  type CustomerProfile,
  type CustomerSale,
  type SaleVoidReason,
  type StudioOffer,
} from "@/lib/api/studio";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { useActiveEntity } from "@/lib/studio/active-entity";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";

const VOID_REASONS: SaleVoidReason[] = ["entry_error", "wrong_customer", "wrong_amount_or_method", "duplicate", "other"];

const PACK_STATUS_STYLE: Record<CustomerPack["status"], string> = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-800",
  exhausted: "border-input bg-muted text-muted-foreground",
  expired: "border-amber-200 bg-amber-50 text-amber-800",
  voided: "border-red-200 bg-red-50 text-red-700",
};

/** ISO date (yyyy-mm-dd) → end of that day in Casablanca time. */
const endOfDayIso = (d: string) => `${d}T23:59:00+01:00`;

export default function CustomerProfilePage() {
  const t = useTranslations("studioMain.customerPage");
  const tb = useTranslations("studioMain.bookings");
  const td = useTranslations("studioMain.desk");
  const locale = useLocale();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { entityId, currencyCode: currency, role } = useActiveEntity();
  const isManager = role === "owner" || role === "manager";
  const money = (v: number) => formatMoneyWhole(v, currency, locale);

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<"sessions" | "purchases">("sessions");
  const [openPack, setOpenPack] = useState<string | null>(null);
  const [packOffers, setPackOffers] = useState<StudioOffer[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sheets
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState({ name: "", email: "", phone: "", notes: "", trial_used: false });
  const [saleOpen, setSaleOpen] = useState(false);
  const [sale, setSale] = useState<CounterSaleState>(emptyCounterSale);
  const [adjusting, setAdjusting] = useState<CustomerPack | null>(null);
  const [adjust, setAdjust] = useState({ delta: 0, expiry: "", noExpiry: false, reason: "" });
  const [voiding, setVoiding] = useState<CustomerSale | null>(null);
  const [voidForm, setVoidForm] = useState<{ reason: SaleVoidReason | ""; note: string }>({ reason: "", note: "" });
  const [merging, setMerging] = useState<{ id: string; name: string } | null>(null);

  const load = useCallback(async () => {
    if (!entityId || !id) return;
    try {
      const res = await studioApi.getCustomerProfile(entityId, id);
      setProfile(res.data);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 404) setNotFound(true);
      else console.error(e);
    }
  }, [entityId, id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!entityId) return;
    studioApi
      .getOffers(entityId)
      .then((res) => setPackOffers(res.data.filter((o) => o.kind === "pack" && o.is_active)))
      .catch(console.error);
  }, [entityId]);

  const explain = (e: unknown) => {
    const code = e instanceof ApiRequestError ? (e.details as { code?: string } | undefined)?.code : undefined;
    return code && t.has(`errors.${code}`) ? t(`errors.${code}`) : (e as Error).message;
  };

  /** Run an action; on success close the sheet and reload. */
  const run = async (fn: () => Promise<unknown>, close: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      close();
      await load();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const saleSummary = counterSaleSummary(sale, packOffers);

  const bookingCounts = useMemo(() => {
    const b = profile?.bookings ?? [];
    return {
      present: b.filter((x) => x.attendance_status === "present").length,
      booked: b.filter((x) => x.status !== "cancelled").length,
    };
  }, [profile]);

  if (!entityId) return <div className="p-8 text-muted-foreground">{t("noAccess")}</div>;
  if (notFound) {
    return (
      <BaseLayout maxWidth="xl" title={t("notFound")} back={{ href: "/studio/customers", label: t("back") }}>
        <span />
      </BaseLayout>
    );
  }
  if (!profile) return <div className="p-8 text-muted-foreground">{t("loading")}</div>;

  const c = profile.customer;
  const activePacks = profile.packs.filter((p) => p.status === "active");
  const errorBox = error && (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{error}</div>
  );

  const openEdit = () => {
    setEdit({ name: c.name, email: c.email, phone: c.phone ?? "", notes: c.notes ?? "", trial_used: c.trial_used });
    setError(null);
    setEditOpen(true);
  };
  const openAdjust = (p: CustomerPack) => {
    setAdjust({ delta: 0, expiry: p.expires_at ? p.expires_at.slice(0, 10) : "", noExpiry: !p.expires_at, reason: "" });
    setError(null);
    setAdjusting(p);
  };
  const adjustExpiry = adjust.noExpiry ? null : adjust.expiry ? endOfDayIso(adjust.expiry) : undefined;
  const expiryChanged =
    adjusting && (adjust.noExpiry ? !!adjusting.expires_at : adjust.expiry !== (adjusting.expires_at?.slice(0, 10) ?? ""));
  const canAdjust = !!adjust.reason.trim() && (adjust.delta !== 0 || !!expiryChanged);

  return (
    <BaseLayout
      maxWidth="xl"
      title={c.name}
      subtitle={[c.email, c.phone].filter(Boolean).join(" · ")}
      back={{ href: "/studio/customers", label: t("back") }}
      action={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={openEdit}>
            <PencilIcon className="size-3.5 mr-1.5" />
            {t("edit.action")}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setSale(emptyCounterSale());
              setError(null);
              setSaleOpen(true);
            }}
          >
            <ShoppingBagIcon className="size-3.5 mr-1.5" />
            {t("sale.action")}
          </Button>
        </div>
      }
    >
      {/* Possible duplicates */}
      {profile.duplicates.map((d) => (
        <div
          key={d.id}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <TriangleAlertIcon className="size-4 shrink-0" />
          <div className="flex-1 min-w-60">
            <span className="font-medium">{t("duplicates.title")}</span>{" "}
            {t("duplicates.text", { name: d.name, email: d.email, phone: d.phone ?? "" })}
          </div>
          <Button size="sm" variant="outline" onClick={() => router.push(`/studio/customers/${d.id}`)}>
            {t("duplicates.view")}
          </Button>
          {isManager && (
            <Button size="sm" variant="outline" onClick={() => setMerging({ id: d.id, name: d.name })}>
              {t("duplicates.merge")}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(() => studioApi.dismissDuplicate(entityId, c.id, d.id), () => {})}
          >
            {t("duplicates.dismiss")}
          </Button>
        </div>
      ))}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: t("summary.sessionsLeft"), value: String(c.sessions_remaining) },
          {
            label: t("summary.balanceDue"),
            value: c.balance_due_mad > 0 ? money(c.balance_due_mad) : "—",
            warn: c.balance_due_mad > 0,
          },
          { label: t("summary.totalPaid"), value: money(c.lifetime_value_mad) },
          { label: t("summary.attendance"), value: t("summary.attendanceValue", bookingCounts) },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn("mt-1 text-lg font-semibold tabular-nums", k.warn && "text-amber-700")}>{k.value}</div>
          </div>
        ))}
      </div>
      {c.notes && (
        <div className="rounded-lg border bg-card px-4 py-3 text-sm whitespace-pre-wrap">
          <span className="text-xs text-muted-foreground block mb-1">{t("edit.notes")}</span>
          {c.notes}
        </div>
      )}

      {/* Packs */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">
          {t("packs.title")}{" "}
          <span className="font-normal text-muted-foreground">
            {t("packs.activeCount", { count: activePacks.length })}
          </span>
        </h2>
        {profile.packs.length === 0 && <p className="text-sm text-muted-foreground">{t("packs.none")}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {profile.packs.map((p) => {
            // Expiry worth a glance: active pack ending within 14 days.
            const expiresSoon =
              p.status === "active" &&
              !!p.expires_at &&
              new Date(p.expires_at).getTime() - Date.now() < 14 * 86_400_000;
            const expanded = openPack === p.id;
            return (
              <div key={p.id} className={cn("rounded-lg border bg-card p-4 space-y-3", p.status !== "active" && "opacity-80")}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className={cn("font-medium", p.status === "voided" && "line-through")}>{p.label}</div>
                    <div className="text-xs text-muted-foreground">
                      {t("packs.bought", { date: formatDate(p.purchased_at, locale) })} ·{" "}
                      {p.expires_at ? (
                        <span className={cn(expiresSoon && "font-medium text-amber-700")}>
                          {t("packs.expires", { date: formatDate(p.expires_at, locale) })}
                        </span>
                      ) : (
                        t("packs.noExpiry")
                      )}
                    </div>
                  </div>
                  <Badge variant="outline" className={PACK_STATUS_STYLE[p.status]}>
                    {t(`packs.status.${p.status}`)}
                  </Badge>
                </div>
                <div className="space-y-2">
                  <div className="flex items-baseline gap-1.5 text-sm">
                    <span className="text-2xl font-semibold tabular-nums">{p.status === "voided" ? 0 : p.available}</span>
                    <span className="text-muted-foreground">{t("packs.availableOf", { total: p.sessions_total })}</span>
                  </div>
                  {/* One segment per session: used, booked, then still free to book. */}
                  {p.status !== "voided" && (
                    <div className="flex gap-0.5" aria-hidden>
                      {Array.from({ length: p.sessions_total }, (_, i) => (
                        <div
                          key={i}
                          className={cn(
                            "h-2 flex-1 rounded-sm",
                            i < p.used ? "bg-primary" : i < p.used + p.booked ? "bg-primary/35" : "bg-muted",
                          )}
                        />
                      ))}
                    </div>
                  )}
                  {p.status !== "voided" && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-sm bg-primary" /> {t("packs.legend.used", { n: p.used })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-sm bg-primary/35" /> {t("packs.legend.booked", { n: p.booked })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2 rounded-sm bg-muted ring-1 ring-border" />{" "}
                        {t("packs.legend.available", { n: p.available })}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setOpenPack(expanded ? null : p.id)}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    {expanded ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
                    {t("packs.history", { count: p.entries.length })}
                  </button>
                  {isManager && p.status !== "voided" && (
                    <Button size="sm" variant="ghost" onClick={() => openAdjust(p)}>
                      <SlidersHorizontalIcon className="size-3.5 mr-1.5" />
                      {t("packs.adjust")}
                    </Button>
                  )}
                </div>
                {expanded && (
                  <ul className="space-y-1.5 border-t pt-3 text-xs">
                    {p.entries.map((e) => (
                      <li key={e.id} className="flex gap-3">
                        <span className="w-20 shrink-0 text-muted-foreground">{formatDate(e.created_at, locale)}</span>
                        <span className="flex-1">
                          {t(`packs.entry.${e.type}`)}
                          {e.reason && <span className="text-muted-foreground"> — {e.reason}</span>}
                        </span>
                        <span
                          className={cn(
                            "tabular-nums font-medium",
                            e.delta > 0 ? "text-emerald-700" : e.delta < 0 ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {e.delta > 0 ? `+${e.delta}` : e.delta === 0 ? "·" : e.delta}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* History */}
      <section className="space-y-3">
        <div className="inline-flex rounded-lg border p-0.5">
          {(["sessions", "purchases"] as const).map((v) => (
            <button
              key={v}
              onClick={() => setTab(v)}
              className={cn(
                "px-3 py-1.5 rounded-md text-sm font-medium transition",
                tab === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`tabs.${v}`, { count: v === "sessions" ? profile.bookings.length : profile.sales.length })}
            </button>
          ))}
        </div>

        {tab === "sessions" ? (
          <div className="rounded-lg border bg-card divide-y">
            {profile.bookings.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("emptySessions")}</p>}
            {profile.bookings.map((b) => {
              const cancelled = b.status === "cancelled";
              return (
                <div key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <div className="w-44 shrink-0">
                    <div className={cn("font-medium", cancelled && "line-through text-muted-foreground")}>
                      {b.session ? formatDateTime(b.session.start_time, locale) : "—"}
                    </div>
                    <div className="text-xs text-muted-foreground">{b.service?.name ?? "—"}</div>
                  </div>
                  <div className="flex flex-1 flex-wrap items-center gap-1.5">
                    {/* A pack booking already shows "Pack" as its payment: one tag is enough. */}
                    {b.sale_type && !(cancelled ? false : b.sale_type === "pack" && b.payment_status === "covered_by_pack") && (
                      <Badge variant="outline">{tb(`saleType.${b.sale_type}`)}</Badge>
                    )}
                    {cancelled ? (
                      <>
                        <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                          {b.late_cancel ? t("lateCancel") : tb("status.cancelled")}
                        </Badge>
                        {b.late_cancel && b.late_cancel_waived_at && (
                          <Badge variant="outline">{t("lateCancelWaived")}</Badge>
                        )}
                        {/* V2-15: give the late cancellation back (pack session
                            returned, paid session kept as a 1-session pack). */}
                        {isManager &&
                          b.late_cancel &&
                          !b.late_cancel_waived_at &&
                          (b.payment_status === "covered_by_pack" || b.payment_status === "paid") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7"
                              disabled={busy}
                              onClick={() => run(() => studioApi.waiveLateCancel(entityId!, b.id), () => {})}
                            >
                              {t("waiveLateCancel")}
                            </Button>
                          )}
                      </>
                    ) : (
                      <>
                        {b.payment_status && (
                          <Badge
                            variant="outline"
                            className={cn(
                              b.payment_status === "to_pay" && "border-amber-300 bg-amber-50 text-amber-800",
                              b.payment_status === "voided" && "border-red-200 bg-red-50 text-red-700",
                            )}
                          >
                            {tb(`payment.${b.payment_status}`)}
                          </Badge>
                        )}
                        {b.attendance_status && b.attendance_status !== "unmarked" && (
                          <Badge variant="outline">{tb(`attendance.${b.attendance_status}`)}</Badge>
                        )}
                      </>
                    )}
                  </div>
                  <div className="text-right tabular-nums text-sm">
                    {b.price_mad_at_booking != null ? money(b.price_mad_at_booking) : ""}
                    {b.qr_code && <div className="text-[11px] font-mono text-muted-foreground">{b.qr_code}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-lg border bg-card divide-y">
            {profile.sales.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("emptyPurchases")}</p>}
            {profile.sales.map((s) => {
              const voided = s.status === "voided";
              return (
                <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <div className="w-44 shrink-0">
                    <div className="font-medium">{formatDateTime(s.paid_at ?? s.created_at, locale)}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.payment_method ? td(`methods.${s.payment_method}`) : "—"}
                    </div>
                  </div>
                  <div className="flex-1 min-w-40">
                    <div className={cn(voided && "line-through text-muted-foreground")}>{s.label}</div>
                    {s.discount_mad > 0 && (
                      <div className="text-xs text-muted-foreground">
                        {t("discountLine", {
                          catalog: money(s.catalog_price_mad),
                          discount: money(s.discount_mad),
                          reason: s.discount_reason ?? "",
                        })}
                      </div>
                    )}
                    {voided && (
                      <div className="text-xs text-red-700">
                        {t("voidedLine", {
                          date: s.voided_at ? formatDate(s.voided_at, locale) : "",
                          reason: s.void_reason ? t(`void.reasons.${s.void_reason}`) : "",
                        })}
                        {s.void_note && ` — ${s.void_note}`}
                      </div>
                    )}
                  </div>
                  <div className={cn("tabular-nums font-medium", voided && "line-through text-muted-foreground")}>
                    {money(s.amount_mad)}
                  </div>
                  <div className="w-36 text-right">
                    {voided ? (
                      <Badge variant="outline" className="border-red-200 bg-red-50 text-red-700">
                        {t("void.badge")}
                      </Badge>
                    ) : isManager && s.status === "paid" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setVoidForm({ reason: "", note: "" });
                          setError(null);
                          setVoiding(s);
                        }}
                      >
                        <BanIcon className="size-3.5 mr-1.5" />
                        {t("void.action")}
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit customer */}
      <FormSheet
        open={editOpen}
        onOpenChange={setEditOpen}
        title={t("edit.title")}
        subtitle={c.name}
        icon={UserPenIcon}
        iconAccent="violet"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy || !edit.name.trim() || !/\S+@\S+\.\S+/.test(edit.email) || edit.phone.trim().length < 6}
              onClick={() =>
                run(
                  () =>
                    studioApi.editCustomer(entityId, c.id, {
                      name: edit.name.trim(),
                      email: edit.email.trim(),
                      phone: edit.phone.trim(),
                      notes: edit.notes.trim() || null,
                      trial_used: edit.trial_used,
                    }),
                  () => setEditOpen(false),
                )
              }
            >
              {t("save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {(["name", "email", "phone"] as const).map((k) => (
            <div key={k} className="space-y-1.5">
              <label className="text-sm font-medium">{t(`edit.${k}`)}</label>
              <Input
                type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
                value={edit[k]}
                onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
              />
            </div>
          ))}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("edit.notes")}</label>
            <Textarea rows={3} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={edit.trial_used}
              onChange={(e) => setEdit({ ...edit, trial_used: e.target.checked })}
            />
            {t("edit.trialUsed")}
          </label>
          {errorBox}
        </div>
      </FormSheet>

      {/* Add a sale */}
      <FormSheet
        open={saleOpen}
        onOpenChange={setSaleOpen}
        title={t("sale.action")}
        subtitle={c.name}
        icon={WalletIcon}
        iconAccent="emerald"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaleOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy || !saleSummary.input}
              onClick={() =>
                saleSummary.input &&
                run(() => studioApi.sellToCustomer(entityId, c.id, saleSummary.input!), () => setSaleOpen(false))
              }
            >
              {saleSummary.offer ? t("sale.confirm", { amount: money(saleSummary.toPay) }) : t("sale.confirmEmpty")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <CounterSaleFields offers={packOffers} value={sale} onChange={setSale} currency={currency} />
          {errorBox}
        </div>
      </FormSheet>

      {/* Adjust a pack */}
      <FormSheet
        open={!!adjusting}
        onOpenChange={(o) => !o && setAdjusting(null)}
        title={t("adjust.title")}
        subtitle={adjusting ? `${adjusting.label} · ${t("adjust.left", { n: adjusting.remaining })}` : undefined}
        icon={SlidersHorizontalIcon}
        iconAccent="violet"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdjusting(null)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy || !canAdjust}
              onClick={() =>
                adjusting &&
                run(
                  () =>
                    studioApi.adjustPack(entityId, adjusting.id, {
                      delta: adjust.delta || undefined,
                      expires_at: expiryChanged ? adjustExpiry : undefined,
                      reason: adjust.reason.trim(),
                    }),
                  () => setAdjusting(null),
                )
              }
            >
              {t("save")}
            </Button>
          </>
        }
      >
        {adjusting && (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("adjust.sessions")}</p>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={adjusting.remaining + adjust.delta <= 0}
                  onClick={() => setAdjust({ ...adjust, delta: adjust.delta - 1 })}
                >
                  −
                </Button>
                <span className="w-12 text-center text-lg font-semibold tabular-nums">
                  {adjust.delta > 0 ? `+${adjust.delta}` : adjust.delta}
                </span>
                <Button variant="outline" size="sm" onClick={() => setAdjust({ ...adjust, delta: adjust.delta + 1 })}>
                  +
                </Button>
                <span className="text-sm text-muted-foreground">
                  {t("adjust.after", { n: adjusting.remaining + adjust.delta })}
                </span>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("adjust.expiry")}</p>
              <DatePicker
                value={adjust.expiry}
                disabled={adjust.noExpiry}
                onChange={(v) => setAdjust({ ...adjust, expiry: v })}
                className="w-48"
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={adjust.noExpiry}
                  onChange={(e) => setAdjust({ ...adjust, noExpiry: e.target.checked })}
                />
                {t("adjust.noExpiry")}
              </label>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">{t("adjust.reason")}</label>
              <Input value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
              <p className="text-xs text-muted-foreground">{t("adjust.hint")}</p>
            </div>
            {errorBox}
          </div>
        )}
      </FormSheet>

      {/* Void a payment */}
      <FormSheet
        open={!!voiding}
        onOpenChange={(o) => !o && setVoiding(null)}
        title={t("void.title")}
        subtitle={voiding ? `${voiding.label} · ${money(voiding.amount_mad)}` : undefined}
        icon={BanIcon}
        iconAccent="rose"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setVoiding(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || !voidForm.reason || (voidForm.reason === "other" && !voidForm.note.trim())}
              onClick={() =>
                voiding &&
                voidForm.reason &&
                run(
                  () =>
                    studioApi.voidSale(entityId, voiding.id, {
                      reason: voidForm.reason as SaleVoidReason,
                      note: voidForm.note.trim() || null,
                    }),
                  () => setVoiding(null),
                )
              }
            >
              {t("void.confirm")}
            </Button>
          </>
        }
      >
        {voiding && (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("void.reason")}</p>
              {VOID_REASONS.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="void-reason"
                    className="size-4 accent-primary"
                    checked={voidForm.reason === r}
                    onChange={() => setVoidForm({ ...voidForm, reason: r })}
                  />
                  {t(`void.reasons.${r}`)}
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                {voidForm.reason === "other" ? t("void.noteRequired") : t("void.note")}
              </label>
              <Textarea rows={2} value={voidForm.note} onChange={(e) => setVoidForm({ ...voidForm, note: e.target.value })} />
            </div>
            <div className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              {voiding.kind === "pack" ? t("void.effectPack") : t("void.effectSingle")}
            </div>
            {errorBox}
          </div>
        )}
      </FormSheet>

      {/* Merge */}
      <FormSheet
        open={!!merging}
        onOpenChange={(o) => !o && setMerging(null)}
        title={t("merge.title")}
        icon={TriangleAlertIcon}
        iconAccent="amber"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMerging(null)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                merging && run(() => studioApi.mergeCustomer(entityId, c.id, merging.id), () => setMerging(null))
              }
            >
              {t("merge.confirm")}
            </Button>
          </>
        }
      >
        {merging && (
          <div className="space-y-3 text-sm">
            <p>{t("merge.text", { source: merging.name, target: c.name, email: c.email })}</p>
            <p className="text-xs text-muted-foreground">{t("merge.hint")}</p>
            {errorBox}
          </div>
        )}
      </FormSheet>
    </BaseLayout>
  );
}
