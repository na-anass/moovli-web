"use client";

// Counter sale form (V2-11): pick a pack offer, the payment method and an
// optional discount. Used by "Nouveau client" and "Ajouter une vente".
// Labels reuse the desk "Encaisser" strings (studioMain.desk.*).

import { useLocale, useTranslations } from "next-intl";
import { BanknoteIcon, CreditCardIcon, LandmarkIcon } from "lucide-react";
import type { CounterSaleInput, DeskPaymentMethod, StudioOffer } from "@/lib/api/studio";
import { formatMoneyWhole } from "@/lib/money";
import { cn } from "@/lib/utils";

const METHODS: { id: DeskPaymentMethod; icon: React.ElementType }[] = [
  { id: "cash", icon: BanknoteIcon },
  { id: "card_tpe", icon: CreditCardIcon },
  { id: "transfer", icon: LandmarkIcon },
];

export interface CounterSaleState {
  offerId: string | null;
  method: DeskPaymentMethod;
  discount: { on: boolean; type: "percent" | "amount"; value: string; reason: string };
}

export const emptyCounterSale = (): CounterSaleState => ({
  offerId: null,
  method: "cash",
  discount: { on: false, type: "percent", value: "", reason: "" },
});

/** Totals + the API payload (null while the form is incomplete or invalid). */
export function counterSaleSummary(state: CounterSaleState, offers: StudioOffer[]) {
  const offer = offers.find((o) => o.id === state.offerId) ?? null;
  const value = state.discount.on ? Math.max(0, Number(state.discount.value) || 0) : 0;
  const price = offer?.price_mad ?? 0;
  const discountMad =
    state.discount.type === "percent" ? Math.round(price * Math.min(value, 100)) / 100 : Math.min(value, price);
  const toPay = Math.max(0, price - discountMad);
  const invalid = state.discount.on && value > 0 && !state.discount.reason.trim();
  const input: CounterSaleInput | null =
    offer && !invalid
      ? {
          offer_id: offer.id,
          method: state.method,
          discount:
            discountMad > 0 ? { type: state.discount.type, value, reason: state.discount.reason.trim() } : null,
        }
      : null;
  return { offer, discountMad, toPay, invalid, input };
}

export function CounterSaleFields({
  offers,
  value,
  onChange,
  currency,
}: {
  /** Active pack offers only. */
  offers: StudioOffer[];
  value: CounterSaleState;
  onChange: (v: CounterSaleState) => void;
  currency: string;
}) {
  const t = useTranslations("studioMain.desk");
  const locale = useLocale();
  const money = (v: number) => formatMoneyWhole(v, currency, locale);
  const { offer, discountMad, toPay } = counterSaleSummary(value, offers);
  const d = value.discount;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("collect.what")}</p>
        {offers.length === 0 && <p className="text-sm text-muted-foreground">{t("sale.noPacks")}</p>}
        {offers.map((o) => (
          <button
            type="button"
            key={o.id}
            onClick={() => onChange({ ...value, offerId: o.id })}
            className={cn(
              "w-full rounded-lg border px-3 py-2.5 text-left flex items-center justify-between gap-3",
              value.offerId === o.id ? "border-primary bg-primary/5" : "hover:bg-accent",
            )}
          >
            <span>
              <span className="text-sm font-medium block">{o.name}</span>
              <span className="text-xs text-muted-foreground">
                {o.validity_days
                  ? t("sale.packHint", { n: o.sessions_count, days: o.validity_days })
                  : t("sale.packHintNoExpiry", { n: o.sessions_count })}
              </span>
            </span>
            <span className="text-sm font-semibold tabular-nums">{money(o.price_mad)}</span>
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("collect.how")}</p>
        <div className="grid grid-cols-3 gap-2">
          {METHODS.map(({ id, icon: Icon }) => (
            <button
              type="button"
              key={id}
              onClick={() => onChange({ ...value, method: id })}
              className={cn(
                "rounded-lg border px-2 py-3 text-xs font-medium flex flex-col items-center gap-1.5",
                value.method === id ? "border-primary bg-primary/5" : "hover:bg-accent",
              )}
            >
              <Icon className="size-4" />
              {t(`methods.${id}`)}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border p-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={d.on}
            onChange={(e) => onChange({ ...value, discount: { ...d, on: e.target.checked } })}
          />
          {t("collect.discount")}
        </label>
        {d.on && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={d.value}
                onChange={(e) => onChange({ ...value, discount: { ...d, value: e.target.value } })}
                className="w-28 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
              />
              <select
                value={d.type}
                onChange={(e) =>
                  onChange({ ...value, discount: { ...d, type: e.target.value as "percent" | "amount" } })
                }
                className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
              >
                <option value="percent">%</option>
                <option value="amount">{currency}</option>
              </select>
            </div>
            <input
              value={d.reason}
              placeholder={t("collect.discountReason")}
              onChange={(e) => onChange({ ...value, discount: { ...d, reason: e.target.value } })}
              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
            />
            {offer && discountMad > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("collect.discountSummary", {
                  catalog: money(offer.price_mad),
                  discount: money(discountMad),
                  total: money(toPay),
                })}
              </p>
            )}
          </div>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("sale.futureHint")}</p>
      <p className="text-xs text-muted-foreground">{t("collect.receiptHint")}</p>
    </div>
  );
}
