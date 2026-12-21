"use client";

import { useTranslations } from "next-intl";
import { CalendarCheckIcon, CalendarXIcon, UserPlusIcon } from "lucide-react";
import type { StudioNotification } from "@/lib/api/studio";
import { formatDateTime, formatRelative } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const ICONS = {
  "studio.booking_created": { icon: CalendarCheckIcon, tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400" },
  "studio.booking_cancelled": { icon: CalendarXIcon, tone: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400" },
  "studio.customer_created": { icon: UserPlusIcon, tone: "bg-primary/10 text-primary" },
} as const;

/** One studio notification: icon, sentence in the member's language, time. */
export function NotificationItem({
  n,
  onOpen,
  compact = false,
}: {
  n: StudioNotification;
  onOpen: (n: StudioNotification) => void;
  compact?: boolean;
}) {
  const t = useTranslations("studioNotifications");
  const meta = ICONS[n.type] ?? ICONS["studio.booking_created"];
  const Icon = meta.icon;
  const event = n.type.replace("studio.", "");
  const name = n.data.customer_name || "—";
  const session = n.data.session_name
    ? `${n.data.session_name}${n.data.start ? ` · ${formatDateTime(n.data.start)}` : ""}`
    : null;

  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg text-left transition-colors hover:bg-muted",
        compact ? "px-2 py-2" : "px-3 py-3",
        !n.is_read && "bg-primary/5",
      )}
    >
      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", meta.tone)}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug">
          {t.rich(`events.${event}`, { name, b: (c) => <strong className="font-medium">{c}</strong> })}
          {n.data.late && <span className="text-amber-600"> · {t("late")}</span>}
        </span>
        {session && <span className="block truncate text-xs text-muted-foreground">{session}</span>}
        <span className="block text-[11px] text-muted-foreground mt-0.5">{formatRelative(n.created_at)}</span>
      </span>
      {!n.is_read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label={t("unread")} />}
    </button>
  );
}
