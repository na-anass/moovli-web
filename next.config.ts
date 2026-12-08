import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// Studio clock on the server (pages that say "already started", booking routes).
// Session times are naive Moroccan wall clock, read in the process time zone.
// Morocco has been on permanent UTC+0 since 2026-09-20 (tzdata 2026c), but the
// time zone data bundled with Node 22 still applies +01 to "Africa/Casablanca":
// use UTC, which is Moroccan time. Same rule as moovli-api/src/config/timezone.ts.
process.env.TZ = "UTC";

const nextConfig: NextConfig = {
  images: {
    dangerouslyAllowSVG: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "xaujutbtmpdnuqxgpokf.supabase.co",
        pathname: "/**",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
    ],
    // Supabase resolves to private IPs in some DNS configs — skip optimization
    unoptimized: true,
  },
};

export default withNextIntl(nextConfig);
