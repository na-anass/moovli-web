"use client";

// Studio customers (V2-11): list with packs and balance due, quick filters,
// "Nouveau client" (optionally with a pack sold right away) and
// "Ajouter une vente" (a pack sold at the counter, no booking).

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { EyeIcon, PlusIcon, ShoppingBagIcon, UserPlusIcon, WalletIcon } from "lucide-react";
import { BaseLayout } from "@/components/layout/base-layout";
import { DataTable, type Column } from "@/components/shared/data-table";
import { FormSheet } from "@/components/shared/form-sheet";
import {
  CounterSaleFields,
  counterSaleSummary,
  emptyCounterSale,
  type CounterSaleState,
} from "@/components/studio/counter-sale-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api/client";
import {
  studioApi,
  type CustomerListFilter,
  type EntityCustomer,
  type StudioOffer,
} from "@/lib/api/studio";
import { formatDate } from "@/lib/datetime";
import { formatMoneyWhole } from "@/lib/money";
import { useActiveEntity } from "@/lib/studio/active-entity";

const FILTERS: ("all" | CustomerListFilter)[] = ["all", "active_pack", "expiring", "balance_due"];
const WEEK_MS = 7 * 86_400_000;

const emptyNewCustomer = () => ({
  name: "",
  email: "",
  phone: "",
  notes: "",
  trialUsed: false,
  withSale: false,
  lang: "fr" as "fr" | "en",
  sendWelcome: true,
});

// useSearchParams needs a Suspense boundary in the App Router.
export default function StudioCustomersPage() {
  return (
    <Suspense fallback={null}>
      <StudioCustomers />
    </Suspense>
  );
}

function StudioCustomers() {
  const t = useTranslations("studioMain.customers");
  // ?filter=balance_due etc. (links from the dashboard cards, V2-19)
  const initialFilter = useSearchParams().get("filter");
  const locale = useLocale();
  const router = useRouter();
  const { entityId, currencyCode: currency } = useActiveEntity();
  const money = (v: number) => formatMoneyWhole(v, currency, locale);

  const [customers, setCustomers] = useState<EntityCustomer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | CustomerListFilter>(
    FILTERS.includes(initialFilter as CustomerListFilter) ? (initialFilter as CustomerListFilter) : "all",
  );
  const [loading, setLoading] = useState(true);
  const pageSize = 25;

  const [packOffers, setPackOffers] = useState<StudioOffer[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState(emptyNewCustomer);
  const [saleFor, setSaleFor] = useState<EntityCustomer | null>(null);
  const [sale, setSale] = useState<CounterSaleState>(emptyCounterSale);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<{ text: string; customerId?: string } | null>(null);

  const fetchCustomers = useCallback(async () => {
    if (!entityId) return;
    setLoading(true);
    try {
      const res = await studioApi.listCustomers(entityId, {
        search: search || undefined,
        filter: filter === "all" ? undefined : filter,
        sortBy: "last_booking_at",
        sortOrder: "desc",
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });
      setCustomers(res.data);
      setTotal(res.total);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [entityId, page, search, filter]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  useEffect(() => {
    if (!entityId) return;
    studioApi
      .getOffers(entityId)
      .then((res) => setPackOffers(res.data.filter((o) => o.kind === "pack" && o.is_active)))
      .catch(console.error);
  }, [entityId]);

  const saleSummary = counterSaleSummary(sale, packOffers);

  const explain = (e: unknown): { text: string; customerId?: string } => {
    const details = e instanceof ApiRequestError ? (e.details as { code?: string; customer_id?: string } | undefined) : undefined;
    const code = details?.code;
    if (code && t.has(`errors.${code}`)) return { text: t(`errors.${code}`), customerId: details?.customer_id };
    return { text: (e as Error).message };
  };

  const openNew = () => {
    setForm(emptyNewCustomer());
    setSale(emptyCounterSale());
    setFormError(null);
    setNewOpen(true);
  };

  const openSale = (c: EntityCustomer) => {
    setSale(emptyCounterSale());
    setFormError(null);
    setSaleFor(c);
  };

  const canCreate =
    !!form.name.trim() &&
    /\S+@\S+\.\S+/.test(form.email) &&
    form.phone.trim().length >= 6 &&
    (!form.withSale || !!saleSummary.input);

  const createCustomer = async () => {
    if (!entityId || !canCreate) return;
    setSaving(true);
    setFormError(null);
    try {
      await studioApi.createCustomer(entityId, {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        notes: form.notes.trim() || null,
        trial_used: form.trialUsed,
        preferred_language: form.lang,
        send_welcome: form.sendWelcome,
        sale: form.withSale ? saleSummary.input : null,
      });
      setNewOpen(false);
      await fetchCustomers();
    } catch (e) {
      setFormError(explain(e));
    } finally {
      setSaving(false);
    }
  };

  const sell = async () => {
    if (!entityId || !saleFor || !saleSummary.input) return;
    setSaving(true);
    setFormError(null);
    try {
      await studioApi.sellToCustomer(entityId, saleFor.id, saleSummary.input);
      setSaleFor(null);
      await fetchCustomers();
    } catch (e) {
      setFormError(explain(e));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<EntityCustomer>[] = [
    {
      header: t("columns.name"),
      cell: (c) => (
        <div>
          <Link href={`/studio/customers/${c.id}`} className="font-medium hover:underline">
            {c.name}
          </Link>
          {c.trial_used && <div className="text-[11px] text-muted-foreground">{t("trialUsed")}</div>}
        </div>
      ),
    },
    {
      header: t("columns.contact"),
      cell: (c) => (
        <div className="text-sm">
          <div>{c.email}</div>
          {c.phone && <div className="text-muted-foreground text-xs">{c.phone}</div>}
        </div>
      ),
    },
    {
      header: t("columns.sessionsLeft"),
      cell: (c) =>
        c.sessions_remaining > 0 ? (
          <div className="text-sm">
            <div className="font-medium tabular-nums">{c.sessions_remaining}</div>
            {c.active_packs > 1 && (
              <div className="text-muted-foreground text-xs">{t("packsCount", { count: c.active_packs })}</div>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      header: t("columns.packExpiry"),
      cell: (c) => {
        if (c.sessions_remaining <= 0) return <span className="text-muted-foreground">—</span>;
        if (!c.pack_expires_at) return <span className="text-sm text-muted-foreground">{t("noExpiry")}</span>;
        const soon = new Date(c.pack_expires_at).getTime() - Date.now() <= WEEK_MS;
        return (
          <span className={`text-sm ${soon ? "font-medium text-amber-700" : ""}`}>
            {formatDate(c.pack_expires_at, locale)}
          </span>
        );
      },
    },
    {
      header: t("columns.balanceDue"),
      cell: (c) =>
        c.balance_due_mad > 0 ? (
          <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
            {money(c.balance_due_mad)}
          </Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      header: t("columns.attendance"),
      cell: (c) => (
        <div className="text-sm">
          <div className="font-medium tabular-nums">{c.completed_bookings}</div>
          <div className="text-muted-foreground text-xs">{t("bookingsCount", { count: c.total_bookings })}</div>
        </div>
      ),
    },
    {
      header: t("columns.lifetimeValue"),
      cell: (c) => <span className="font-medium">{money(c.lifetime_value_mad)}</span>,
    },
    {
      header: t("columns.lastBooking"),
      cell: (c) => <span className="text-sm">{c.last_booking_at ? formatDate(c.last_booking_at, locale) : "—"}</span>,
    },
  ];

  if (!entityId) {
    return <div className="p-8 text-muted-foreground">{t("noAccess")}</div>;
  }

  const errorBox = formError && (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      {formError.text}
      {formError.customerId && (
        <>
          {" "}
          <Link href={`/studio/customers/${formError.customerId}`} className="font-medium underline">
            {t("openExisting")}
          </Link>
        </>
      )}
    </div>
  );

  return (
    <BaseLayout
      maxWidth="xl"
      title={t("title")}
      subtitle={t("subtitle", { total })}
      action={
        <Button size="sm" onClick={openNew}>
          <PlusIcon className="size-3.5 mr-1.5" />
          {t("new.action")}
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => {
              setFilter(f);
              setPage(1);
            }}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filter === f
                ? "bg-foreground text-background border-foreground"
                : "border-input hover:bg-accent text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`filters.${f}`)}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        data={customers}
        total={total}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        searchPlaceholder={t("searchPlaceholder")}
        onSearch={(q) => {
          setSearch(q);
          setPage(1);
        }}
        rowActions={(c) => [
          { label: t("viewCustomer"), icon: EyeIcon, onClick: () => router.push(`/studio/customers/${c.id}`) },
          { label: t("sale.action"), icon: ShoppingBagIcon, onClick: () => openSale(c) },
        ]}
        isLoading={loading}
      />

      {/* Nouveau client */}
      <FormSheet
        open={newOpen}
        onOpenChange={setNewOpen}
        title={t("new.title")}
        subtitle={t("new.subtitle")}
        icon={UserPlusIcon}
        iconAccent="violet"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)}>
              {t("cancel")}
            </Button>
            <Button onClick={createCustomer} disabled={saving || !canCreate}>
              {saving
                ? t("saving")
                : form.withSale && saleSummary.offer
                  ? t("new.saveWithSale", { amount: money(saleSummary.toPay) })
                  : t("new.save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {(["name", "email", "phone"] as const).map((k) => (
            <div key={k} className="space-y-1.5">
              <label className="text-sm font-medium">{t(`new.${k}`)}</label>
              <Input
                type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
              />
            </div>
          ))}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("new.language")}</label>
            <div className="flex gap-2">
              {(["fr", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setForm({ ...form, lang: l })}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                    form.lang === l
                      ? "bg-foreground text-background border-foreground"
                      : "border-input hover:bg-accent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t(`new.language_${l}`)}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("new.languageHint")}</p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={form.sendWelcome}
              onChange={(e) => setForm({ ...form, sendWelcome: e.target.checked })}
            />
            <span>
              <span className="font-medium">{t("new.sendWelcome")}</span>
              <span className="block text-xs text-muted-foreground">{t("new.sendWelcomeHint")}</span>
            </span>
          </label>
          <div className="space-y-1.5">
            <label className="text-sm font-medium">{t("new.notes")}</label>
            <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={form.trialUsed}
              onChange={(e) => setForm({ ...form, trialUsed: e.target.checked })}
            />
            <span>
              <span className="font-medium">{t("new.trialUsed")}</span>
              <span className="block text-xs text-muted-foreground">{t("new.trialUsedHint")}</span>
            </span>
          </label>
          <div className="rounded-lg border p-3 space-y-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={form.withSale}
                onChange={(e) => setForm({ ...form, withSale: e.target.checked })}
              />
              {t("new.withSale")}
            </label>
            {form.withSale && (
              <CounterSaleFields offers={packOffers} value={sale} onChange={setSale} currency={currency} />
            )}
          </div>
          {errorBox}
        </div>
      </FormSheet>

      {/* Ajouter une vente */}
      <FormSheet
        open={!!saleFor}
        onOpenChange={(o) => !o && setSaleFor(null)}
        title={t("sale.title")}
        subtitle={saleFor?.name}
        icon={WalletIcon}
        iconAccent="emerald"
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaleFor(null)}>
              {t("cancel")}
            </Button>
            <Button onClick={sell} disabled={saving || !saleSummary.input}>
              {saleSummary.offer ? t("sale.confirm", { amount: money(saleSummary.toPay) }) : t("sale.confirmEmpty")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <CounterSaleFields offers={packOffers} value={sale} onChange={setSale} currency={currency} />
          {errorBox}
        </div>
      </FormSheet>
    </BaseLayout>
  );
}
