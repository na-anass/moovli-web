// Studio brand colour → CSS variables for the public booking flow.

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#abc" / "abc" / "#aabbcc" → "#aabbcc", or null when not a hex colour. */
export function normalizeHex(input: string | null | undefined): string | null {
  const m = input?.trim().match(HEX);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

/** White or near-black text on the colour (WCAG relative luminance). */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // White whenever it reaches 3:1 (WCAG for buttons / large text): saturated
  // brand colours keep white labels; only light colours (yellow, pastels) get
  // near-black text.
  return 1.05 / (lum + 0.05) >= 3 ? "#ffffff" : "#0a0a0a";
}

/** CSS variables that re-theme `primary` (buttons, tints, links, focus ring). */
export function brandVars(color: string | null | undefined): Record<string, string> | null {
  const hex = normalizeHex(color);
  if (!hex) return null;
  return { "--primary": hex, "--primary-foreground": readableOn(hex), "--ring": hex };
}
