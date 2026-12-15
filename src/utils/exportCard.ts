import type { CardRatio, CardStyle } from "../types";
import {
  getCardDividerColor,
  getCardMutedColor,
  getCardTextColor,
} from "./colors";

export type WatermarkBrand = "lyricframe" | "ytm" | "spotify" | "none";

export interface ExportCardOptions {
  song: string;
  artist: string;
  lyrics: string;
  background: string;
  font: string;
  fontSize: number;
  cover: string | null;
  cardStyle: CardStyle;
  cardRatio: CardRatio;
  watermark: WatermarkBrand;
  roundedCorners: boolean;
}

export function resolveCardDimensions(
  cardRatio: CardRatio,
  lyrics: string
): { width: number; height: number; aspectCss: string } {
  const width = 1080;
  if (cardRatio === "square") {
    return { width, height: 1080, aspectCss: "1 / 1" };
  }
  if (cardRatio === "portrait") {
    return { width, height: 1350, aspectCss: "4 / 5" };
  }
  if (cardRatio === "story") {
    return { width, height: 1920, aspectCss: "9 / 16" };
  }

  const len = lyrics.trim().length;
  const lineCount = lyrics.split("\n").length;
  if (len <= 130 && lineCount <= 5) {
    return { width, height: 1080, aspectCss: "1 / 1" };
  }
  if (len <= 270 && lineCount <= 9) {
    return { width, height: 1350, aspectCss: "4 / 5" };
  }
  if (len <= 480 && lineCount <= 14) {
    return { width, height: 1620, aspectCss: "2 / 3" };
  }
  return { width, height: 1920, aspectCss: "9 / 16" };
}

function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const wrapped: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      wrapped.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) wrapped.push(current);
  return wrapped;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawFooterIcon(
  ctx: CanvasRenderingContext2D,
  brand: WatermarkBrand,
  x: number,
  centerY: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const r = size / 2;
  const cx = x + r;

  if (brand === "spotify") {
    ctx.beginPath();
    ctx.arc(cx, centerY, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineCap = "round";
    ctx.lineWidth = size * 0.1;

    const arcs = [
      { dy: -0.18, rad: 0.56, spread: 0.65 },
      { dy: 0.04, rad: 0.44, spread: 0.6 },
      { dy: 0.24, rad: 0.32, spread: 0.55 },
    ];
    for (const a of arcs) {
      ctx.beginPath();
      ctx.arc(
        cx - size * 0.04,
        centerY + size * (a.dy + 0.52),
        size * a.rad,
        -Math.PI / 2 - a.spread,
        -Math.PI / 2 + a.spread
      );
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // YouTube Music / LyricFrame ring + play triangle
  ctx.lineWidth = size * 0.09;
  ctx.beginPath();
  ctx.arc(cx, centerY, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();

  if (brand === "ytm") {
    ctx.beginPath();
    ctx.arc(cx, centerY, r * 0.64, 0, Math.PI * 2);
    ctx.lineWidth = size * 0.06;
    ctx.stroke();
  }

  const triR = r * 0.36;
  ctx.beginPath();
  ctx.moveTo(cx - triR * 0.5, centerY - triR * 0.85);
  ctx.lineTo(cx + triR * 0.95, centerY);
  ctx.lineTo(cx - triR * 0.5, centerY + triR * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function renderCardToBlob(
  options: ExportCardOptions
): Promise<Blob> {
  const {
    song,
    artist,
    lyrics,
    background,
    font,
    fontSize,
    cover,
    cardStyle,
    cardRatio,
    watermark,
    roundedCorners,
  } = options;

  const { width, height } = resolveCardDimensions(cardRatio, lyrics);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  const padX = 76;
  const padY = 72;
  const contentWidth = width - padX * 2;
  const textColor = getCardTextColor(background);
  const mutedColor = getCardMutedColor(background);
  const dividerColor = getCardDividerColor(background);

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  // Clip rounded card if requested
  ctx.save();
  if (roundedCorners) {
    ctx.beginPath();
    ctx.roundRect(0, 0, width, height, 48);
    ctx.clip();
  }

  // Card background
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  if (cardStyle === "spotify") {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0.12)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Header: artwork + song + artist
  const coverSize = 136;
  const coverX = padX;
  const coverY = padY;
  const coverRadius = cardStyle === "spotify" ? 12 : 16;

  const loadedCover = cover ? await loadImage(cover) : null;
  if (loadedCover) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(coverX, coverY, coverSize, coverSize, coverRadius);
    ctx.clip();

    const srcSize = Math.min(loadedCover.naturalWidth, loadedCover.naturalHeight);
    const sx = (loadedCover.naturalWidth - srcSize) / 2;
    const sy = (loadedCover.naturalHeight - srcSize) / 2;
    ctx.drawImage(
      loadedCover,
      sx,
      sy,
      srcSize,
      srcSize,
      coverX,
      coverY,
      coverSize,
      coverSize
    );
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = dividerColor;
    ctx.beginPath();
    ctx.roundRect(coverX, coverY, coverSize, coverSize, coverRadius);
    ctx.fill();
    drawFooterIcon(
      ctx,
      "lyricframe",
      coverX + coverSize * 0.28,
      coverY + coverSize / 2,
      coverSize * 0.44,
      mutedColor
    );
    ctx.restore();
  }

  const metaX = coverX + coverSize + 30;
  const metaMaxW = width - padX - metaX;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `700 34px ${font}, sans-serif`;
  const titleLines = wrapParagraph(ctx, song || "Untitled Song", metaMaxW).slice(
    0,
    2
  );
  ctx.font = `500 28px ${font}, sans-serif`;
  const artistLines = wrapParagraph(
    ctx,
    artist || "Unknown Artist",
    metaMaxW
  ).slice(0, 1);

  const titleHeight = titleLines.length * 42;
  const artistHeight = artistLines.length * 34;
  const totalMetaHeight = titleHeight + 6 + artistHeight;
  let metaY = coverY + Math.max(0, (coverSize - totalMetaHeight) / 2);

  ctx.fillStyle = textColor;
  ctx.font = `700 34px ${font}, sans-serif`;
  for (const line of titleLines) {
    ctx.fillText(line, metaX, metaY);
    metaY += 42;
  }

  metaY += 6;
  ctx.fillStyle = mutedColor;
  ctx.font = `500 28px ${font}, sans-serif`;
  for (const line of artistLines) {
    ctx.fillText(line, metaX, metaY);
  }

  // Subtle horizontal divider (matches YouTube Music card)
  const dividerY = coverY + coverSize + 30;
  if (cardStyle !== "minimal") {
    ctx.fillStyle = dividerColor;
    ctx.fillRect(padX, dividerY, contentWidth, 2);
  }

  // Footer reserve
  const showFooter = watermark !== "none" && cardStyle !== "minimal";
  const footerHeight = showFooter ? 92 : 40;
  const lyricsTop = dividerY + (cardStyle !== "minimal" ? 36 : 24);
  const lyricsBottom = height - padY - footerHeight;
  const availableHeight = Math.max(200, lyricsBottom - lyricsTop);

  // Layout & auto-fit lyrics so they never clip
  const rawLines = (lyrics || "Your lyrics will appear here...").split("\n");
  let exportFontSize = Math.round(fontSize * 2.35);

  const measureLyricsBlock = (fs: number) => {
    ctx.font = `700 ${fs}px ${font}, sans-serif`;
    const wrappedLineHeight = fs * 1.2;
    const lineGap = fs * 0.3;
    const stanzaGap = fs * 0.55;
    const items: Array<{ type: "line" | "gap"; text?: string; height: number }> =
      [];
    let totalH = 0;

    rawLines.forEach((raw, idx) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        items.push({ type: "gap", height: stanzaGap });
        totalH += stanzaGap;
        return;
      }

      const wrapped = wrapParagraph(ctx, trimmed, contentWidth);
      wrapped.forEach((wl) => {
        items.push({ type: "line", text: wl, height: wrappedLineHeight });
        totalH += wrappedLineHeight;
      });

      if (idx < rawLines.length - 1 && rawLines[idx + 1].trim() !== "") {
        items.push({ type: "gap", height: lineGap });
        totalH += lineGap;
      }
    });

    return { items, totalH };
  };

  let layout = measureLyricsBlock(exportFontSize);
  while (layout.totalH > availableHeight && exportFontSize > 26) {
    exportFontSize -= 2;
    layout = measureLyricsBlock(exportFontSize);
  }

  // Vertically center when there's breathing room, otherwise start from top
  const startY =
    layout.totalH < availableHeight
      ? lyricsTop + Math.min((availableHeight - layout.totalH) * 0.35, 64)
      : lyricsTop;

  let cursorY = startY;
  ctx.fillStyle = textColor;
  ctx.font = `700 ${exportFontSize}px ${font}, sans-serif`;
  ctx.textBaseline = "top";

  for (const item of layout.items) {
    if (cursorY + item.height > height - padY - (showFooter ? 68 : 20)) {
      break;
    }
    if (item.type === "line" && item.text) {
      ctx.fillText(item.text, padX, cursorY);
    }
    cursorY += item.height;
  }

  // Footer brand badge
  if (showFooter) {
    const footerY = height - padY - 38;
    const label =
      watermark === "ytm"
        ? "YouTube Music"
        : watermark === "spotify"
          ? "Spotify"
          : "LyricFrame";

    ctx.save();
    ctx.globalAlpha = 0.72;
    drawFooterIcon(ctx, watermark, padX, footerY + 18, 34, textColor);
    ctx.fillStyle = textColor;
    ctx.font = `700 28px ${font}, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillText(label, padX + 46, footerY + 19);
    ctx.restore();
  }

  ctx.restore();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to create image blob"));
    }, "image/png");
  });
}
