"use client";

// Studio bookings: QR / reference scan at the top, then two views —
// "Check-in du jour" (desk, V2-08) and "Toutes les réservations" (V2-09).

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardCheckIcon } from "lucide-react";
import { BaseLayout } from "@/components/layout/base-layout";
import { studioApi } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";
import { AllBookings } from "./_components/all-bookings";
import { BookingsKpis } from "./_components/bookings-kpis";
import type { BookingListParams } from "@/lib/api/studio";
import { DeskDay } from "./_components/desk-day";

export default function StudioBookingsPage() {
  const t = useTranslations("studioMain");
  const { entityId, currencyCode: currency } = useActiveEntity();

  const [view, setView] = useState<"desk" | "all">("desk");
  const [refreshKey, setRefreshKey] = useState(0);
  const [scanCode, setScanCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Filters of "Toutes les réservations", shared with the KPI cards.
  const [listFilters, setListFilters] = useState<BookingListParams>({});
  const [kpiKey, setKpiKey] = useState(0);

  if (!entityId) {
    return <div className="p-8 text-muted-foreground">{t("bookings.noAccess")}</div>;
  }

  const handleScan = async () => {
    if (!scanCode.trim()) return;
    setScanning(true);
    setScanMsg(null);
    try {
      await studioApi.scanBooking(entityId, scanCode.trim());
      setScanMsg({ ok: true, text: t("bookings.scan.success", { code: scanCode.trim() }) });
      setScanCode("");
      setRefreshKey((k) => k + 1);
    } catch (e) {
      const msg = (e as Error).message;
      setScanMsg({
        ok: false,
        text: t.has(`bookings.scan.errors.${msg}`)
          ? t(`bookings.scan.errors.${msg}`)
          : t("bookings.scan.errors.generic"),
      });
    } finally {
      setScanning(false);
    }
  };

  return (
    <BaseLayout maxWidth="xl" title={t("bookings.title")} subtitle={t("bookings.subtitle")}>
      {/* Desk check-in: scan or type a guest's BK- code */}
      <div className="rounded-lg border bg-card p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleScan();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <ClipboardCheckIcon className="size-4 text-muted-foreground" />
          <input
            value={scanCode}
            onChange={(e) => {
              setScanCode(e.target.value);
              setScanMsg(null);
            }}
            placeholder={t("bookings.scan.placeholder")}
            className="flex-1 min-w-45 rounded-md border border-input bg-background px-3 py-1.5 text-sm font-mono outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            type="submit"
            disabled={scanning || !scanCode.trim()}
            className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
          >
            {scanning ? t("bookings.scan.checking") : t("bookings.scan.action")}
          </button>
        </form>
        {scanMsg && (
          <p className={`mt-2 text-xs ${scanMsg.ok ? "text-emerald-600" : "text-destructive"}`}>
            {scanMsg.text}
          </p>
        )}
      </div>

      <BookingsKpis entityId={entityId} currency={currency} filters={listFilters} refreshKey={refreshKey + kpiKey} />

      {/* View: desk day (V2-08) or the full list (V2-09) */}
      <div className="inline-flex rounded-lg border p-0.5">
        {(["desk", "all"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium transition ${
              view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {v === "desk" ? t("bookings.views.desk") : t("bookings.views.all")}
          </button>
        ))}
      </div>

      {view === "desk" ? (
        <DeskDay key={refreshKey} entityId={entityId} currency={currency} onChanged={() => setKpiKey((k) => k + 1)} />
      ) : (
        <AllBookings
          entityId={entityId}
          currency={currency}
          refreshKey={refreshKey}
          onFiltersChange={setListFilters}
        />
      )}
    </BaseLayout>
  );
}
