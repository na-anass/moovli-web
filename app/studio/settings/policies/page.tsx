"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { studioApi, type EntityPolicies } from "@/lib/api/studio";
import { useActiveEntity } from "@/lib/studio/active-entity";
import { useSettings } from "@/lib/studio/settings-context";
import { SettingsHeader } from "@/components/studio/settings-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { InfoTip, type GlossaryTerm } from "@/components/ui/info-tip";
import { FormSection } from "@/components/shared/form-layout";
import { CalendarRangeIcon, CheckIcon, ClockIcon, MailIcon } from "lucide-react";

type PolicyKey = Exclude<keyof EntityPolicies, "absence_email">;

/** Each rule: its key, the minimum it accepts, and its i18n label/hint keys. */
const TIMING_FIELDS: { key: PolicyKey; min: number; label: string; hint: string; tip?: string }[] = [
  {
    key: "cancellation_free_hours",
    min: 0,
    label: "freeCancellationWindow",
    hint: "freeCancellationHint",
    tip: "freeCancellationWindow",
  },
  { key: "booking_cutoff_minutes", min: 0, label: "bookingCutoff", hint: "bookingCutoffHint" },
];

const LIMIT_FIELDS: { key: PolicyKey; min: number; label: string; hint: string }[] = [
  { key: "booking_horizon_days", min: 1, label: "bookingHorizon", hint: "bookingHorizonHint" },
  { key: "max_open_bookings", min: 0, label: "maxOpenBookings", hint: "maxOpenBookingsHint" },
];

const ALL_KEYS: PolicyKey[] = [...TIMING_FIELDS, ...LIMIT_FIELDS].map((f) => f.key);

export default function PoliciesSettingsPage() {
  const t = useTranslations("studioSettings.policies");
  const { entityId } = useActiveEntity();
  const { canEdit } = useSettings();

  const [policies, setPolicies] = useState<EntityPolicies | null>(null);
  const [values, setValues] = useState<Record<PolicyKey, string>>({
    cancellation_free_hours: "",
    booking_cutoff_minutes: "",
    booking_horizon_days: "",
    max_open_bookings: "",
  });
  const [absenceEmail, setAbsenceEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = (p: EntityPolicies) => {
    setPolicies(p);
    setAbsenceEmail(!!p.absence_email);
    setValues(
      Object.fromEntries(ALL_KEYS.map((k) => [k, String(p[k])])) as Record<PolicyKey, string>,
    );
  };

  useEffect(() => {
    if (!entityId) return;
    studioApi
      .getPolicies(entityId)
      .then((res) => load(res.data))
      .catch(console.error);
  }, [entityId]);

  const dirty =
    !!policies &&
    (ALL_KEYS.some((k) => Number(values[k]) !== policies[k]) || absenceEmail !== !!policies.absence_email);

  const save = async () => {
    if (!entityId) return;
    setBusy(true);
    setSaved(false);
    try {
      const fields = [...TIMING_FIELDS, ...LIMIT_FIELDS];
      const payload = {
        ...Object.fromEntries(fields.map((f) => [f.key, Math.max(f.min, parseInt(values[f.key]) || 0)])),
        absence_email: absenceEmail,
      } as Partial<EntityPolicies>;
      const res = await studioApi.updatePolicies(entityId, payload);
      load(res.data);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!entityId) {
    return <p className="text-muted-foreground">{t("noStudioAccess")}</p>;
  }

  const renderField = (f: { key: PolicyKey; min: number; label: string; hint: string; tip?: string }) => (
    <div key={f.key}>
      <label className="text-sm font-medium inline-flex items-center gap-1">
        {t(f.label)}
        {f.tip && <InfoTip term={f.tip as GlossaryTerm} />}
      </label>
      <Input
        type="number"
        min={f.min}
        className="mt-1.5"
        value={values[f.key]}
        disabled={!canEdit}
        onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
      />
      <p className="text-[11px] text-muted-foreground mt-1">{t(f.hint)}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <SettingsHeader title={t("title")} description={t("description")} />

      <FormSection title={t("sectionTitle")} icon={<ClockIcon className="size-5" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{TIMING_FIELDS.map(renderField)}</div>
      </FormSection>

      <FormSection title={t("limitsTitle")} icon={<CalendarRangeIcon className="size-5" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{LIMIT_FIELDS.map(renderField)}</div>
      </FormSection>

      <FormSection title={t("emailsTitle")} icon={<MailIcon className="size-5" />}>
        <div className="flex items-start gap-3">
          <Switch
            id="absence-email"
            checked={absenceEmail}
            disabled={!canEdit}
            onCheckedChange={setAbsenceEmail}
          />
          <div>
            <label htmlFor="absence-email" className="text-sm font-medium">
              {t("absenceEmail")}
            </label>
            <p className="text-[11px] text-muted-foreground mt-1">{t("absenceEmailHint")}</p>
          </div>
        </div>
      </FormSection>

      {canEdit && (
        <div className="flex items-center gap-2">
          <Button onClick={save} disabled={busy || !dirty}>
            {busy ? t("savingPolicies") : t("savePolicies")}
          </Button>
          {saved && (
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
              <CheckIcon className="size-3 mr-1" /> {t("saved")}
            </Badge>
          )}
        </div>
      )}
    </div>
  );
}
