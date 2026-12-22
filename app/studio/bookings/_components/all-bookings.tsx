"use client";

// "Toutes les réservations" (v2.0.0, V2-09): every booking with channel, sale
// type, price, payment and attendance; filters Aujourd'hui / À régler / Non
// clôturées; search by name, email, phone or reference; manual booking and
// cancellation by the studio.

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BanIcon, GlobeIcon, PlusIcon, ShoppingBagIcon, UserPlusIcon } from "lucide-react";
import { DataTable, type Column, type RowAction } from "@/components/shared/data-table";
import { FormSheet } from "@/components/shared/form-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import { studioApi, type BookingListParams, type StudioBookingRow } from "@/lib/api/studio";
import { formatDateTime, localDateStr, studioInstantMs } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";

type Filter = "all" | "today" | "to_pay" | "unclosed";

interface SessionOption {
  id: string;
  start_time: string;
  label: string;
  free: number;
}

export function AllBookings({
  entityId,
  currency,
  refreshKey,
  onFiltersChange,
}: {
  entityId: string;
  currency: string;
  /** Bumped by the page (e.g. after a QR scan) to reload. */
  refreshKey: number;
  /** The list filters, for the KPI cards above (same figures as the table). */
  onFiltersChange?: (params: BookingListParams) => void;
}) {
  const t = useTranslations("studioMain.bookings");
  const locale = useLocale();
  const money = (n: number | null) => (n != null ? formatMoneyWhole(n, currency, locale) : "—");

  const [filter, setFilter] = useState<Filter>("all");
  // Re-render every minute so "En attente" / "Réservée" turn into
  // "Non pointé" / "Terminée" when a session ends, without a reload.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  const [rows, setRows] = useState<StudioBookingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const pageSize = 25;

  // Manual booking
  const [manualOpen, setManualOpen] = useState(false);
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [manual, setManual] = useState({ session_id: "", name: "", email: "", phone: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Cancel
  const [cancelling, setCancelling] = useState<StudioBookingRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(id);
  }, [searchInput]);

  useEffect(() => setPage(1), [filter, search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const filters: BookingListParams = {};
      if (search) filters.search = search;
      if (filter === "to_pay") filters.payment_status = "to_pay";
      if (filter === "unclosed") filters.unclosed = true;
      if (filter === "today") {
        const today = localDateStr(new Date());
        filters.date_from = `${today}T00:00:00`;
        filters.date_to = `${today}T23:59:59`;
      }
      onFiltersChange?.(filters);
      const res = await studioApi.getBookings(entityId, { ...filters, page, limit: pageSize });
      setRows(res.data);
      setTotal(res.pagination.total);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [entityId, page, search, filter, onFiltersChange]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const openManual = async () => {
    setManual({ session_id: "", name: "", email: "", phone: "", notes: "" });
    setFormError(null);
    setManualOpen(true);
    try {
      const res = await studioApi.getSessions(entityId, {
        limit: 100,
        date_from: `${localDateStr(new Date())}T00:00:00`,
      });
      type SessionRow = {
        id: string;
        start_time: string;
        status: string;
        capacity: number | null;
        booked_count: number | null;
        service: { name: string } | null;
      };
      setSessions(
        ((res.data ?? []) as SessionRow[])
          .filter((s) => s.status !== "cancelled")
          .map((s) => ({
            id: s.id,
            start_time: s.start_time,
            label: s.service?.name ?? "—",
            free: Math.max(0, (s.capacity ?? 0) - (s.booked_count ?? 0)),
          }))
          .sort((a: SessionOption, b: SessionOption) => a.start_time.localeCompare(b.start_time)),
      );
    } catch (e) {
      console.error(e);
    }
  };

  const explain = (e: unknown) => {
    const code =
      e instanceof ApiRequestError ? (e.details as { code?: string } | undefined)?.code : undefined;
    return code && t.has(`manual.errors.${code}`) ? t(`manual.errors.${code}`) : (e as Error).message;
  };

  const saveManual = async () => {
    setSaving(true);
    setFormError(null);
    try {
      await studioApi.createManualBooking(entityId, {
        session_id: manual.session_id,
        customer: { name: manual.name, email: manual.email, phone: manual.phone },
        notes: manual.notes || null,
      });
      setManualOpen(false);
      load();
    } catch (e) {
      setFormError(explain(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelling) return;
    try {
      await studioApi.cancelBooking(entityId, cancelling.id, cancelReason);
      setCancelling(null);
      load();
    } catch (e) {
      alert(explain(e));
    }
  };

  const channelChip = (b: StudioBookingRow) => {
    if (b.metadata?.source === "manual") return <Badge variant="outline">{t("channels.manual")}</Badge>;
    if (b.channel?.type === "marketplace")
      return (
        <Badge variant="default">
          <ShoppingBagIcon className="size-3 mr-1" />
          {t("marketplace")}
        </Badge>
      );
    return (
      <Badge variant="secondary">
        <GlobeIcon className="size-3 mr-1" />
        {t("direct")}
      </Badge>
    );
  };

  const paymentChip = (b: StudioBookingRow) => {
    if (b.status === "cancelled" || !b.payment_status) return <span className="text-xs text-muted-foreground">—</span>;
    const tone: Record<string, string> = {
      to_pay: "border-amber-300 bg-amber-50 text-amber-800",
      paid: "border-emerald-200 bg-emerald-50 text-emerald-700",
      covered_by_pack: "",
      voided: "border-rose-200 bg-rose-50 text-rose-700",
    };
    return (
      <Badge variant={b.payment_status === "covered_by_pack" ? "secondary" : "outline"} className={tone[b.payment_status]}>
        {t(`payment.${b.payment_status}`)}
      </Badge>
    );
  };

  // The session is over once its end time has passed (team rule 2026-12-22).
  const sessionOver = (b: StudioBookingRow) => !!b.session?.end_time && studioInstantMs(b.session.end_time) < Date.now();

  // Check-in: Présent / Absent / En attente (session not over yet) /
  // Non pointé (over, still unmarked) / — when cancelled.
  const attendanceChip = (b: StudioBookingRow) => {
    if (b.status === "cancelled") return <span className="text-xs text-muted-foreground">—</span>;
    if (b.attendance_status === "present") return <Badge className="bg-emerald-600 hover:bg-emerald-600">{t("attendance.present")}</Badge>;
    if (b.attendance_status === "absent") return <Badge variant="destructive">{t("attendance.absent")}</Badge>;
    if (!sessionOver(b)) return <span className="text-xs text-muted-foreground">{t("attendance.pending")}</span>;
    return <span className="text-xs font-medium text-amber-700">{t("attendance.unmarked")}</span>;
  };

  // Statut: Annulée / Terminée (session over) / Réservée.
  const bookingState = (b: StudioBookingRow): "cancelled" | "cancelledLate" | "completed" | "booked" =>
    b.status === "cancelled"
      ? b.late_cancel
        ? "cancelledLate"
        : "cancelled"
      : sessionOver(b)
        ? "completed"
        : "booked";

  const columns: Column<StudioBookingRow>[] = [
    {
      header: t("columns.reference"),
      cell: (b) => <span className="font-mono text-xs">{b.qr_code ?? "—"}</span>,
    },
    {
      header: t("columns.customer"),
      cell: (b) => (
        <div className="text-sm">
          <div className="font-medium">{b.user?.name ?? b.guest_name ?? "—"}</div>
          <div className="text-xs text-muted-foreground">{b.guest_phone ?? b.user?.email ?? b.guest_email ?? "—"}</div>
        </div>
      ),
    },
    {
      header: t("columns.session"),
      cell: (b) => (
        <div className="text-sm">
          <div>{b.service?.name ?? t("sessionFallback")}</div>
          <div className="text-xs text-muted-foreground">{formatDateTime(b.session?.start_time ?? null, locale)}</div>
        </div>
      ),
    },
    { header: t("columns.channel"), cell: (b) => channelChip(b) },
    {
      header: t("columns.saleType"),
      cell: (b) => <span className="text-sm">{b.sale_type ? t(`saleType.${b.sale_type}`) : "—"}</span>,
    },
    { header: t("columns.price"), cell: (b) => <span className="text-sm tabular-nums">{money(b.price_mad_at_booking)}</span> },
    { header: t("columns.payment"), cell: (b) => paymentChip(b) },
    { header: t("columns.attendance"), cell: (b) => attendanceChip(b) },
    {
      header: t("columns.status"),
      cell: (b) => {
        const state = bookingState(b);
        return (
          <Badge
            variant={state === "booked" ? "secondary" : "outline"}
            className={
              state === "completed"
                ? "text-muted-foreground"
                : state === "cancelledLate"
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : undefined
            }
          >
            {t(`state.${state}`)}
          </Badge>
        );
      },
    },
  ];

  const rowActions = (b: StudioBookingRow): RowAction[] =>
    ["confirmed", "pending"].includes(b.status) && b.channel?.type !== "marketplace"
      ? [
          {
            label: t("actions.cancel"),
            icon: BanIcon,
            variant: "destructive",
            onClick: () => {
              setCancelling(b);
              setCancelReason("");
            },
          },
        ]
      : [];

  const canSaveManual =
    !!manual.session_id && !!manual.name.trim() && /\S+@\S+\.\S+/.test(manual.email) && manual.phone.trim().length >= 6;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "today", "to_pay", "unclosed"] as Filter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
              filter === f
                ? "bg-foreground text-background border-foreground"
                : "border-input hover:bg-accent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`filters.${f}`)}
          </button>
        ))}
        <div className="flex-1" />
        <Button size="sm" onClick={openManual}>
          <PlusIcon className="size-3.5 mr-1.5" />
          {t("manual.action")}
        </Button>
      </div>

      <Input
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder={t("searchPlaceholder")}
      />

      <DataTable
        columns={columns}
        data={rows}
        total={total}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        rowActions={rowActions}
        isLoading={loading}
      />

      {/* Manual booking */}
      <FormSheet
        open={manualOpen}
        onOpenChange={setManualOpen}
        title={t("manual.title")}
        subtitle={t("manual.subtitle")}
        icon={UserPlusIcon}
        iconAccent="violet"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setManualOpen(false)}>
              {t("manual.cancel")}
            </Button>
            <Button onClick={saveManual} disabled={saving || !canSaveManual}>
              {saving ? t("manual.saving") : t("manual.save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("manual.session")}</label>
            <select
              value={manual.session_id}
              onChange={(e) => setManual({ ...manual, session_id: e.target.value })}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">{t("manual.chooseSession")}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id} disabled={s.free === 0}>
                  {formatDateTime(s.start_time, locale)} · {s.label} · {t("manual.free", { n: s.free })}
                </option>
              ))}
            </select>
          </div>
          {(["name", "email", "phone"] as const).map((k) => (
            <div key={k} className="space-y-1.5">
              <label className="text-sm font-medium">{t(`manual.${k}`)}</label>
              <Input
                type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
                value={manual[k]}
                onChange={(e) => setManual({ ...manual, [k]: e.target.value })}
              />
            </div>
          ))}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("manual.notes")}</label>
            <Textarea rows={2} value={manual.notes} onChange={(e) => setManual({ ...manual, notes: e.target.value })} />
          </div>
          <p className="text-xs text-muted-foreground">{t("manual.hint")}</p>
          {formError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{formError}</div>
          )}
        </div>
      </FormSheet>

      {/* Cancel by the studio */}
      <FormSheet
        open={!!cancelling}
        onOpenChange={(o) => !o && setCancelling(null)}
        title={t("cancel.title")}
        subtitle={cancelling ? `${cancelling.guest_name ?? cancelling.user?.name ?? ""} · ${cancelling.service?.name ?? ""}` : undefined}
        icon={BanIcon}
        iconAccent="destructive"
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelling(null)}>
              {t("manual.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmCancel}>
              {t("cancel.confirm")}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm">{t("cancel.prompt")}</p>
          <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-1">
            <li>{t("cancel.seat")}</li>
            {cancelling?.payment_status === "covered_by_pack" && <li>{t("cancel.packReturned")}</li>}
            {cancelling?.payment_status === "paid" && <li>{t("cancel.paidCredit")}</li>}
          </ul>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("cancel.reason")}</label>
            <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          </div>
        </div>
      </FormSheet>
    </div>
  );
}
