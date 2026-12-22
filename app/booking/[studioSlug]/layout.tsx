import { createClient } from "@/lib/supabase/server";
import { brandVars } from "@/lib/brand-color";
import { BrandTheme } from "./brand-theme";

// Every page of a studio's booking flow (planning, sheet, session, manage)
// uses the studio's brand colour; Moovli violet when none is set.
export default async function StudioBookingLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ studioSlug: string }>;
}) {
  const { studioSlug } = await params;
  const supabase = await createClient();
  const { data: channel } = await supabase
    .from("channels")
    .select("entity_id")
    .eq("type", "direct_hosted")
    .eq("slug", studioSlug)
    .maybeSingle();

  let color: string | null = null;
  if (channel?.entity_id) {
    const { data: entity } = await supabase
      .from("entities")
      .select("settings")
      .eq("id", channel.entity_id)
      .maybeSingle();
    color = (entity?.settings as { brand?: { primary_color?: string } } | null)?.brand?.primary_color ?? null;
  }

  return <BrandTheme vars={brandVars(color)}>{children}</BrandTheme>;
}
