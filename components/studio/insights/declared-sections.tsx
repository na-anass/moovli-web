"use client";

// Statistiques — indicators built on the sales the studio declared (V2-18,
// client PDF "Indicateurs à ajouter"). Each tile states its formula in plain
// words under the figure, so the studio can check it against its own counts.

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import type { DeclaredSalesStats, SaleKindKey } from "@/lib/api/studio";

const KINDS: SaleKindKey[] = ["single", "pack", "trial"];
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function DeclaredSections({ stats, currency }: { stats: DeclaredSalesStats; currency: string }) {
  const t = useTranslations("studioMain.insights.declared");
  const locale = useLocale();
  const money = (n: number | null) => (n == null ? t("price.none") : formatMoneyWhole(n, currency));
  const ratio = (n: number | null) => (n == null ? t("price.none") : n.toLocaleString(locale));
  const { consumed, trials, checkin, loyalty, packs } = stats;

  return (
    <>
      {/* ── Prix et revenu ─────────────────────────────────────────────── */}
      <SectionLabel>{t("sections.price")}</SectionLabel>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {KINDS.map((k) => (
          <Tile
            key={k}
            label={t("price.unitPrice", { kind: t(`kinds.${k}`) })}
            value={money(consumed.byKind[k]?.unitPrice ?? null)}
            hint={t("price.sessions", {
              count: consumed.byKind[k]?.sessions ?? 0,
              share: pct(consumed.byKind[k]?.sessions ?? 0, consumed.total),
            })}
          />
        ))}
        <Tile
          label={t("price.yield")}
          value={`${pct(stats.yield.value, stats.yield.potential)} %`}
          hint={t("price.yieldHint")}
        />
      </div>

      {/* ── Essais ─────────────────────────────────────────────────────── */}
      <SectionLabel>{t("sections.trials")}</SectionLabel>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Tile
          label={t("trials.conversion")}
          value={`${pct(trials.converted, trials.customers)} %`}
          hint={t("trials.conversionHint", { converted: trials.converted, customers: trials.customers })}
        />
        <Tile
          label={t("trials.split")}
          value={t("trials.splitValue", { single: trials.toSingle, pack: trials.toPack })}
        />
        <Tile
          label={t("trials.delay")}
          value={trials.avgDays == null ? t("price.none") : t("trials.delayValue", { days: ratio(trials.avgDays) })}
        />
        <Tile
          label={t("trials.attendance")}
          value={`${pct(trials.attended, trials.booked)} %`}
          hint={t("trials.attendanceHint", { attended: trials.attended, booked: trials.booked })}
        />
      </div>

      {/* ── Check-in et fidélité ───────────────────────────────────────── */}
      <SectionLabel>{t("sections.checkin")}</SectionLabel>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Tile
          label={t("checkin.rate")}
          value={`${pct(checkin.present, checkin.bookings)} %`}
          hint={t("checkin.rateHint", { present: checkin.present, bookings: checkin.bookings })}
        />
        <Tile
          label={t("checkin.unpaid")}
          value={`${pct(checkin.unpaid, checkin.present)} %`}
          hint={t("checkin.unpaidHint", { count: checkin.unpaid })}
          warn={checkin.unpaid > 0}
        />
        <Tile
          label={t("checkin.frequency")}
          value={
            loyalty.activeCustomers > 0
              ? (Math.round((loyalty.attendedSessions / loyalty.activeCustomers) * 10) / 10).toLocaleString(locale)
              : t("price.none")
          }
          hint={t("checkin.frequencyHint", {
            sessions: loyalty.attendedSessions,
            customers: loyalty.activeCustomers,
          })}
        />
        <Tile
          label={t("checkin.recurring")}
          value={`${pct(loyalty.recurringCustomers, loyalty.activeCustomers)} %`}
          hint={t("checkin.recurringHint", { count: loyalty.recurringCustomers })}
        />
      </div>

      {/* ── Packs ──────────────────────────────────────────────────────── */}
      <SectionLabel>{t("sections.packs")}</SectionLabel>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Tile
          label={t("packs.usage")}
          value={`${pct(packs.usedSessions, packs.soldSessions)} %`}
          hint={t("packs.usageHint", { used: packs.usedSessions, bought: packs.soldSessions, sold: packs.sold })}
        />
        <Tile
          label={t("packs.dormant")}
          value={money(packs.dormantValue)}
          hint={t("packs.dormantHint", { sessions: packs.dormantSessions })}
        />
        <Tile label={t("packs.speed")} value={ratio(packs.speed)} hint={t("packs.speedHint")} />
        <Tile
          label={t("packs.timeToUseUp")}
          value={packs.timeToUseUp == null ? t("price.none") : `${Math.round(packs.timeToUseUp * 100)} %`}
          hint={t("packs.timeToUseUpHint")}
        />
        <Tile
          label={t("packs.renewal")}
          value={`${pct(packs.renewed, packs.ended)} %`}
          hint={t("packs.renewalHint", { renewed: packs.renewed, ended: packs.ended })}
        />
      </div>

      <div className="rounded-xl border border-border bg-card">
        <div className="p-5 pb-3">
          <h3 className="font-semibold">{t("packs.followUp")}</h3>
          <p className="text-xs text-muted-foreground">{t("packs.followUpSub")}</p>
        </div>
        {stats.followUp.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">{t("packs.followUpEmpty")}</p>
        ) : (
          <ul className="divide-y border-t">
            {stats.followUp.map((p) => (
              <li key={p.pack_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <Link href={`/studio/customers/${p.customer_id}`} className="min-w-40 font-medium hover:underline">
                  {p.name}
                </Link>
                <span className="text-muted-foreground">{p.phone ?? p.email}</span>
                <span className="flex-1 text-muted-foreground">{p.label}</span>
                <span className="tabular-nums">{t("packs.left", { count: p.left })}</span>
                <span className="text-amber-700 dark:text-amber-400">
                  {t("packs.expires", { date: formatDate(p.expires_at, locale) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</h2>
  );
}

function Tile({ label, value, hint, warn }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${warn ? "text-amber-700 dark:text-amber-400" : ""}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
