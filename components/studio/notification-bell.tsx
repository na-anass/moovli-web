"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BellIcon, CheckCheckIcon, SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NotificationItem } from "@/components/studio/notification-item";
import { studioApi, type StudioNotification } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";

const POLL_MS = 60_000;

/** Studio top-bar bell: unread badge, latest notifications, mark all read. */
export function NotificationBell() {
  const t = useTranslations("studioNotifications");
  const router = useRouter();
  const { entityId } = useActiveEntity();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<StudioNotification[] | null>(null);

  const refreshCount = useCallback(() => {
    if (!entityId || document.hidden) return;
    studioApi
      .getUnreadNotificationCount(entityId)
      .then((r) => setUnread(r.data.unread))
      .catch(() => {});
  }, [entityId]);

  useEffect(() => {
    refreshCount();
    const id = setInterval(refreshCount, POLL_MS);
    document.addEventListener("visibilitychange", refreshCount);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshCount);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (!open || !entityId) return;
    studioApi
      .getNotifications(entityId, { limit: 8 })
      .then((r) => {
        setItems(r.data.notifications);
        setUnread(r.data.unread);
      })
      .catch(() => setItems([]));
  }, [open, entityId]);

  const openOne = async (n: StudioNotification) => {
    setOpen(false);
    if (entityId && !n.is_read) {
      studioApi
        .markNotificationsRead(entityId, [n.id])
        .then((r) => setUnread(r.data.unread))
        .catch(() => {});
    }
    router.push(n.data.link || "/studio/notifications");
  };

  const readAll = async () => {
    if (!entityId) return;
    const r = await studioApi.markNotificationsRead(entityId);
    setUnread(r.data.unread);
    setItems((list) => list?.map((n) => ({ ...n, is_read: true })) ?? null);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 relative" aria-label={t("title")}>
          <BellIcon className="size-4 text-muted-foreground" />
          {unread > 0 && (
            <span
              data-testid="notification-badge"
              className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <p className="text-sm font-semibold">{t("title")}</p>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={readAll}>
                <CheckCheckIcon className="size-3.5 mr-1" />
                {t("markAllRead")}
              </Button>
            )}
            <Button variant="ghost" size="icon" className="size-7" asChild aria-label={t("settings")}>
              <Link href="/studio/settings/notifications" onClick={() => setOpen(false)}>
                <SettingsIcon className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
        <div className="max-h-[26rem] overflow-y-auto p-1.5">
          {items === null ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("loading")}</p>
          ) : items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            items.map((n) => <NotificationItem key={n.id} n={n} onOpen={openOne} compact />)
          )}
        </div>
        <div className="border-t p-1.5">
          <Button variant="ghost" size="sm" className="w-full text-xs" asChild>
            <Link href="/studio/notifications" onClick={() => setOpen(false)}>
              {t("seeAll")}
            </Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
