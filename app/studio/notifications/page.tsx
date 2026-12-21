"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCheckIcon, SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NotificationItem } from "@/components/studio/notification-item";
import { studioApi, type StudioNotification } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";

const PAGE = 30;

export default function StudioNotificationsPage() {
  const t = useTranslations("studioNotifications");
  const router = useRouter();
  const { entityId } = useActiveEntity();
  const [items, setItems] = useState<StudioNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (offset: number) => {
      if (!entityId) return;
      setLoading(true);
      try {
        const r = await studioApi.getNotifications(entityId, { limit: PAGE, offset, unread: onlyUnread });
        setItems((prev) => (offset ? [...prev, ...r.data.notifications] : r.data.notifications));
        setTotal(r.data.total);
        setUnread(r.data.unread);
      } finally {
        setLoading(false);
      }
    },
    [entityId, onlyUnread],
  );

  useEffect(() => {
    load(0);
  }, [load]);

  const openOne = (n: StudioNotification) => {
    if (entityId && !n.is_read) studioApi.markNotificationsRead(entityId, [n.id]).catch(() => {});
    router.push(n.data.link || "/studio/bookings");
  };

  const readAll = async () => {
    if (!entityId) return;
    await studioApi.markNotificationsRead(entityId);
    setUnread(0);
    if (onlyUnread) load(0);
    else setItems((list) => list.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div className="p-6 md:p-8 max-w-3xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <div className="flex items-center gap-2">
          {unread > 0 && (
            <Button variant="outline" size="sm" onClick={readAll}>
              <CheckCheckIcon className="size-4 mr-1.5" />
              {t("markAllRead")}
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href="/studio/settings/notifications">
              <SettingsIcon className="size-4 mr-1.5" />
              {t("settings")}
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex gap-1">
        {[false, true].map((u) => (
          <Button
            key={String(u)}
            size="sm"
            variant={onlyUnread === u ? "secondary" : "ghost"}
            onClick={() => setOnlyUnread(u)}
          >
            {u ? t("filterUnread", { count: unread }) : t("filterAll")}
          </Button>
        ))}
      </div>

      <Card className="p-2">
        {!loading && items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="divide-y divide-border/60">
            {items.map((n) => (
              <NotificationItem key={n.id} n={n} onOpen={openOne} />
            ))}
          </div>
        )}
        {items.length < total && (
          <div className="p-2 text-center">
            <Button variant="ghost" size="sm" disabled={loading} onClick={() => load(items.length)}>
              {t("loadMore")}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
