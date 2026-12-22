import { createClient } from "@/lib/supabase/server";
import { CalendarOffIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StudioHeader } from "./studio-header";
import { BookingView, type SessionRow } from "./booking-view";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

/**
 * Is this studio's direct booking page live? The subscription/plan gate lives in
 * moovli-api (service role) because the anon RLS client here can't read
 * entity_subscriptions. Fails CLOSED (unavailable) on any error so a lapsed or
 * unreachable plan never leaks bookable sessions.
 */
async function isDirectBookable(slug: string): Promise<boolean> {
  try {
    const res = await fetch(
      `${API_URL}/api/channels/public/direct-bookable/${encodeURIComponent(slug)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return false;
    const json = (await res.json()) as { data?: { bookable?: boolean } };
    return json.data?.bookable === true;
  } catch {
    return false;
  }
}

interface PageProps {
  params: Promise<{ studioSlug: string }>;
}

export default async function StudioPublicPage({ params }: PageProps) {
  const { studioSlug } = await params;
  const supabase = await createClient();
  const t = await getTranslations("booking");

  // Resolve the studio's default direct_hosted channel by slug. We deliberately
  // do NOT filter on is_active here so an inactive/unentitled studio still
  // resolves — we render the studio header with a "no sessions available" state
  // rather than a bare 404 (only a truly unknown slug 404s).
  const { data: channel } = await supabase
    .from("channels")
    .select("id, entity_id, label, settings, is_active")
    .eq("type", "direct_hosted")
    .eq("slug", studioSlug)
    .maybeSingle();

  if (!channel?.entity_id) notFound();

  const { data: entity } = await supabase
    .from("entities")
    .select(
      "id, name, short_description, address_line1, city, logo_url, cover_image_url, platform_rating, google_rating, total_reviews, settings, currency_code",
    )
    .eq("id", channel.entity_id)
    .maybeSingle();

  if (!entity) notFound();

  // Bookable = channel active AND plan grants direct_hosted AND per-entity
  // opt-out not set. The plan check is authoritative in moovli-api; the pref +
  // is_active are re-checked there too, so this single call is the gate.
  const bookable = channel.is_active && (await isDirectBookable(studioSlug));

  // Only fetch sessions when the page is bookable — otherwise it stays empty and
  // we show the unavailable state.
  // The studio's booking rules (Paramètres → Règles de réservation): sessions
  // closing within the cutoff and beyond the horizon are not offered.
  const policies =
    (entity.settings as { policies?: { booking_cutoff_minutes?: number; booking_horizon_days?: number } } | null)
      ?.policies ?? {};
  const cutoffMinutes = Math.max(0, Number(policies.booking_cutoff_minutes) || 0);
  const horizonDays = Math.max(1, Number(policies.booking_horizon_days) || 30);

  let sessions: SessionRow[] = [];
  if (bookable) {
    const opensFrom = new Date(Date.now() + cutoffMinutes * 60_000);
    const horizon = new Date(Date.now() + horizonDays * 86_400_000);
    const { data: sessionRows } = await supabase
      .from("session_channels")
      .select(
        `session:sessions!inner(
          id, start_time, end_time, capacity, booked_count, status, price_mad,
          service:services(id, name, slug, duration_minutes),
          provider:service_providers(id, name)
        )`,
      )
      .eq("channel_id", channel.id)
      .eq("session.lifecycle_status", "published")
      .gte("session.start_time", opensFrom.toISOString())
      .lte("session.start_time", horizon.toISOString())
      .order("session(start_time)", { ascending: true })
      .limit(500);

    sessions = ((sessionRows as unknown as Array<{ session: SessionRow }>) ?? [])
      .map((r) => r.session)
      .filter((s) => s && s.status === "available");
  }

  const rating = entity.platform_rating ?? entity.google_rating ?? null;

  return (
    <div className="space-y-5">
      <StudioHeader
        studioSlug={studioSlug}
        name={entity.name ?? ""}
        description={entity.short_description}
        coverUrl={entity.cover_image_url}
        logoUrl={entity.logo_url}
        rating={rating != null ? Number(rating) : null}
        reviews={entity.total_reviews}
        address={[entity.address_line1, entity.city].filter(Boolean).join(", ") || null}
        manageLabel={t("manage.link")}
      />

      {bookable ? (
        <BookingView
          sessions={sessions}
          studioSlug={studioSlug}
          entityId={channel.entity_id}
          channelId={channel.id}
          studioName={entity.name ?? ""}
          studioAddress={[entity.address_line1, entity.city].filter(Boolean).join(", ") || null}
          currency={(entity as { currency_code?: string }).currency_code ?? "MAD"}
          cutoffMinutes={cutoffMinutes}
        />
      ) : (
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <CalendarOffIcon className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 text-base font-semibold">{t("unavailable.title")}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {t("unavailable.body")}
          </p>
        </div>
      )}
    </div>
  );
}
