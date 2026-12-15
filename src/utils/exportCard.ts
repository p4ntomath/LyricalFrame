import type { CardRatio, CardStyle, ExportFrameMode } from "../types";
import {
  getCardDividerColor,
  getCardMutedColor,
  getCardTextColor,
  getStageBackdropColors,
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
  exportFrameMode: ExportFrameMode;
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
  if (len <= 85 && lineCount <= 3) {
    return { width, height: 740, aspectCss: "auto" };
  }
  if (len <= 160 && lineCount <= 5) {
    return { width, height: 1080, aspectCss: "auto" };
  }
  if (len <= 300 && lineCount <= 9) {
    return { width, height: 1350, aspectCss: "auto" };
  }
  return { width, height: 1620, aspectCss: "auto" };
}

export function resolveExportDimensions(
  exportFrameMode: ExportFrameMode,
  cardRatio: CardRatio,
  lyrics: string
): { width: number; height: number } {
  if (exportFrameMode === "framed") {
    return { width: 1080, height: 1920 };
  }
  const { width, height } = resolveCardDimensions(cardRatio, lyrics);
  return { width, height };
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
    exportFrameMode,
  } = options;

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const isFramed = exportFrameMode === "framed";
  const canvasWidth = 1080;
  const cardWidth = isFramed ? 900 : 1080;
  const scale = cardWidth / 1080;

  const padX = Math.round(76 * scale);
  const padY = Math.round(70 * scale);
  const contentWidth = cardWidth - padX * 2;
  const coverSize = Math.round(136 * scale);

  const showFooter = watermark !== "none" && cardStyle !== "minimal";
  const headerToDivider = Math.round(28 * scale);
  const dividerToLyrics = Math.round((cardStyle !== "minimal" ? 42 : 28) * scale);
  const lyricsTopOffset = padY + coverSize + headerToDivider + dividerToLyrics;
  const footerReserve = Math.round((showFooter ? 104 : 44) * scale);
  const bottomReserve = padY + footerReserve;

  const canvas = document.createElement("canvas");
  canvas.width = canvasWidth;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  const measureLyricsBlock = (fs: number) => {
    ctx.font = `700 ${fs}px ${font}, sans-serif`;
    const wrappedLineHeight = fs * 1.22;
    const lineGap = fs * 0.28;
    const stanzaGap = fs * 0.55;
    const items: Array<{ type: "line" | "gap"; text?: string; height: number }> =
      [];
    let totalH = 0;
    const rawLines = (lyrics || "Your lyrics will appear here...").split("\n");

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

  let exportFontSize = Math.round(fontSize * 2.35 * scale);
  const minFontSize = Math.round(24 * scale);
  let layout = measureLyricsBlock(exportFontSize);

  let cardHeight: number;
  if (cardRatio === "auto") {
    const desiredHeight = Math.round(
      lyricsTopOffset + layout.totalH + Math.round(34 * scale) + bottomReserve
    );
    const minCardH = Math.round(520 * scale);
    const maxCardH = isFramed ? 1480 : 1920;
    cardHeight = Math.max(minCardH, Math.min(desiredHeight, maxCardH));
  } else {
    const naturalCard = resolveCardDimensions(cardRatio, lyrics);
    cardHeight = isFramed
      ? Math.min(
          Math.round(cardWidth * (naturalCard.height / naturalCard.width)),
          1480
        )
      : naturalCard.height;
  }

  const availableHeight = Math.max(
    140,
    cardHeight - lyricsTopOffset - bottomReserve
  );
  while (layout.totalH > availableHeight && exportFontSize > minFontSize) {
    exportFontSize -= 2;
    layout = measureLyricsBlock(exportFontSize);
  }

  const canvasHeight = isFramed ? 1920 : cardHeight;
  canvas.height = canvasHeight;

  const cardX = isFramed ? (canvasWidth - cardWidth) / 2 : 0;
  const cardY = isFramed ? (canvasHeight - cardHeight) / 2 : 0;

  // 1. Draw tinted gradient backdrop when exporting vertical framed story
  if (isFramed) {
    const { top, bottom } = getStageBackdropColors(background);
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvasHeight);
    bgGrad.addColorStop(0, top);
    bgGrad.addColorStop(1, bottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  }

  const cardRadius = isFramed || roundedCorners ? Math.round(46 * scale) : 0;

  // 2. Drop shadow behind centered card in framed mode
  if (isFramed) {
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 64;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 24;
    ctx.fillStyle = background;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardWidth, cardHeight, cardRadius);
    ctx.fill();
    ctx.restore();
  }

  // 3. Draw card surface + contents inside card bounds
  const textColor = getCardTextColor(background);
  const mutedColor = getCardMutedColor(background);
  const dividerColor = getCardDividerColor(background);

  ctx.save();
  if (cardRadius > 0) {
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardWidth, cardHeight, cardRadius);
    ctx.clip();
  }

  ctx.fillStyle = background;
  ctx.fillRect(cardX, cardY, cardWidth, cardHeight);

  if (cardStyle === "spotify") {
    const grad = ctx.createLinearGradient(
      cardX,
      cardY,
      cardX + cardWidth,
      cardY + cardHeight
    );
    grad.addColorStop(0, "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0.12)");
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardWidth, cardHeight);
  }

  // Header: artwork + song + artist
  const coverX = cardX + padX;
  const coverY = cardY + padY;
  const coverRadius = Math.round((cardStyle === "spotify" ? 12 : 16) * scale);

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

  const titleFontSize = Math.round(34 * scale);
  const titleLineStep = Math.round(42 * scale);
  const artistFontSize = Math.round(28 * scale);
  const artistLineStep = Math.round(34 * scale);
  const metaGap = Math.round(30 * scale);

  const metaX = coverX + coverSize + metaGap;
  const metaMaxW = cardX + cardWidth - padX - metaX;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `700 ${titleFontSize}px ${font}, sans-serif`;
  const titleLines = wrapParagraph(ctx, song || "Untitled Song", metaMaxW).slice(
    0,
    2
  );
  ctx.font = `500 ${artistFontSize}px ${font}, sans-serif`;
  const artistLines = wrapParagraph(
    ctx,
    artist || "Unknown Artist",
    metaMaxW
  ).slice(0, 1);

  const titleHeight = titleLines.length * titleLineStep;
  const artistHeight = artistLines.length * artistLineStep;
  const totalMetaHeight = titleHeight + Math.round(6 * scale) + artistHeight;
  let metaY = coverY + Math.max(0, (coverSize - totalMetaHeight) / 2);

  ctx.fillStyle = textColor;
  ctx.font = `700 ${titleFontSize}px ${font}, sans-serif`;
  for (const line of titleLines) {
    ctx.fillText(line, metaX, metaY);
    metaY += titleLineStep;
  }

  metaY += Math.round(6 * scale);
  ctx.fillStyle = mutedColor;
  ctx.font = `500 ${artistFontSize}px ${font}, sans-serif`;
  for (const line of artistLines) {
    ctx.fillText(line, metaX, metaY);
  }

  // Subtle horizontal divider
  const dividerY = coverY + coverSize + headerToDivider;
  if (cardStyle !== "minimal") {
    ctx.fillStyle = dividerColor;
    ctx.fillRect(cardX + padX, dividerY, contentWidth, Math.max(1.5, 2 * scale));
  }

  // Center lyrics cleanly in the available vertical band
  const lyricsTop = cardY + lyricsTopOffset;
  const startY =
    layout.totalH < availableHeight
      ? lyricsTop + (availableHeight - layout.totalH) * 0.45
      : lyricsTop;

  let cursorY = startY;
  ctx.fillStyle = textColor;
  ctx.font = `700 ${exportFontSize}px ${font}, sans-serif`;
  ctx.textBaseline = "top";
  const bottomLimit =
    cardY + cardHeight - padY - Math.round((showFooter ? 68 : 20) * scale);

  for (const item of layout.items) {
    if (cursorY + item.height > bottomLimit) {
      break;
    }
    if (item.type === "line" && item.text) {
      ctx.fillText(item.text, cardX + padX, cursorY);
    }
    cursorY += item.height;
  }

  // Footer brand badge
  if (showFooter) {
    const footerY = cardY + cardHeight - padY - Math.round(38 * scale);
    const label =
      watermark === "ytm"
        ? "YouTube Music"
        : watermark === "spotify"
          ? "Spotify"
          : "LyricFrame";

    const iconSize = Math.round(34 * scale);
    const footerFontSize = Math.round(28 * scale);

    ctx.save();
    ctx.globalAlpha = 0.72;
    drawFooterIcon(
      ctx,
      watermark,
      cardX + padX,
      footerY + Math.round(18 * scale),
      iconSize,
      textColor
    );
    ctx.fillStyle = textColor;
    ctx.font = `700 ${footerFontSize}px ${font}, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillText(
      label,
      cardX + padX + Math.round(46 * scale),
      footerY + Math.round(19 * scale)
    );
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
