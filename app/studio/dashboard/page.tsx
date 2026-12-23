"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BaseLayout } from "@/components/layout/base-layout";
import { StatsCard } from "@/components/shared/stats-card";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { SetupChecklist } from "@/components/studio/setup-checklist";
import { studioApi, type StudioDashboardMetrics } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";
import { useEntitlement } from "@/lib/studio/entitlement";
import { formatMoneyWhole } from "@/lib/money";
import {
  isRangeComplete,
  parseDateRange,
  serializeDateRange,
  type DateRange,
} from "@/lib/date-range";
import { formatDate, formatTime, formatDateCustom, studioNow } from "@/lib/datetime";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  ClockIcon,
  GlobeIcon,
  HandCoinsIcon,
  PackageIcon,
  PlusIcon,
  ShoppingBagIcon,
  TrendingUpIcon,
  UsersIcon,
  WalletIcon,
} from "lucide-react";

/**
 * Percent change vs the previous period; undefined when there is nothing to compare
 * or the selected period hasn't finished yet.
 */
const trendVs = (current: number, previous: number, complete: boolean) => {
  if (!complete || previous <= 0) return undefined;
  const value = Math.round(((current - previous) / previous) * 100);
  return value === 0 ? undefined : { value, isPositive: value > 0 };
};

// useSearchParams needs a Suspense boundary in the App Router.
export default function StudioDashboardPage() {
  return (
    <Suspense fallback={null}>
      <StudioDashboard />
    </Suspense>
  );
}

function StudioDashboard() {
  const t = useTranslations("studioMain");
  const activeEntity = useActiveEntity();
  const { allows } = useEntitlement();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [metrics, setMetrics] = useState<StudioDashboardMetrics | null>(null);
  // Key of the entity+range whose numbers are currently shown; while it differs
  // from the requested key, the cards are dimmed instead of blanked.
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  // Selected period lives in the URL (?range=30d / ?range=custom&from=&to=).
  const searchKey = searchParams.toString();
  const range = useMemo(() => parseDateRange(new URLSearchParams(searchKey)), [searchKey]);

  const setRange = (next: DateRange) => {
    const params = serializeDateRange(next, new URLSearchParams(searchKey));
    router.replace(`${pathname}?${params}`, { scroll: false });
  };

  // Channel mix compares marketplace vs direct — only meaningful (and only
  // shown) when the plan grants BOTH families; otherwise it's a trivial 100%
  // bar for a channel the studio can't even use (#5).
  const showDirect =
    allows("direct_hosted") || allows("direct_link") || allows("direct_embed");
  const showChannelMix = allows("marketplace") && showDirect;

  const entityId = activeEntity.entityId;
  const currency = activeEntity.currencyCode;

  // Onboarding gate now lives in app/studio/layout.tsx (runs before any studio
  // page paints), so the dashboard no longer needs its own redirect.

  const requestKey = `${entityId}|${range.from}|${range.to}`;
  const loading = loadedKey === null;
  const refreshing = !loading && loadedKey !== requestKey;

  useEffect(() => {
    if (!entityId) return;
    let cancelled = false;
    studioApi
      .getDashboard(entityId, { from: range.from, to: range.to })
      .then((res) => {
        if (!cancelled) setMetrics(res.data);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoadedKey(`${entityId}|${range.from}|${range.to}`);
      });
    return () => {
      cancelled = true;
    };
  }, [entityId, range.from, range.to]);

  const headerAction = (
    <>
      <DateRangeFilter value={range} onChange={setRange} />
      <Link href="/studio/schedule">
        <Button variant="outline" size="sm">
          <PlusIcon className="size-4 mr-1.5" />
          {t("dashboard.newSession")}
        </Button>
      </Link>
    </>
  );
  // Same first child in both states, so the checklist mounts once and its
  // setup-status call runs alongside /dashboard instead of after it.
  const setupChecklist = entityId ? <SetupChecklist entityId={entityId} /> : null;

  if (loading) {
    return (
      <BaseLayout maxWidth="full" title={t("dashboard.title")} action={headerAction}>
        {setupChecklist}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-border bg-card animate-pulse" />
      </BaseLayout>
    );
  }

  const rangeComplete = isRangeComplete(range);
  const channels = metrics?.channelSplit ?? { marketplace: 0, direct: 0 };
  const channelTotal = channels.marketplace + channels.direct;
  const marketplacePct = channelTotal > 0 ? Math.round((channels.marketplace / channelTotal) * 100) : 0;

  const upcoming = metrics?.upcomingSessions ?? [];

  return (
    <BaseLayout
      maxWidth="full"
      title={t("dashboard.title")}
      action={headerAction}
    >
      {/* Finish-setting-up checklist (hides itself when complete or dismissed) */}
      {setupChecklist}

      {/* Stats — 4 columns for the selected period: revenue, bookings, customers, sessions */}
      <div
        className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 transition-opacity ${refreshing ? "opacity-60" : ""}`}
        aria-busy={refreshing}
      >
        {/* V2-19: revenue = sales declared by the studio, by payment date. */}
        <StatsCard
          title={t("dashboard.stats.revenue")}
          value={formatMoneyWhole(metrics?.declaredRevenueMad ?? 0, currency)}
          icon={<WalletIcon className="size-5" />}
          trend={trendVs(
            metrics?.declaredRevenueMad ?? 0,
            metrics?.previousDeclaredRevenueMad ?? 0,
            rangeComplete,
          )}
          description={
            rangeComplete ? t("dashboard.stats.vsPreviousPeriod") : t("dashboard.stats.periodInProgress")
          }
          tooltip={t("dashboard.stats.revenueTip")}
        />
        <StatsCard
          title={t("dashboard.stats.bookings")}
          value={metrics?.bookings ?? 0}
          icon={<CalendarIcon className="size-5" />}
          trend={trendVs(metrics?.bookings ?? 0, metrics?.previousBookings ?? 0, rangeComplete)}
          description={
            rangeComplete ? t("dashboard.stats.vsPreviousPeriod") : t("dashboard.stats.periodInProgress")
          }
          tooltip={t("dashboard.stats.bookingsTip")}
        />
        <StatsCard
          title={t("dashboard.stats.customers")}
          value={metrics?.totalCustomers ?? 0}
          icon={<UsersIcon className="size-5" />}
          description={t("dashboard.stats.newCustomers", { count: metrics?.newCustomers ?? 0 })}
          tooltip={t("dashboard.stats.customersTip")}
        />
        <StatsCard
          title={t("dashboard.stats.sessions")}
          value={metrics?.sessions ?? 0}
          icon={<ClockIcon className="size-5" />}
          description={t("dashboard.stats.scheduledInPeriod")}
          tooltip={t("dashboard.stats.sessionsTip")}
        />
      </div>

      {/* V2-19: what is left to collect, and packs worth a reminder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Link
          href="/studio/customers?filter=balance_due"
          className="group rounded-xl border border-border bg-card p-5 transition-colors hover:bg-muted/30"
        >
          <div className="flex items-center gap-2">
            <HandCoinsIcon className="size-5 text-amber-600" />
            <h2 className="font-semibold">{t("dashboard.toCollect.title")}</h2>
            <ArrowRightIcon className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </div>
          <p className="mt-3 text-2xl font-semibold tabular-nums">
            {formatMoneyWhole(metrics?.toCollect.amountMad ?? 0, currency)}
          </p>
          <p className="text-xs text-muted-foreground">
            {(metrics?.toCollect.amountMad ?? 0) > 0
              ? t("dashboard.toCollect.detail", {
                  customers: metrics?.toCollect.customers ?? 0,
                  bookings: metrics?.toCollect.bookings ?? 0,
                })
              : t("dashboard.toCollect.none")}
          </p>
        </Link>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <PackageIcon className="size-5 text-primary" />
            <h2 className="font-semibold">{t("dashboard.packsToFollowUp.title")}</h2>
            <span className="ml-auto text-sm tabular-nums text-muted-foreground">
              {metrics?.packsToFollowUp.length ?? 0}
            </span>
          </div>
          {(metrics?.packsToFollowUp.length ?? 0) === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t("dashboard.packsToFollowUp.none")}</p>
          ) : (
            <ul className="mt-2 divide-y">
              {metrics!.packsToFollowUp.slice(0, 4).map((p) => (
                <li key={p.pack_id} className="flex items-center gap-3 py-2 text-sm">
                  <Link href={`/studio/customers/${p.customer_id}`} className="truncate font-medium hover:underline">
                    {p.name}
                  </Link>
                  <span className="truncate text-xs text-muted-foreground">{p.phone ?? p.email}</span>
                  <span className="ml-auto shrink-0 text-xs text-amber-700 dark:text-amber-400">
                    {t("dashboard.packsToFollowUp.item", {
                      count: p.left,
                      date: formatDate(p.expires_at),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {(metrics?.packsToFollowUp.length ?? 0) > 4 && (
            <Link href="/studio/insights" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
              {t("dashboard.packsToFollowUp.seeAll", { count: metrics!.packsToFollowUp.length })}
            </Link>
          )}
        </div>
      </div>

      {/* Two-column: Upcoming sessions + Channel mix (mix hidden on single-channel plans) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Upcoming — full width when the channel-mix widget is hidden */}
        <div
          className={`${showChannelMix ? "lg:col-span-2" : "lg:col-span-3"} rounded-xl border border-border bg-card`}
        >
          <div className="flex items-center justify-between p-5 border-b border-border">
            <div className="flex items-center gap-2">
              <CalendarIcon className="size-5 text-primary" />
              <h2 className="font-semibold">{t("dashboard.next24Hours")}</h2>
            </div>
            <Link href="/studio/schedule">
              <Button variant="ghost" size="sm">
                {t("dashboard.viewSchedule")}
                <ArrowRightIcon className="size-4 ml-1" />
              </Button>
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-muted-foreground">{t("dashboard.noUpcoming")}</p>
              <Link href="/studio/schedule">
                <Button variant="outline" size="sm" className="mt-3">
                  <PlusIcon className="size-4 mr-1.5" />
                  {t("dashboard.createSession")}
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {upcoming.map((s) => {
                const start = new Date(s.start_time);
                const end = new Date(s.end_time);
                const isToday = start.toDateString() === studioNow().toDateString();
                const fillPct = s.capacity > 0 ? Math.min(100, Math.round((s.booked_count / s.capacity) * 100)) : 0;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="text-center min-w-12 shrink-0">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {isToday ? t("dashboard.today") : formatDateCustom(start, { weekday: "short" })}
                        </p>
                        <p className="text-lg font-bold leading-tight">
                          {formatTime(start)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{s.service?.name ?? t("dashboard.sessionFallback")}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {formatTime(start)}
                          {" — "}
                          {formatTime(end)}
                          {s.provider?.name ? ` · ${s.provider.name}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-sm tabular-nums">
                          <span className="font-semibold">{s.booked_count}</span>
                          <span className="text-muted-foreground">/{s.capacity}</span>
                        </p>
                        <div className="mt-0.5 h-1 w-16 rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              fillPct >= 100
                                ? "bg-amber-500"
                                : fillPct >= 80
                                  ? "bg-emerald-500"
                                  : "bg-primary/60"
                            }`}
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={
                          s.status === "available"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 text-[10px]"
                            : s.status === "full"
                              ? "border-amber-300 bg-amber-50 text-amber-700 text-[10px]"
                              : "text-[10px]"
                        }
                      >
                        {t.has(`dashboard.sessionStatus.${s.status}`)
                          ? t(`dashboard.sessionStatus.${s.status}`)
                          : s.status}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Channel mix (1/3 width) — only when the plan grants both channels */}
        {showChannelMix && (
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUpIcon className="size-5 text-primary" />
            <h2 className="font-semibold">{t("dashboard.channelMix")}</h2>
          </div>

          {channelTotal === 0 ? (
            <p className="text-xs text-muted-foreground py-4">{t("dashboard.noBookingsRange")}</p>
          ) : (
            <div className="space-y-4">
              {/* Marketplace */}
              <div>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <ShoppingBagIcon className="size-3.5 text-violet-600" />
                    <span>{t("dashboard.marketplace")}</span>
                  </div>
                  <span className="tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">{channels.marketplace}</span>{" "}
                    · {marketplacePct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-violet-500" style={{ width: `${marketplacePct}%` }} />
                </div>
              </div>

              {/* Direct */}
              <div>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <GlobeIcon className="size-3.5 text-emerald-600" />
                    <span>{t("dashboard.directPage")}</span>
                  </div>
                  <span className="tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">{channels.direct}</span>{" "}
                    · {100 - marketplacePct}%
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${100 - marketplacePct}%` }}
                  />
                </div>
              </div>

              <div className="pt-3 border-t text-xs text-muted-foreground">
                {t("dashboard.totalBookingsRange", { count: channelTotal })}
              </div>
            </div>
          )}
        </div>
        )}
      </div>

      {/* Quick Links */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href="/studio/bookings" className="group">
          <div className="rounded-xl border border-border bg-card p-5 hover:border-primary/30 transition-all">
            <BookOpenIcon className="size-5 text-primary mb-3" />
            <h3 className="font-semibold group-hover:text-primary transition-colors">{t("dashboard.quickLinks.manageBookings")}</h3>
            <p className="text-sm text-muted-foreground mt-1">{t("dashboard.quickLinks.manageBookingsDesc")}</p>
          </div>
        </Link>
        <Link href="/studio/services" className="group">
          <div className="rounded-xl border border-border bg-card p-5 hover:border-primary/30 transition-all">
            <ClockIcon className="size-5 text-primary mb-3" />
            <h3 className="font-semibold group-hover:text-primary transition-colors">{t("dashboard.quickLinks.servicesPricing")}</h3>
            <p className="text-sm text-muted-foreground mt-1">{t("dashboard.quickLinks.servicesPricingDesc")}</p>
          </div>
        </Link>
        <Link href="/studio/customers" className="group">
          <div className="rounded-xl border border-border bg-card p-5 hover:border-primary/30 transition-all">
            <UsersIcon className="size-5 text-primary mb-3" />
            <h3 className="font-semibold group-hover:text-primary transition-colors">{t("dashboard.quickLinks.customers")}</h3>
            <p className="text-sm text-muted-foreground mt-1">{t("dashboard.quickLinks.customersDesc")}</p>
          </div>
        </Link>
      </div>
    </BaseLayout>
  );
}
