"use client";

// Check-in du jour — one participant, as a card (grid, touch) or a row (list).
// Layout rule (team, 2026-12-22): attendance is a state control (tap the card /
// Présent | Absent switch), ONE visible main action (pay), everything else in ⋯.

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  BanIcon,
  CheckIcon,
  MoreHorizontalIcon,
  RotateCcwIcon,
  TicketIcon,
  UserIcon,
  UserXIcon,
  WalletIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DeskAttendance, DeskBooking } from "@/lib/api/studio";
import { formatStudioClock } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export interface ParticipantContext {
  /** Present can be set (opens 1 h before the start, no upper limit). */
  checkinOpen: boolean;
  /** Absent can be set (from the start). */
  started: boolean;
  /** "08:00" — when check-in opens, for the hint. */
  opensAt: string;
  busy: boolean;
  locale: string;
  money: (v: number) => string;
  onMark: (b: DeskBooking, value: DeskAttendance) => void;
  onUsePack: (b: DeskBooking) => void;
  onCollect: (b: DeskBooking) => void;
  onCancel: (b: DeskBooking) => void;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

/** What the booking is: "Séance", "Essai", "Pack · 2/3". */
function useOfferLabel() {
  const t = useTranslations("studioMain.desk");
  return (b: DeskBooking) => {
    if (b.payment_status === "covered_by_pack") {
      const pack = b.packs.find((p) => p.pack_id === b.customer_pack_id);
      return pack ? t("chips.packBalance", { remaining: pack.remaining, total: pack.sessions_total }) : t("chips.pack");
    }
    if (b.sale_type === "trial") return t("offer.trial");
    if (b.sale_type === "pack") return t("chips.pack");
    if (b.channel_type === "marketplace") return t("offer.marketplace");
    return t("offer.single");
  };
}

/** The one visible main action: use the pack, or collect. None once settled. */
function MainAction({ b, ctx, block }: { b: DeskBooking; ctx: ParticipantContext; block?: boolean }) {
  const t = useTranslations("studioMain.desk");
  if (b.payment_status !== "to_pay") return null;
  const pack = b.packs[0];
  if (pack) {
    return (
      <Button
        size="sm"
        variant="outline"
        className={cn("border-primary/40 text-primary hover:bg-primary/5", block && "w-full h-10")}
        disabled={ctx.busy}
        onClick={(e) => {
          e.stopPropagation();
          ctx.onUsePack(b);
        }}
      >
        <TicketIcon className="size-4 mr-1.5" />
        {t("actions.usePackBalance", { remaining: pack.remaining, total: pack.sessions_total })}
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      className={cn("bg-amber-600 text-white hover:bg-amber-700", block && "w-full h-10")}
      disabled={ctx.busy}
      onClick={(e) => {
        e.stopPropagation();
        ctx.onCollect(b);
      }}
    >
      <WalletIcon className="size-4 mr-1.5" />
      {t("actions.collect")}
      <span className="ml-2 shrink-0 rounded bg-white/20 px-1.5 py-0.5 text-xs tabular-nums">{ctx.money(b.price_mad)}</span>
    </Button>
  );
}

/** ⋯ — every other action, only when it applies; destructive last. */
function MoreMenu({ b, ctx, className }: { b: DeskBooking; ctx: ParticipantContext; className?: string }) {
  const t = useTranslations("studioMain.desk");
  const marked = b.attendance_status !== "unmarked";
  const packIsMain = b.payment_status === "to_pay" && b.packs.length > 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("size-8 shrink-0", className)}
          aria-label={t("actions.more")}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontalIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onClick={(e) => e.stopPropagation()}>
        {b.attendance_status !== "present" && (
          <DropdownMenuItem disabled={!ctx.checkinOpen} onClick={() => ctx.onMark(b, "present")}>
            <CheckIcon className="size-4 mr-2" />
            {t("actions.markPresent")}
          </DropdownMenuItem>
        )}
        {b.attendance_status !== "absent" && (
          <DropdownMenuItem disabled={!ctx.started} onClick={() => ctx.onMark(b, "absent")}>
            <UserXIcon className="size-4 mr-2" />
            {ctx.started ? t("actions.markAbsent") : t("absentFromStart")}
          </DropdownMenuItem>
        )}
        {marked && (
          <DropdownMenuItem onClick={() => ctx.onMark(b, "unmarked")}>
            <RotateCcwIcon className="size-4 mr-2" />
            {t("actions.reset")}
          </DropdownMenuItem>
        )}
        {packIsMain && (
          <DropdownMenuItem onClick={() => ctx.onCollect(b)}>
            <WalletIcon className="size-4 mr-2" />
            {t("actions.collectOther")}
          </DropdownMenuItem>
        )}
        {b.entity_customer_id && (
          <DropdownMenuItem asChild>
            <Link href={`/studio/customers/${b.entity_customer_id}`}>
              <UserIcon className="size-4 mr-2" />
              {t("actions.customerFile")}
            </Link>
          </DropdownMenuItem>
        )}
        {/* Same rule as the API: only a booking not yet marked present/absent can be cancelled. */}
        {b.channel_type !== "marketplace" && b.attendance_status === "unmarked" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => ctx.onCancel(b)}>
              <BanIcon className="size-4 mr-2" />
              {t("actions.cancelBooking")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Small status line: "Arrivé·e à 09:42", "Absent·e", "Payé · Espèces". */
function StatusLine({ b, ctx, center }: { b: DeskBooking; ctx: ParticipantContext; center?: boolean }) {
  const t = useTranslations("studioMain.desk");
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", center && "justify-center")}>
      {b.attendance_status === "present" && (
        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
          {b.checked_in_at ? t("arrivedAt", { time: formatStudioClock(b.checked_in_at, ctx.locale) }) : t("chips.present")}
        </span>
      )}
      {b.attendance_status === "absent" && (
        <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/15 dark:text-red-400">
          {t("chips.absent")}
        </span>
      )}
      {b.payment_status === "paid" && (
        <span className="text-xs text-emerald-700">
          {t("chips.paid", { method: t(`methods.${b.sale?.payment_method ?? "cash"}`) })}
        </span>
      )}
    </div>
  );
}

function Avatar({ b, size = "md" }: { b: DeskBooking; size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-16 text-lg" : "size-9 text-xs";
  if (b.attendance_status === "present")
    return (
      <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white ring-4 ring-emerald-100 dark:ring-emerald-500/20", box)}>
        <CheckIcon className={size === "lg" ? "size-8" : "size-4"} strokeWidth={3} />
      </span>
    );
  if (b.attendance_status === "absent")
    return (
      <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-red-500 text-white ring-4 ring-red-100 dark:ring-red-500/20", box)}>
        <XIcon className={size === "lg" ? "size-8" : "size-4"} strokeWidth={3} />
      </span>
    );
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full border-2 border-dashed border-primary/30 bg-primary/5 font-semibold text-primary",
        box,
      )}
    >
      {initials(b.name)}
    </span>
  );
}

const tone = (b: DeskBooking) =>
  b.payment_status === "to_pay"
    ? "border-amber-200 bg-amber-50/50 dark:border-amber-500/30 dark:bg-amber-500/5"
    : b.attendance_status === "present"
      ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-500/5"
      : b.attendance_status === "absent"
        ? "border-red-200 bg-red-50/40 dark:border-red-500/30 dark:bg-red-500/5"
        : "";

// ============================================================================
// GRID — tap the card to check in (touch screens)
// ============================================================================

export function ParticipantCard({ b, ctx }: { b: DeskBooking; ctx: ParticipantContext }) {
  const t = useTranslations("studioMain.desk");
  const offer = useOfferLabel();
  const tappable = b.attendance_status === "unmarked" && ctx.checkinOpen && !ctx.busy;

  return (
    <div
      role={tappable ? "button" : undefined}
      tabIndex={tappable ? 0 : undefined}
      aria-label={tappable ? t("tapToCheckIn") + " · " + b.name : undefined}
      onClick={() => tappable && ctx.onMark(b, "present")}
      onKeyDown={(e) => {
        if (tappable && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          ctx.onMark(b, "present");
        }
      }}
      className={cn(
        "relative flex flex-col items-center gap-2 rounded-2xl border p-4 pt-5 text-center transition select-none",
        tone(b),
        tappable && "cursor-pointer hover:border-primary/50 hover:shadow-sm active:scale-[0.98]",
        ctx.busy && "opacity-70",
      )}
    >
      {b.channel_type === "marketplace" && (
        <span className="absolute left-3 top-3 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
          Moovli
        </span>
      )}
      <MoreMenu b={b} ctx={ctx} className="absolute right-1.5 top-1.5" />

      <Avatar b={b} size="lg" />
      <div className="min-w-0 w-full">
        <p className="truncate font-semibold">{b.name}</p>
        <p className="truncate text-xs text-muted-foreground">{offer(b)}</p>
      </div>

      {b.attendance_status === "unmarked" ? (
        <p className="text-xs font-medium text-muted-foreground">
          {ctx.checkinOpen ? t("tapToCheckIn") : t("checkinOpensAt", { time: ctx.opensAt })}
        </p>
      ) : (
        <StatusLine b={b} ctx={ctx} center />
      )}

      <div className="mt-auto w-full pt-1 empty:hidden">
        <MainAction b={b} ctx={ctx} block />
      </div>
    </div>
  );
}

// ============================================================================
// LIST — one row per participant (mouse, big classes)
// ============================================================================

function AttendanceSwitch({ b, ctx }: { b: DeskBooking; ctx: ParticipantContext }) {
  const t = useTranslations("studioMain.desk");
  const seg = (value: "present" | "absent") => {
    const on = b.attendance_status === value;
    const allowed = value === "present" ? ctx.checkinOpen : ctx.started;
    return (
      <button
        type="button"
        aria-pressed={on}
        disabled={ctx.busy || (!on && !allowed)}
        title={!allowed && !on ? (value === "present" ? t("checkinOpensAt", { time: ctx.opensAt }) : t("absentFromStart")) : undefined}
        onClick={() => ctx.onMark(b, on ? "unmarked" : value)}
        className={cn(
          "flex h-9 items-center gap-1.5 px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          on
            ? value === "present"
              ? "bg-emerald-600 text-white"
              : "bg-red-600 text-white"
            : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        {value === "present" ? <CheckIcon className="size-4" /> : <UserXIcon className="size-4" />}
        {t(`actions.${value}`)}
      </button>
    );
  };
  return (
    <div className="inline-flex shrink-0 divide-x overflow-hidden rounded-lg border">
      {seg("present")}
      {seg("absent")}
    </div>
  );
}

export function ParticipantRow({ b, ctx }: { b: DeskBooking; ctx: ParticipantContext }) {
  const offer = useOfferLabel();
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 border-l-4 p-3",
        b.attendance_status === "present"
          ? "border-l-emerald-500"
          : b.attendance_status === "absent"
            ? "border-l-red-500"
            : b.payment_status === "to_pay"
              ? "border-l-amber-400"
              : "border-l-transparent",
      )}
    >
      <Avatar b={b} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          {b.name}
          {b.channel_type === "marketplace" && (
            <span className="rounded bg-primary/10 px-1 py-px text-[10px] font-semibold text-primary">Moovli</span>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {[offer(b), b.phone || b.email].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-1 empty:hidden">
          <StatusLine b={b} ctx={ctx} />
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <MainAction b={b} ctx={ctx} />
        <MoreMenu b={b} ctx={ctx} />
      </div>
      <AttendanceSwitch b={b} ctx={ctx} />
    </li>
  );
}
