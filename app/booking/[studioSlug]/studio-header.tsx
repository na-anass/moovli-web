"use client";

// Public booking page header: cover (only when it loads), logo or initials,
// name, one quiet line with rating + address, and "Manage my bookings".

import { MapPinIcon, StarIcon, TicketIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

interface Props {
  studioSlug: string;
  name: string;
  description?: string | null;
  coverUrl?: string | null;
  logoUrl?: string | null;
  rating?: number | null;
  reviews?: number | null;
  address?: string | null;
  manageLabel: string;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

export function StudioHeader({
  studioSlug,
  name,
  description,
  coverUrl,
  logoUrl,
  rating,
  reviews,
  address,
  manageLabel,
}: Props) {
  const [coverOk, setCoverOk] = useState(Boolean(coverUrl));
  const [logoOk, setLogoOk] = useState(Boolean(logoUrl));

  return (
    <header className="space-y-4">
      {coverOk && coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverUrl}
          alt=""
          onError={() => setCoverOk(false)}
          className="h-32 w-full rounded-2xl object-cover sm:h-44"
        />
      )}

      <div className="flex items-start gap-3.5">
        {logoOk && logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt=""
            onError={() => setLogoOk(false)}
            className="size-14 shrink-0 rounded-xl border object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-base font-bold text-primary"
          >
            {initials(name)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-xl font-bold leading-tight sm:text-2xl">{name}</h1>
            {/* Desktop: top-right. Phones get it on its own line below so the name keeps the width. */}
            <ManageLink studioSlug={studioSlug} label={manageLabel} className="mt-1 hidden sm:inline-flex" />
          </div>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          {(rating != null || address) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {rating != null && (
                <span className="inline-flex items-center gap-1">
                  <StarIcon className="size-3 fill-amber-400 text-amber-400" />
                  <span className="font-medium text-foreground">{rating.toFixed(1)}</span>
                  {reviews != null && <span>({reviews})</span>}
                </span>
              )}
              {address && (
                <span className="inline-flex items-center gap-1">
                  <MapPinIcon className="size-3" /> {address}
                </span>
              )}
            </p>
          )}
          <ManageLink studioSlug={studioSlug} label={manageLabel} className="mt-2.5 inline-flex sm:hidden" />
        </div>
      </div>
    </header>
  );
}

function ManageLink({ studioSlug, label, className }: { studioSlug: string; label: string; className: string }) {
  return (
    <Link
      href={`/booking/${studioSlug}/manage`}
      className={`${className} shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground`}
    >
      <TicketIcon className="size-3.5" />
      {label}
    </Link>
  );
}
