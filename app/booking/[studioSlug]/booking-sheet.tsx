"use client";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/lib/use-is-mobile";
import { formatDateFull, formatTimeRange } from "@/lib/datetime";
import { useTranslations } from "next-intl";
import { GuestBookingForm } from "./session/[sessionId]/guest-booking-form";
import { SessionSummary } from "./session-summary";

export interface BookingSheetSession {
  id: string;
  start_time: string;
  end_time: string;
  capacity: number;
  booked_count: number;
  price_mad: number;
  service: { id: string; name: string; duration_minutes: number } | null;
  provider: { id: string; name: string } | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: BookingSheetSession | null;
  studioSlug: string;
  entityId: string;
  channelId: string;
  studioName: string;
  studioAddress: string | null;
  currency: string;
}

export function BookingSheet({
  open,
  onOpenChange,
  session,
  studioSlug,
  entityId,
  channelId,
  studioName,
  studioAddress,
  currency,
}: Props) {
  const isMobile = useIsMobile();
  const t = useTranslations("booking");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={
          isMobile
            ? "h-[92vh] gap-0 overflow-y-auto rounded-t-2xl p-0"
            : "w-full gap-0 overflow-y-auto p-0 sm:max-w-md"
        }
      >
        {!session ? (
          <div className="p-6 text-sm text-muted-foreground">{t("sheet.noSessionSelected")}</div>
        ) : (
          <>
            <SheetHeader className="px-5 pb-0 pt-5 text-left">
              <SheetTitle className="pr-8 text-base">{studioName}</SheetTitle>
              <SheetDescription className="sr-only">
                {session.service?.name} · {formatDateFull(session.start_time)} ·{" "}
                {formatTimeRange(session.start_time, session.end_time)}
              </SheetDescription>
            </SheetHeader>
            <GuestBookingForm
              sessionId={session.id}
              entityId={entityId}
              serviceId={session.service?.id ?? ""}
              channelId={channelId}
              studioSlug={studioSlug}
              priceMad={Number(session.price_mad)}
              currency={currency}
              summary={
                <SessionSummary
                  title={session.service?.name ?? t("session.fallbackName")}
                  startTime={session.start_time}
                  endTime={session.end_time}
                  provider={session.provider?.name ?? null}
                  durationMinutes={session.service?.duration_minutes ?? null}
                  price={Number(session.price_mad)}
                  currency={currency}
                />
              }
              calendar={{
                title: `${session.service?.name ?? t("session.fallbackName")} · ${studioName}`,
                startTime: session.start_time,
                endTime: session.end_time,
                location: studioAddress,
              }}
              studioName={studioName}
              studioAddress={studioAddress}
              onDone={() => onOpenChange(false)}
              className="px-5 pb-5 pt-4"
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
