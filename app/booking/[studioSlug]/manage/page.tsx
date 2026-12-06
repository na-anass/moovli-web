// "Gérer mes réservations" (V2-15): the customer confirms their email (code,
// or the signed link from the confirmation email) and sees / cancels their
// bookings at this studio.
import { createClient } from "@/lib/supabase/server";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ManageBookings } from "./manage-bookings";

interface PageProps {
  params: Promise<{ studioSlug: string }>;
  searchParams: Promise<{ ref?: string }>;
}

export default async function ManageBookingsPage({ params, searchParams }: PageProps) {
  const { studioSlug } = await params;
  const { ref } = await searchParams;
  const supabase = await createClient();
  const t = await getTranslations("booking");

  const { data: channel } = await supabase
    .from("channels")
    .select("entity_id")
    .eq("type", "direct_hosted")
    .eq("slug", studioSlug)
    .maybeSingle();
  if (!channel?.entity_id) notFound();

  const { data: entity } = await supabase
    .from("entities")
    .select("name, phone, currency_code")
    .eq("id", channel.entity_id)
    .maybeSingle();
  if (!entity) notFound();

  return (
    <div className="space-y-6">
      <Link
        href={`/booking/${studioSlug}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-3" /> {t("session.backToAll")}
      </Link>
      <div>
        <h1 className="text-2xl font-bold">{t("manage.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{entity.name}</p>
      </div>
      <ManageBookings
        entityId={channel.entity_id}
        studioSlug={studioSlug}
        studioPhone={(entity as { phone?: string | null }).phone ?? null}
        currency={(entity as { currency_code?: string | null }).currency_code ?? "MAD"}
        highlight={ref ?? null}
      />
    </div>
  );
}
