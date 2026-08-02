import type { IssueType } from "./api";

/**
 * How each issue type is drawn — one definition, used by the map pins, the map
 * legend, and the report list.
 *
 * This is the single place the palette lives on purpose. When the CV service
 * (Phase 3) starts returning a predicted class, its output maps straight onto
 * these keys with nothing to keep in step by hand.
 *
 * Colour is never the only channel. Every type also carries an icon, because
 * roughly one man in twelve cannot separate the red and the green reliably,
 * and because a 7 px dot on a city-zoom map is too small to read a hue from
 * whoever is looking.
 */
export type IssueStyle = {
  /** Pin fill. Chosen to stay legible on both the light and dark basemap. */
  color: string;
  /** Sprite id registered with MapLibre; also the key into {@link ISSUE_ICON_PATHS}. */
  icon: string;
};

export const ISSUE_STYLES: Record<IssueType, IssueStyle> = {
  POTHOLE: { color: "#e0393e", icon: "pothole" },
  GARBAGE: { color: "#5b8c5a", icon: "garbage" },
  SEWAGE: { color: "#c9750f", icon: "sewage" },
  DRAINAGE: { color: "#2f7fd4", icon: "drainage" },
  // Not in the four the palette was specified around, but both are real values
  // of the enum and would otherwise render untyped. Held back from the four
  // primaries: violet and a plain slate, neither of which competes with them.
  STREETLIGHT: { color: "#8b5cf6", icon: "streetlight" },
  OTHER: { color: "#6b7280", icon: "other" },
};

/**
 * The four types the map legend leads with — the ones the classifier will
 * predict first. The remaining two are still drawn and still listed, just
 * after these.
 */
export const PRIMARY_ISSUE_TYPES: IssueType[] = [
  "POTHOLE",
  "GARBAGE",
  "SEWAGE",
  "DRAINAGE",
];

export const ALL_ISSUE_TYPES: IssueType[] = [
  ...PRIMARY_ISSUE_TYPES,
  "STREETLIGHT",
  "OTHER",
];

/**
 * Icon geometry, as the inner markup of a 24×24 stroked SVG.
 *
 * Kept as raw path data rather than React components because it has two
 * consumers with nothing in common: React renders it into the legend, and the
 * map rasterises it into a MapLibre sprite. One source keeps a pin and its
 * legend entry from ever disagreeing.
 *
 * Drawn to survive being scaled to about 11 px inside a pin, so the shapes are
 * deliberately blunt — detail at that size turns into a smudge.
 */
export const ISSUE_ICON_PATHS: Record<string, string> = {
  /*
   * A closed, irregular cavity — the hole itself.
   *
   * This was first drawn as a road line dipping into a pothole, which at pin
   * size collapsed into a single wavy stroke almost identical to drainage's
   * waves. A closed blob is the only glyph in the set with that silhouette, so
   * it stays distinguishable even when the colour cannot be resolved.
   */
  pothole:
    '<path d="M8.4 5.6 5 9.2l1.4 3.1-2.2 3.4 3.3 2.6 4.6.9 4.8-1.6 2.3-3.6-1.7-3.9-3.2-3.9z"/>',
  // Waste bin.
  garbage:
    '<path d="M3.5 6.5h17M10 11v6M14 11v6M5.5 6.5l1 12.5a2 2 0 0 0 2 1.9h7a2 2 0 0 0 2-1.9l1-12.5M9 6.5v-2a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  // Droplet.
  sewage: '<path d="M12 2.5c0 0 6.5 7 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 9.5 12 2.5 12 2.5z"/>',
  // Standing water.
  drainage:
    '<path d="M2 7.5c2.2-2 4.4-2 6.6 0s4.4 2 6.6 0 4.4-2 6.6 0M2 13c2.2-2 4.4-2 6.6 0s4.4 2 6.6 0 4.4-2 6.6 0M2 18.5c2.2-2 4.4-2 6.6 0s4.4 2 6.6 0 4.4-2 6.6 0"/>',
  // Lamp on a post.
  streetlight:
    '<path d="M12 21v-8M8.5 4h7l2 6h-11zM12 4V2.5M9 21h6"/>',
  // Neutral marker.
  other: '<path d="M12 7.5v6M12 16.6v.1"/><circle cx="12" cy="12" r="9"/>',
};

/**
 * A standalone SVG string for one icon.
 *
 * `stroke` is a parameter because the same geometry is drawn white inside a
 * coloured pin and in the type's own colour in the legend.
 */
export function issueIconSvg(icon: string, stroke: string, size = 24): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}"`,
    ` fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">`,
    ISSUE_ICON_PATHS[icon] ?? ISSUE_ICON_PATHS.other,
    "</svg>",
  ].join("");
}
