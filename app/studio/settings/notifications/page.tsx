"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BellIcon, CheckIcon } from "lucide-react";
import { studioApi, type StudioNotificationPref } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";
import { SettingsHeader } from "@/components/studio/settings-header";
import { FormSection } from "@/components/shared/form-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

type Channel = "in_app" | "email";
const CHANNELS: Channel[] = ["in_app", "email"];

/** Each team member chooses for themself: bell and/or email, per event. */
export default function NotificationSettingsPage() {
  const t = useTranslations("studioNotifications.prefs");
  const { entityId } = useActiveEntity();
  const [saved, setSaved] = useState<StudioNotificationPref[] | null>(null);
  const [prefs, setPrefs] = useState<StudioNotificationPref[]>([]);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (!entityId) return;
    studioApi
      .getNotificationPrefs(entityId)
      .then((r) => {
        setSaved(r.data);
        setPrefs(r.data);
      })
      .catch(console.error);
  }, [entityId]);

  const dirty = !!saved && JSON.stringify(saved) !== JSON.stringify(prefs);

  const toggle = (event: string, channel: Channel, value: boolean) =>
    setPrefs((list) => list.map((p) => (p.event === event ? { ...p, [channel]: value } : p)));

  const save = async () => {
    if (!entityId) return;
    setBusy(true);
    setOk(false);
    try {
      const r = await studioApi.updateNotificationPrefs(entityId, prefs);
      setSaved(r.data);
      setPrefs(r.data);
      setOk(true);
      setTimeout(() => setOk(false), 3000);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SettingsHeader title={t("title")} description={t("description")} />

      <FormSection title={t("sectionTitle")} icon={<BellIcon className="size-5" />}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">{t("event")}</th>
                {CHANNELS.map((c) => (
                  <th key={c} className="py-2 px-4 font-medium text-center w-28">
                    {t(`channels.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {prefs.map((p) => (
                <tr key={p.event}>
                  <td className="py-3 pr-4">
                    <p className="font-medium">{t(`events.${p.event}.label`)}</p>
                    <p className="text-[11px] text-muted-foreground">{t(`events.${p.event}.hint`)}</p>
                  </td>
                  {CHANNELS.map((c) => (
                    <td key={c} className="py-3 px-4 text-center">
                      <Switch
                        aria-label={`${t(`events.${p.event}.label`)} · ${t(`channels.${c}`)}`}
                        checked={p[c]}
                        onCheckedChange={(v) => toggle(p.event, c, v)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground mt-3">{t("personal")}</p>
      </FormSection>

      <div className="flex items-center gap-2">
        <Button onClick={save} disabled={busy || !dirty}>
          {busy ? t("saving") : t("save")}
        </Button>
        {ok && (
          <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
            <CheckIcon className="size-3 mr-1" /> {t("saved")}
          </Badge>
        )}
      </div>
    </div>
  );
}
