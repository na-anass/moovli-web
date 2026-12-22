"use client";

// Compact recap of the class being booked — shown at the top of every step and
// on the confirmation. Never shows remaining places (customer-facing rule).

import { formatDateCustom, formatTimeRange } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { useTranslations } from "next-intl";

interface Props {
  title: string;
  startTime: string;
  endTime: string;
  provider: string | null;
  durationMinutes: number | null;
  /** Shown on the right; pass a label (e.g. "Pack") to replace the price. */
  price: number;
  priceLabel?: string | null;
  currency: string;
}

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function SessionSummary({ title, startTime, endTime, provider, durationMinutes, price, priceLabel, currency }: Props) {
  const t = useTranslations("booking");
  const meta = [
    provider ? t("session.withInstructor", { name: provider }) : null,
    durationMinutes != null ? t("session.durationMin", { minutes: durationMinutes }) : null,
  ].filter(Boolean);
  return (
    <div className="rounded-xl bg-muted/50 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{title}</p>
        <p className="shrink-0 font-semibold tabular-nums">{priceLabel ?? formatMoneyWhole(price, currency)}</p>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {capitalize(formatDateCustom(startTime, { weekday: "long", day: "numeric", month: "long" }))} ·{" "}
        {formatTimeRange(startTime, endTime)}
      </p>
      {meta.length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{meta.join(" · ")}</p>}
    </div>
  );
}
