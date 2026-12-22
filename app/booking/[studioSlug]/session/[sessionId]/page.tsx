import { createClient } from "@/lib/supabase/server";
import { formatMoneyWhole } from "@/lib/money";
import { formatDateFull, formatTimeRange, isPast as isPastInstant, studioNow } from "@/lib/datetime";
import { ArrowLeftIcon, CalendarIcon, ClockIcon, MapPinIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { GuestBookingForm } from "./guest-booking-form";

interface PageProps {
  params: Promise<{ studioSlug: string; sessionId: string }>;
}

export default async function SessionDetailPage({ params }: PageProps) {
  const { studioSlug, sessionId } = await params;
  const supabase = await createClient();
  const t = await getTranslations("booking");
  const locale = await getLocale();

  // Resolve channel
  const { data: channel } = await supabase
    .from("channels")
    .select("id, entity_id")
    .eq("type", "direct_hosted")
    .eq("slug", studioSlug)
    .eq("is_active", true)
    .maybeSingle();

  if (!channel) notFound();

  // Verify session is published on this channel
  const { data: pub } = await supabase
    .from("session_channels")
    .select("session_id")
    .eq("channel_id", channel.id)
    .eq("session_id", sessionId)
    .maybeSingle();

  if (!pub) notFound();

  const { data: session } = await supabase
    .from("sessions")
    .select(
      `
      id, entity_id, service_id, provider_id, start_time, end_time,
      capacity, booked_count, status, price_mad,
      service:services(name, slug, duration_minutes, description),
      provider:service_providers(name, avatar_url, title)
      `,
    )
    .eq("id", sessionId)
    .maybeSingle();

  if (!session) notFound();

  const { data: entity } = await supabase
    .from("entities")
    .select("name, address_line1, city, settings, currency_code")
    .eq("id", session.entity_id)
    .maybeSingle();

  const currency =
    (entity as { currency_code?: string } | null)?.currency_code ?? "MAD";

  const brandColor =
    (entity?.settings as { brand?: { primary_color?: string } } | null)?.brand?.primary_color ?? null;

  const spotsLeft = session.capacity - session.booked_count;
  const isFull = spotsLeft <= 0;
  const isPast = isPastInstant(session.start_time);
  // Booking also closes `booking_cutoff_minutes` before the start (studio rule).
  const cutoffMinutes = Math.max(
    0,
    Number((entity?.settings as { policies?: { booking_cutoff_minutes?: number } } | null)?.policies?.booking_cutoff_minutes) ||
      0,
  );
  const isClosed = !isPast && new Date(session.start_time).getTime() - cutoffMinutes * 60_000 <= studioNow().getTime();

  // Service & provider can be returned as arrays from PostgREST joins
  const service = (Array.isArray(session.service) ? session.service[0] : session.service) as {
    name: string;
    slug: string;
    duration_minutes: number;
    description: string | null;
  } | null;
  const provider = (Array.isArray(session.provider) ? session.provider[0] : session.provider) as {
    name: string;
    avatar_url: string | null;
    title: string | null;
  } | null;

  return (
    <div className="space-y-6">
      <Link
        href={`/booking/${studioSlug}`}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-3" /> {t("session.backToAll")}
      </Link>

      <div className="rounded-lg border p-6 space-y-4">
        <div>
          <h1 className="text-2xl font-bold">{service?.name ?? t("session.fallbackName")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{entity?.name}</p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="flex items-center gap-2">
            <CalendarIcon className="size-4 text-muted-foreground" />
            <div>
              <dt className="text-xs text-muted-foreground">{t("session.dateLabel")}</dt>
              <dd className="font-medium">{formatDateFull(session.start_time, locale)}</dd>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ClockIcon className="size-4 text-muted-foreground" />
            <div>
              <dt className="text-xs text-muted-foreground">{t("session.timeLabel")}</dt>
              <dd className="font-medium">
                {formatTimeRange(session.start_time, session.end_time)}
                {service?.duration_minutes != null && (
                  <span className="text-muted-foreground"> ({t("session.durationMin", { minutes: service.duration_minutes })})</span>
                )}
              </dd>
            </div>
          </div>
          {provider?.name && (
            <div className="flex items-center gap-2 col-span-2">
              <div className="size-4" />
              <div>
                <dt className="text-xs text-muted-foreground">{t("session.instructorLabel")}</dt>
                <dd className="font-medium">{provider.name}</dd>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <UsersIcon className="size-4 text-muted-foreground" />
            <div>
              <dt className="text-xs text-muted-foreground">{t("session.spotsRemainingLabel")}</dt>
              <dd className="font-medium">
                {spotsLeft} / {session.capacity}
              </dd>
            </div>
          </div>
          {entity?.address_line1 && (
            <div className="flex items-center gap-2">
              <MapPinIcon className="size-4 text-muted-foreground" />
              <div>
                <dt className="text-xs text-muted-foreground">{t("session.locationLabel")}</dt>
                <dd className="font-medium">
                  {entity.address_line1}
                  {entity.city && `, ${entity.city}`}
                </dd>
              </div>
            </div>
          )}
        </dl>

        {service?.description && (
          <div className="rounded bg-muted/50 p-3 text-sm text-muted-foreground">
            {service.description}
          </div>
        )}

        <div className="border-t pt-4 flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">{t("session.price")}</span>
          <span
            className="text-2xl font-bold"
            style={brandColor ? { color: brandColor } : undefined}
          >
            {formatMoneyWhole(session.price_mad, currency)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">{t("session.payAtStudio")}</p>
      </div>

      {/* Booking form */}
      {!isPast && !isClosed && !isFull && (
        <GuestBookingForm
          sessionId={session.id}
          entityId={session.entity_id}
          serviceId={session.service_id}
          channelId={channel.id}
          studioSlug={studioSlug}
          priceMad={Number(session.price_mad)}
          currency={currency}
        />
      )}

      {isFull && !isPast && !isClosed && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-center">
          {t("session.fullyBooked")}
        </div>
      )}
      {isPast && (
        <div className="rounded-lg border bg-muted/30 p-4 text-sm text-center text-muted-foreground">
          {t("session.alreadyStarted")}
        </div>
      )}
      {isClosed && (
        <div className="rounded-lg border bg-muted/30 p-4 text-sm text-center text-muted-foreground">
          {t("session.bookingClosed")}
        </div>
      )}
    </div>
  );
}
