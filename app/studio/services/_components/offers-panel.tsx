"use client";

// "Offres et tarifs" tab of /studio/services (v2.0.0, V2-03).
// Trials: one session at a special price, linked to services (a service has at
// most one active trial — the API enforces it). Packs: N sessions for every
// service, optional validity. A single session is priced by its service.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  InfoIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  TicketIcon,
  Trash2Icon,
} from "lucide-react";
import { FormSheet } from "@/components/shared/form-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import { studioApi, type StudioOffer, type StudioOfferKind } from "@/lib/api/studio";
import { formatMoneyWhole } from "@/lib/money";

interface ServiceLite {
  id: string;
  name: string;
  is_active: boolean;
}

interface OfferForm {
  kind: StudioOfferKind;
  name: string;
  description: string;
  price_mad: string;
  sessions_count: string;
  validity_days: string;
  is_active: boolean;
  service_ids: string[];
}

const emptyForm = (kind: StudioOfferKind): OfferForm => ({
  kind,
  name: "",
  description: "",
  price_mad: "",
  sessions_count: kind === "pack" ? "10" : "1",
  validity_days: kind === "pack" ? "90" : "",
  is_active: true,
  service_ids: [],
});

const toForm = (o: StudioOffer): OfferForm => ({
  kind: o.kind,
  name: o.name,
  description: o.description ?? "",
  price_mad: String(o.price_mad),
  sessions_count: String(o.sessions_count),
  validity_days: o.validity_days ? String(o.validity_days) : "",
  is_active: o.is_active,
  service_ids: o.service_ids,
});

export function OffersPanel({
  entityId,
  services,
  canManage,
  currency,
}: {
  entityId: string;
  services: ServiceLite[];
  canManage: boolean;
  currency: string;
}) {
  const t = useTranslations("studioMain.offers");
  const locale = useLocale();
  const money = (v: number) => formatMoneyWhole(v, currency, locale);

  const [offers, setOffers] = useState<StudioOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<StudioOffer | null>(null);
  const [form, setForm] = useState<OfferForm>(emptyForm("pack"));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<StudioOffer | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(() => {
    studioApi
      .getOffers(entityId, true)
      .then((res) => setOffers(res.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [entityId]);

  useEffect(load, [load]);

  const serviceName = useMemo(() => {
    const map = new Map(services.map((s) => [s.id, s.name]));
    return (id: string) => map.get(id) ?? "—";
  }, [services]);

  const trials = offers.filter((o) => o.kind === "trial");
  const packs = offers.filter((o) => o.kind === "pack");

  /** Map API refusals to readable copy; fall back to the server message. */
  const explain = (e: unknown): string => {
    if (e instanceof ApiRequestError) {
      const code = (e.details as { code?: string } | undefined)?.code;
      if (code === "SERVICE_ALREADY_IN_TRIAL") return t("errors.serviceInTrial");
      if (code === "OFFER_HAS_SALES") return t("errors.hasSales");
      if (code === "TRIAL_NEEDS_SERVICES") return t("errors.trialNeedsServices");
    }
    return (e as Error).message;
  };

  const openCreate = (kind: StudioOfferKind) => {
    setEditing(null);
    setForm(emptyForm(kind));
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (o: StudioOffer) => {
    setEditing(o);
    setForm(toForm(o));
    setFormError(null);
    setSheetOpen(true);
  };

  const isTrial = form.kind === "trial";
  const canSave =
    !!form.name.trim() &&
    form.price_mad !== "" &&
    Number(form.price_mad) >= 0 &&
    (isTrial ? form.service_ids.length > 0 : Number(form.sessions_count) >= 2);

  const save = async () => {
    setSaving(true);
    setFormError(null);
    const common = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      price_mad: Number(form.price_mad),
      validity_days: form.validity_days ? Number(form.validity_days) : null,
      is_active: form.is_active,
    };
    try {
      if (editing) {
        await studioApi.updateOffer(entityId, editing.id, {
          ...common,
          ...(isTrial
            ? { service_ids: form.service_ids }
            : { sessions_count: Number(form.sessions_count) }),
        });
      } else {
        await studioApi.createOffer(entityId, {
          kind: form.kind,
          ...common,
          ...(isTrial
            ? { service_ids: form.service_ids }
            : { sessions_count: Number(form.sessions_count) }),
        });
      }
      setSheetOpen(false);
      load();
    } catch (e) {
      setFormError(explain(e));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (o: StudioOffer) => {
    setOffers((prev) => prev.map((x) => (x.id === o.id ? { ...x, is_active: !o.is_active } : x)));
    try {
      await studioApi.updateOffer(entityId, o.id, { is_active: !o.is_active });
    } catch (e) {
      window.alert(explain(e));
      load();
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await studioApi.deleteOffer(entityId, deleting.id);
      setDeleting(null);
      load();
    } catch (e) {
      setDeleteError(explain(e));
    }
  };

  const validityLabel = (o: StudioOffer) =>
    o.validity_days ? t("card.validDays", { days: o.validity_days }) : t("card.noExpiry");

  const renderCard = (o: StudioOffer) => (
    <div
      key={o.id}
      className={`rounded-xl border p-4 flex flex-col gap-3 ${o.is_active ? "" : "opacity-60"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-sm truncate">{o.name}</p>
          {o.description && (
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{o.description}</p>
          )}
        </div>
        {canManage ? (
          <Switch
            checked={o.is_active}
            onCheckedChange={() => toggleActive(o)}
            aria-label={t("card.activeAria")}
          />
        ) : (
          !o.is_active && <Badge variant="outline">{t("card.inactive")}</Badge>
        )}
      </div>

      <div className="flex items-baseline gap-2">
        <span className="text-xl font-semibold tabular-nums">{money(o.price_mad)}</span>
        {o.kind === "pack" && (
          <span className="text-xs text-muted-foreground">
            {t("card.sessions", { n: o.sessions_count })} ·{" "}
            {t("card.perSession", { price: money(o.price_mad / o.sessions_count) })}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {o.kind === "pack" && <Badge variant="secondary">{validityLabel(o)}</Badge>}
        {o.kind === "pack" && <Badge variant="secondary">{t("card.allServices")}</Badge>}
        {o.kind === "trial" &&
          o.service_ids.map((id) => (
            <Badge key={id} variant="secondary">
              {serviceName(id)}
            </Badge>
          ))}
      </div>

      {canManage && (
        <div className="flex gap-1 -ml-2">
          <Button variant="ghost" size="sm" onClick={() => openEdit(o)}>
            <PencilIcon className="size-3.5 mr-1.5" />
            {t("card.edit")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              setDeleting(o);
              setDeleteError(null);
            }}
          >
            <Trash2Icon className="size-3.5 mr-1.5" />
            {t("card.delete")}
          </Button>
        </div>
      )}
    </div>
  );

  const renderSection = ({
    kind,
    title,
    hint,
    icon: Icon,
    items,
  }: {
    kind: StudioOfferKind;
    title: string;
    hint: string;
    icon: React.ElementType;
    items: StudioOffer[];
  }) => (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <Icon className="size-4 text-primary" />
            {title}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
        </div>
        {canManage && (
          <Button size="sm" variant="outline" onClick={() => openCreate(kind)}>
            <PlusIcon className="size-3.5 mr-1.5" />
            {kind === "trial" ? t("newTrial") : t("newPack")}
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
          {kind === "trial" ? t("emptyTrials") : t("emptyPacks")}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((o) => (
            renderCard(o)
          ))}
        </div>
      )}
    </section>
  );

  if (loading) {
    return <div className="py-12 text-center text-sm text-muted-foreground">…</div>;
  }

  return (
    <div className="space-y-8">
      {renderSection({ kind: "trial", title: t("trialsTitle"), hint: t("trialsHint"), icon: SparklesIcon, items: trials })}
      {renderSection({ kind: "pack", title: t("packsTitle"), hint: t("packsHint"), icon: TicketIcon, items: packs })}
      <div className="rounded-xl border bg-muted/40 p-4 flex items-start gap-3">
        <InfoIcon className="size-4 mt-0.5 shrink-0 text-muted-foreground" />
        <div>
          <p className="font-semibold text-sm">{t("singleTitle")}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{t("singleHint")}</p>
        </div>
      </div>

      {/* Create / edit */}
      <FormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={
          editing
            ? t("form.editTitle")
            : isTrial
              ? t("form.newTrialTitle")
              : t("form.newPackTitle")
        }
        subtitle={isTrial ? t("trialsHint") : t("packsHint")}
        icon={isTrial ? SparklesIcon : TicketIcon}
        iconAccent="violet"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSheetOpen(false)}>
              {t("form.cancel")}
            </Button>
            <Button onClick={save} disabled={saving || !canSave}>
              {saving ? t("form.saving") : t("form.save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label={t("form.name")}>
            <Input
              value={form.name}
              maxLength={120}
              placeholder={isTrial ? t("form.trialNamePlaceholder") : t("form.packNamePlaceholder")}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t("form.price", { currency })}>
              <Input
                type="number"
                min={0}
                inputMode="decimal"
                value={form.price_mad}
                onChange={(e) => setForm({ ...form, price_mad: e.target.value })}
              />
            </Field>
            {!isTrial && (
              <Field label={t("form.sessionsCount")}>
                <Input
                  type="number"
                  min={2}
                  value={form.sessions_count}
                  onChange={(e) => setForm({ ...form, sessions_count: e.target.value })}
                />
              </Field>
            )}
          </div>

          {!isTrial && Number(form.sessions_count) >= 2 && Number(form.price_mad) > 0 && (
            <p className="text-xs text-muted-foreground -mt-2">
              {t("card.perSession", {
                price: money(Number(form.price_mad) / Number(form.sessions_count)),
              })}
            </p>
          )}

          {!isTrial && (
            <Field label={t("form.validity")} hint={t("form.validityHint")}>
              <Input
                type="number"
                min={1}
                value={form.validity_days}
                placeholder={t("card.noExpiry")}
                onChange={(e) => setForm({ ...form, validity_days: e.target.value })}
              />
            </Field>
          )}

          {isTrial && (
            <Field label={t("form.services")} hint={t("form.servicesHint")}>
              <div className="rounded-lg border divide-y max-h-64 overflow-y-auto">
                {services.length === 0 && (
                  <p className="p-3 text-xs text-muted-foreground">{t("form.noServices")}</p>
                )}
                {services.map((s) => {
                  const checked = form.service_ids.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-accent"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={checked}
                        onChange={() =>
                          setForm({
                            ...form,
                            service_ids: checked
                              ? form.service_ids.filter((id) => id !== s.id)
                              : [...form.service_ids, s.id],
                          })
                        }
                      />
                      <span className={s.is_active ? "" : "text-muted-foreground"}>{s.name}</span>
                    </label>
                  );
                })}
              </div>
            </Field>
          )}

          <Field label={t("form.description")}>
            <Textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>

          <label className="flex items-center justify-between rounded-lg border px-3 py-2.5">
            <span className="text-sm">{t("form.active")}</span>
            <Switch
              checked={form.is_active}
              onCheckedChange={(v) => setForm({ ...form, is_active: v })}
            />
          </label>

          {formError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {formError}
            </div>
          )}
        </div>
      </FormSheet>

      {/* Delete */}
      <FormSheet
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("delete.title")}
        icon={Trash2Icon}
        iconAccent="destructive"
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              {t("form.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              {t("delete.confirm")}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm">{t("delete.prompt", { name: deleting?.name ?? "" })}</p>
          <p className="text-xs text-muted-foreground">{t("delete.hint")}</p>
          {deleteError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {deleteError}
            </div>
          )}
        </div>
      </FormSheet>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
