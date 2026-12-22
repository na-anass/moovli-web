"use client";

// Public planning (v2.0.0 booking-flow UI): a day strip + class chips, a quiet
// list of the day's classes, and (desktop only) the week grid. Remaining places
// are never shown to customers — a full class just says "Complet".

import { formatMoneyWhole } from "@/lib/money";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/lib/use-is-mobile";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BookingSheet } from "./booking-sheet";
import {
  formatTime,
  formatDateCustom,
  localDateStr,
  localMinutesOfDay,
  isPast as isPastInstant,
  studioNow,
} from "@/lib/datetime";

export interface SessionRow {
  id: string;
  start_time: string;
  end_time: string;
  capacity: number;
  booked_count: number;
  status: string;
  price_mad: number;
  service: { id: string; name: string; slug: string; duration_minutes: number } | null;
  provider: { id: string; name: string } | null;
}

interface Props {
  sessions: SessionRow[];
  studioSlug: string;
  entityId: string;
  channelId: string;
  studioName: string;
  studioAddress: string | null;
  currency: string;
  /** Booking closes this many minutes before the start (studio rule). */
  cutoffMinutes?: number;
}

type ViewMode = "calendar" | "list";
type TimeBucket = "any" | "morning" | "afternoon" | "evening";

const HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 06:00 → 22:00
const HOUR_HEIGHT = 60; // px
const MAX_DAYS = 60;

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Time-of-day filter by start hour.
const inTimeBucket = (iso: string, bucket: TimeBucket) => {
  if (bucket === "any") return true;
  const h = new Date(iso).getHours();
  if (bucket === "morning") return h < 12;
  if (bucket === "afternoon") return h >= 12 && h < 17;
  return h >= 17;
};

const isFull = (s: SessionRow) => s.capacity - s.booked_count <= 0;

export function BookingView({
  sessions: loadedSessions,
  studioSlug,
  entityId,
  channelId,
  studioName,
  studioAddress,
  currency,
  cutoffMinutes = 0,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("booking");
  const isMobile = useIsMobile();

  const [view, setView] = useState<ViewMode>("list");
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [instructorFilter, setInstructorFilter] = useState<string>("all");
  const [timeFilter, setTimeFilter] = useState<TimeBucket>("any");
  // The calendar starts today: past days are never shown (no going back).
  const [calendarDate, setCalendarDate] = useState(() => startOfDay(studioNow()));

  // A page left open drops sessions as they close for booking.
  const [now, setNow] = useState(() => studioNow().getTime());
  useEffect(() => {
    const id = setInterval(() => setNow(studioNow().getTime()), 60_000);
    return () => clearInterval(id);
  }, []);
  const sessions = useMemo(
    () =>
      loadedSessions
        .filter((s) => new Date(s.start_time).getTime() - cutoffMinutes * 60_000 > now)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [loadedSessions, cutoffMinutes, now],
  );

  // Booking sheet — opened from a class row; URL syncs to ?book=<sessionId>
  // so it's shareable + back-button friendly.
  const bookId = searchParams.get("book");
  const activeSession = useMemo(
    () => (bookId ? sessions.find((s) => s.id === bookId) ?? null : null),
    [bookId, sessions],
  );
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setSheetOpen(Boolean(bookId && activeSession));
  }, [bookId, activeSession]);

  const openBooking = (sessionId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("book", sessionId);
    router.replace(`?${params.toString()}`, { scroll: false });
  };

  const closeBooking = (open: boolean) => {
    setSheetOpen(open);
    if (!open) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("book");
      const qs = params.toString();
      router.replace(qs ? `?${qs}` : window.location.pathname, { scroll: false });
    }
  };

  // Distinct classes + instructors for the chips / filters.
  const services = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    sessions.forEach((s) => {
      if (s.service?.id && !m.has(s.service.id)) m.set(s.service.id, { id: s.service.id, name: s.service.name });
    });
    return Array.from(m.values());
  }, [sessions]);

  const instructors = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    sessions.forEach((s) => {
      if (s.provider?.id && !m.has(s.provider.id)) m.set(s.provider.id, { id: s.provider.id, name: s.provider.name });
    });
    return Array.from(m.values());
  }, [sessions]);

  const filtered = useMemo(
    () =>
      sessions.filter(
        (s) =>
          (serviceFilter === "all" || s.service?.id === serviceFilter) &&
          (instructorFilter === "all" || s.provider?.id === instructorFilter) &&
          inTimeBucket(s.start_time, timeFilter),
      ),
    [sessions, serviceFilter, instructorFilter, timeFilter],
  );
  const activeFilterCount = (instructorFilter !== "all" ? 1 : 0) + (timeFilter !== "any" ? 1 : 0);

  // Sessions per day ("YYYY-MM-DD", studio wall clock).
  const sessionsByDay = useMemo(() => {
    const map = new Map<string, SessionRow[]>();
    filtered.forEach((s) => {
      const key = localDateStr(new Date(s.start_time));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    });
    return map;
  }, [filtered]);

  // Day strip: today → the last day with a class (at least a week).
  const days = useMemo(() => {
    const first = startOfDay(studioNow());
    const last = sessions.length ? startOfDay(new Date(sessions[sessions.length - 1].start_time)) : first;
    const span = Math.min(MAX_DAYS, Math.max(7, Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1));
    return Array.from({ length: span }, (_, i) => {
      const d = new Date(first);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [sessions]);

  const [selectedDay, setSelectedDay] = useState<string>(() => {
    const first = sessions[0];
    return first ? localDateStr(new Date(first.start_time)) : localDateStr(studioNow());
  });
  const selectedDate = days.find((d) => localDateStr(d) === selectedDay) ?? days[0];
  const daySessions = sessionsByDay.get(selectedDay) ?? [];
  const nextDayWithClasses = useMemo(
    () => days.find((d) => localDateStr(d) > selectedDay && (sessionsByDay.get(localDateStr(d))?.length ?? 0) > 0),
    [days, selectedDay, sessionsByDay],
  );

  const stripRef = useRef<HTMLDivElement>(null);
  const scrollStrip = (dir: 1 | -1) =>
    stripRef.current?.scrollBy({ left: dir * stripRef.current.clientWidth * 0.9, behavior: "smooth" });
  // Keep the selected day in view (e.g. after "next available").
  useEffect(() => {
    stripRef.current
      ?.querySelector<HTMLElement>(`[data-day="${selectedDay}"]`)
      ?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [selectedDay]);

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date(calendarDate);
        d.setDate(d.getDate() + i);
        return d;
      }),
    [calendarDate],
  );
  const today = startOfDay(studioNow());
  const canGoBack = calendarDate.getTime() > today.getTime();
  const goPrevWeek = () => {
    const d = new Date(calendarDate);
    d.setDate(d.getDate() - 7);
    setCalendarDate(d.getTime() < today.getTime() ? today : d);
  };
  const goNextWeek = () => {
    const d = new Date(calendarDate);
    d.setDate(d.getDate() + 7);
    setCalendarDate(d);
  };
  const goThisWeek = () => setCalendarDate(startOfDay(studioNow()));

  const showWeek = view === "calendar" && !isMobile;
  const chip = (active: boolean) =>
    cn(
      "h-8 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors",
      active
        ? "border-transparent bg-primary/10 text-primary"
        : "border-border text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="space-y-4">
      {/* Day strip (list view) */}
      {!showWeek && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">
              {capitalize(formatDateCustom(selectedDate, { month: "long", year: "numeric" }))}
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollStrip(-1)}
                aria-label={t("view.prevDays")}
                className="flex size-7 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground"
              >
                <ChevronLeftIcon className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollStrip(1)}
                aria-label={t("view.nextDays")}
                className="flex size-7 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground"
              >
                <ChevronRightIcon className="size-3.5" />
              </button>
            </div>
          </div>
          <div
            ref={stripRef}
            className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {days.map((d, i) => {
              const key = localDateStr(d);
              const active = key === selectedDay;
              const has = (sessionsByDay.get(key)?.length ?? 0) > 0;
              return (
                <button
                  key={key}
                  type="button"
                  data-day={key}
                  onClick={() => setSelectedDay(key)}
                  aria-pressed={active}
                  className={cn(
                    "flex h-14 w-12 shrink-0 snap-start flex-col items-center justify-center rounded-xl border text-center transition-colors",
                    active ? "border-foreground bg-foreground text-background" : "hover:bg-muted/60",
                    !has && !active && "text-muted-foreground/60",
                  )}
                >
                  <span className="text-[10px] font-medium uppercase leading-none">
                    {i === 0 ? t("view.todayShort") : formatDateCustom(d, { weekday: "short" }).replace(".", "")}
                  </span>
                  <span className="mt-1 text-base font-semibold leading-none">{d.getDate()}</span>
                  <span
                    className={cn(
                      "mt-1 size-1 rounded-full",
                      has ? (active ? "bg-background" : "bg-primary") : "bg-transparent",
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Class chips + filters + (desktop) view switch */}
      <div className="flex items-center gap-2">
        <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {services.length > 1 && (
            <>
              <button type="button" className={chip(serviceFilter === "all")} onClick={() => setServiceFilter("all")}>
                {t("view.allServices")}
              </button>
              {services.map((s) => (
                <button key={s.id} type="button" className={chip(serviceFilter === s.id)} onClick={() => setServiceFilter(s.id)}>
                  {s.name}
                </button>
              ))}
            </>
          )}
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={cn(chip(activeFilterCount > 0), "inline-flex items-center gap-1.5")}>
              <SlidersHorizontalIcon className="size-3.5" />
              {t("view.filters")}
              {activeFilterCount > 0 && <span className="tabular-nums">· {activeFilterCount}</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 space-y-4">
            {instructors.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("view.coach")}</p>
                <Select value={instructorFilter} onValueChange={setInstructorFilter}>
                  <SelectTrigger className="h-9 w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("view.allInstructors")}</SelectItem>
                    {instructors.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">{t("view.timeOfDay")}</p>
              <div className="flex flex-wrap gap-1.5">
                {(["any", "morning", "afternoon", "evening"] as const).map((b) => (
                  <button key={b} type="button" className={chip(timeFilter === b)} onClick={() => setTimeFilter(b)}>
                    {t(`view.time${capitalize(b)}`)}
                  </button>
                ))}
              </div>
            </div>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setInstructorFilter("all");
                  setTimeFilter("any");
                }}
                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                {t("view.clearFilters")}
              </button>
            )}
          </PopoverContent>
        </Popover>
        <div className="hidden items-center rounded-full border p-0.5 sm:flex">
          {(["list", "calendar"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors",
                view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v === "list" ? <ListIcon className="size-3" /> : <CalendarIcon className="size-3" />}
              {t(v === "list" ? "view.list" : "view.week")}
            </button>
          ))}
        </div>
      </div>

      {showWeek ? (
        <CalendarView
          weekDays={weekDays}
          sessionsByDay={sessionsByDay}
          accent="var(--primary)"
          currency={currency}
          onBook={openBooking}
          onPrev={goPrevWeek}
          canGoBack={canGoBack}
          onNext={goNextWeek}
          onToday={goThisWeek}
        />
      ) : sessions.length === 0 ? (
        <p className="rounded-2xl border px-4 py-10 text-center text-sm text-muted-foreground">{t("view.noUpcoming")}</p>
      ) : (
        <section className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {capitalize(formatDateCustom(selectedDate, { weekday: "long", day: "numeric", month: "long" }))}
            {daySessions.length > 0 && <> · {t("view.dayCount", { count: daySessions.length })}</>}
          </p>
          {daySessions.length === 0 ? (
            <div className="rounded-2xl border px-4 py-10 text-center">
              <p className="text-sm font-semibold">{t("view.noClassesDay")}</p>
              {nextDayWithClasses && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(localDateStr(nextDayWithClasses))}
                  className="mt-2 text-sm font-medium text-primary hover:underline"
                >
                  {t("view.nextAvailable", {
                    day: capitalize(formatDateCustom(nextDayWithClasses, { weekday: "short", day: "numeric" })),
                  })}
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y rounded-2xl border">
              {daySessions.map((s) => (
                <ClassRow key={s.id} session={s} currency={currency} onBook={openBooking} />
              ))}
            </ul>
          )}
        </section>
      )}

      <BookingSheet
        open={sheetOpen}
        onOpenChange={closeBooking}
        session={activeSession}
        studioSlug={studioSlug}
        entityId={entityId}
        channelId={channelId}
        studioName={studioName}
        studioAddress={studioAddress}
        currency={currency}
      />
    </div>
  );
}

function ClassRow({
  session: s,
  currency,
  onBook,
}: {
  session: SessionRow;
  currency: string;
  onBook: (sessionId: string) => void;
}) {
  const t = useTranslations("booking");
  const full = isFull(s);
  return (
    <li className={cn("flex items-center gap-3 px-4 py-3.5", full && "opacity-60")}>
      <div className="w-12 shrink-0">
        <p className="text-sm font-semibold tabular-nums">{formatTime(s.start_time)}</p>
        {s.service?.duration_minutes != null && (
          <p className="text-[11px] text-muted-foreground">{t("session.durationMin", { minutes: s.service.duration_minutes })}</p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-semibold leading-snug">{s.service?.name ?? t("session.fallbackName")}</p>
        <p className="truncate text-xs text-muted-foreground">
          {s.provider?.name ? t("session.withInstructor", { name: s.provider.name }) : " "}
        </p>
      </div>
      <p className="shrink-0 text-sm font-semibold tabular-nums">{formatMoneyWhole(s.price_mad, currency)}</p>
      {full ? (
        <span className="inline-flex h-9 w-[84px] shrink-0 items-center justify-center rounded-lg border text-xs font-medium text-muted-foreground">
          {t("session.full")}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onBook(s.id)}
          className="inline-flex h-9 w-[84px] shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98]"
        >
          {t("session.book")}
        </button>
      )}
    </li>
  );
}

// ============================================================================
// CALENDAR VIEW
// ============================================================================

function CalendarView({
  weekDays,
  sessionsByDay,
  accent,
  currency,
  onBook,
  onPrev,
  onNext,
  onToday,
  canGoBack,
}: {
  weekDays: Date[];
  sessionsByDay: Map<string, SessionRow[]>;
  accent: string;
  currency: string;
  onBook: (sessionId: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  canGoBack: boolean;
}) {
  const t = useTranslations("booking");
  const today = studioNow();

  return (
    <div className="rounded-lg border overflow-hidden bg-card">
      {/* Week navigator */}
      <div className="flex items-center justify-between border-b p-3">
        <div className="flex items-center gap-1">
          <button
            onClick={onPrev}
            disabled={!canGoBack}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent"
            aria-label={t("view.previousWeek")}
          >
            <ChevronLeftIcon className="size-4" />
          </button>
          <button
            onClick={onToday}
            className="px-2 py-1 text-xs font-medium rounded hover:bg-muted"
          >
            {t("view.today")}
          </button>
          <button
            onClick={onNext}
            className="p-1.5 rounded hover:bg-muted"
            aria-label={t("view.nextWeek")}
          >
            <ChevronRightIcon className="size-4" />
          </button>
        </div>
        <div className="text-sm font-semibold">
          {formatDateCustom(weekDays[0], { day: "numeric", month: "long" })} —{" "}
          {formatDateCustom(weekDays[6], { day: "numeric", month: "long", year: "numeric" })}
        </div>
        <div className="w-[120px]" />
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-[60px_repeat(7,1fr)] border-b text-xs">
        <div className="border-r" />
        {weekDays.map((d) => {
          const isToday = sameDay(d, today);
          return (
            <div
              key={d.toISOString()}
              className={`p-2 text-center border-r last:border-r-0 ${isToday ? "bg-muted/50" : ""}`}
            >
              <div className="text-muted-foreground uppercase tracking-wider">
                {formatDateCustom(d, { weekday: "short" })}
              </div>
              <div
                className={`text-base font-semibold mt-0.5 ${isToday ? "text-foreground" : ""}`}
                style={isToday ? { color: accent } : undefined}
              >
                {d.getDate()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Time grid */}
      <div className="relative grid grid-cols-[60px_repeat(7,1fr)] overflow-x-auto">
        {/* Hour rail */}
        <div className="border-r">
          {HOURS.map((h) => (
            <div
              key={h}
              className="border-b text-[10px] text-muted-foreground text-right pr-1.5 pt-1"
              style={{ height: HOUR_HEIGHT }}
            >
              {String(h).padStart(2, "0")}:00
            </div>
          ))}
        </div>

        {/* Day columns */}
        {weekDays.map((d) => {
          const dayKey = localDateStr(d);
          const daySessions = sessionsByDay.get(dayKey) ?? [];
          return (
            <div
              key={d.toISOString()}
              className="relative border-r last:border-r-0"
              style={{ height: HOURS.length * HOUR_HEIGHT }}
            >
              {/* Hour grid lines */}
              {HOURS.map((h) => (
                <div
                  key={h}
                  className="absolute left-0 right-0 border-b border-border/40"
                  style={{ top: (h - HOURS[0]) * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                />
              ))}

              {/* Sessions */}
              {daySessions.map((s) => {
                const startMins = localMinutesOfDay(s.start_time);
                const endMins = localMinutesOfDay(s.end_time);
                const baseMin = HOURS[0] * 60;
                const top = ((startMins - baseMin) / 60) * HOUR_HEIGHT;
                const height = Math.max(28, ((endMins - startMins) / 60) * HOUR_HEIGHT - 2);
                const spotsLeft = s.capacity - s.booked_count;
                const isFull = spotsLeft <= 0;
                const isPast = isPastInstant(s.end_time);

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => !isFull && !isPast && onBook(s.id)}
                    disabled={isFull || isPast}
                    className={`absolute left-0.5 right-0.5 rounded-md border px-2 py-1 overflow-hidden text-[11px] leading-tight text-left transition ${
                      isFull || isPast
                        ? "opacity-50 cursor-not-allowed bg-muted"
                        : "hover:z-10 cursor-pointer"
                    }`}
                    style={{
                      top,
                      height,
                      borderLeftColor: accent,
                      borderLeftWidth: 3,
                      backgroundColor: isFull || isPast ? undefined : `color-mix(in srgb, ${accent} 8%, transparent)`,
                    }}
                  >
                    <div className="font-medium truncate">{formatTime(s.start_time)}</div>
                    <div className="truncate text-foreground/70">{s.service?.name ?? t("session.fallbackName")}</div>
                    {height > 50 && (
                      <div className="truncate text-[10px] text-muted-foreground mt-0.5">
                        {s.provider?.name ? t("session.withInstructor", { name: s.provider.name }) : ""}
                      </div>
                    )}
                    {height > 70 && (
                      <div className="absolute bottom-1 right-1 text-[10px] font-medium" style={{ color: accent }}>
                        {formatMoneyWhole(s.price_mad, currency)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
