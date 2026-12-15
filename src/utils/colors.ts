import type { PaletteColor } from "../types";

export const PRESET_PALETTES: PaletteColor[] = [
  { name: "White", value: "#ffffff" },
  { name: "Midnight", value: "#121212" },
  { name: "Deep Teal", value: "#073f3d" },
  { name: "Ocean Blue", value: "#10458c" },
  { name: "Coral Red", value: "#ff514c" },
  { name: "Mint", value: "#a8e9a0" },
  { name: "Periwinkle", value: "#9aa4ff" },
  { name: "Lavender", value: "#c68ef2" },
  { name: "Burgundy", value: "#650009" },
  { name: "Terracotta", value: "#d85b59" },
];

export function normalizeHex(hex: string): string {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    return (
      "#" +
      clean
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return "#ff514c";
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHex(hex).slice(1);
  const num = parseInt(normalized, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function isLightColor(hex: string): boolean {
  return getRelativeLuminance(hex) > 0.44;
}

export function getCardTextColor(hex: string): string {
  return isLightColor(hex) ? "#161616" : "#ffffff";
}

export function getCardMutedColor(hex: string): string {
  return isLightColor(hex) ? "rgba(22, 22, 22, 0.72)" : "rgba(255, 255, 255, 0.76)";
}

export function getCardDividerColor(hex: string): string {
  return isLightColor(hex) ? "rgba(22, 22, 22, 0.09)" : "rgba(255, 255, 255, 0.14)";
}

function rgbToHsl(r: number, g: number, b: number) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToCss(h: number, s: number, l: number): string {
  return `hsl(${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%)`;
}

/**
 * Generates the muted, darkened stage backdrop seen behind YouTube Music & Spotify
 * "Share Lyrics" cards (e.g. sage green behind mint, deep brick behind coral).
 */
export function getStageBackdropColors(cardHex: string): {
  top: string;
  bottom: string;
} {
  const { r, g, b } = hexToRgb(cardHex);
  const { h, s, l } = rgbToHsl(r, g, b);

  if (s < 8) {
    if (l > 85) {
      return { top: "#43454b", bottom: "#2b2c30" };
    }
    if (l < 15) {
      return { top: "#2b2b2f", bottom: "#17171a" };
    }
  }

  const topSat = Math.max(18, Math.min(68, s * 0.72));
  const topLight = l > 65 ? 46 : Math.max(18, Math.min(40, l * 0.68));
  const bottomLight = Math.max(12, topLight - 10);

  return {
    top: hslToCss(h, topSat, topLight),
    bottom: hslToCss(h, Math.max(14, topSat * 0.9), bottomLight),
  };
}

export function getStageBackdrop(cardHex: string): {
  background: string;
  isDarkStage: boolean;
} {
  const { top, bottom } = getStageBackdropColors(cardHex);
  return {
    background: `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`,
    isDarkStage: true,
  };
}

/**
 * Extracts up to 4 distinct dominant/accent colors from an album cover image
 * using an offscreen canvas, mimicking Spotify/YouTube Music dynamic theming.
 */
export async function extractAlbumPalette(imageSrc: string): Promise<PaletteColor[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve([]);
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number; score: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const { s, l } = rgbToHsl(r, g, b);
          // Skip extreme near-white or near-black unless needed
          if (l < 8 || l > 94) continue;

          // Quantize into 24-step color buckets
          const qr = Math.round(r / 28) * 28;
          const qg = Math.round(g / 28) * 28;
          const qb = Math.round(b / 28) * 28;
          const key = `${qr}-${qg}-${qb}`;

          const vibrancyBoost = 1 + (s / 100) * 1.8;
          const existing = buckets.get(key);
          if (existing) {
            existing.r += r;
            existing.g += g;
            existing.b += b;
            existing.count += 1;
            existing.score += vibrancyBoost;
          } else {
            buckets.set(key, {
              r,
              g,
              b,
              count: 1,
              score: vibrancyBoost,
            });
          }
        }

        const sorted = Array.from(buckets.values()).sort((a, b) => b.score - a.score);
        const chosen: { r: number; g: number; b: number }[] = [];

        for (const item of sorted) {
          const avgR = item.r / item.count;
          const avgG = item.g / item.count;
          const avgB = item.b / item.count;

          const tooClose = chosen.some((c) => {
            const dr = c.r - avgR;
            const dg = c.g - avgG;
            const db = c.b - avgB;
            return Math.sqrt(dr * dr + dg * dg + db * db) < 58;
          });

          if (!tooClose) {
            chosen.push({ r: avgR, g: avgG, b: avgB });
          }
          if (chosen.length >= 4) break;
        }

        resolve(
          chosen.map((c, idx) => ({
            name: `Cover ${idx + 1}`,
            value: rgbToHex(c.r, c.g, c.b),
          }))
        );
      } catch {
        resolve([]);
      }
    };

    img.onerror = () => resolve([]);
    img.src = imageSrc;
  });
}
