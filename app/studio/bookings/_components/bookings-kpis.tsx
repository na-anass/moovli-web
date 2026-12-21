"use client";

// KPI cards above the bookings page (recette feedback, 2026-12-21). The number
// of bookings and the amount to collect follow the "Toutes les réservations"
// filters; "à pointer aujourd'hui" is always today.

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarCheckIcon, ClipboardCheckIcon, WalletIcon } from "lucide-react";
import { StatsCard } from "@/components/shared/stats-card";
import { studioApi, type BookingListParams, type BookingsSummary } from "@/lib/api/studio";
import { formatMoneyWhole, type CurrencyCode } from "@/lib/money";

export function BookingsKpis({
  entityId,
  currency,
  filters,
  refreshKey,
}: {
  entityId: string;
  currency: string;
  filters: BookingListParams;
  refreshKey: number;
}) {
  const t = useTranslations("studioMain.bookings.kpis");
  const locale = useLocale();
  const [summary, setSummary] = useState<BookingsSummary | null>(null);
  useEffect(() => {
    let cancelled = false;
    studioApi
      .getBookingsSummary(entityId, filters)
      .then((res) => !cancelled && setSummary(res.data))
      .catch((e) => console.error(e));
    return () => {
      cancelled = true;
    };
    // `filters` is a new object each time the table reloads (filter change,
    // manual booking, cancellation), so the cards follow every reload.
  }, [entityId, filters, refreshKey]);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatsCard
        title={t("bookings")}
        value={summary?.bookings ?? "—"}
        icon={<CalendarCheckIcon className="size-4.5" />}
        accent="primary"
        tooltip={t("bookingsTip")}
      />
      <StatsCard
        title={t("toPay")}
        value={summary ? formatMoneyWhole(summary.to_pay_mad, currency as CurrencyCode, locale) : "—"}
        icon={<WalletIcon className="size-4.5" />}
        accent="amber"
        tooltip={t("toPayTip")}
      />
      <StatsCard
        title={t("toCheckIn")}
        value={summary?.to_check_in_today ?? "—"}
        icon={<ClipboardCheckIcon className="size-4.5" />}
        accent="sky"
        tooltip={t("toCheckInTip")}
      />
    </div>
  );
}
