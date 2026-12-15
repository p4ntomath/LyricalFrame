import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft,
  Check,
  Copy,
  Download,
  ImagePlus,
  Link2,
  ListChecks,
  LoaderCircle,
  Music2,
  Palette,
  Plus,
  Search,
  Share2,
  Sparkles,
  Type,
  Upload,
  X,
} from "lucide-react";
import { BrandIcon } from "./components/BrandIcon";
import type {
  CardRatio,
  CardStyle,
  ExportFrameMode,
  LyricsInputMode,
  PaletteColor,
  SongSearchResult,
} from "./types";
import {
  extractAlbumPalette,
  getCardDividerColor,
  getCardMutedColor,
  getCardTextColor,
  getStageBackdrop,
  PRESET_PALETTES,
} from "./utils/colors";
import {
  renderCardToBlob,
  resolveCardDimensions,
  resolveExportDimensions,
  type WatermarkBrand,
} from "./utils/exportCard";
import {
  fetchImageAsBlobUrl,
  fetchLyricsForTrack,
  fetchYouTubeTrack,
  searchSongsAndLyrics,
} from "./utils/musicApi";
import "./App.css";

const DEFAULT_LYRICS = [
  "Roman Cavalry choirs are singin'",
  "Be my mirror, my sword and shield",
].join("\n");

const FONT_OPTIONS = [
  { label: "YouTube Sans / Modern", value: "'Plus Jakarta Sans', sans-serif" },
  { label: "Spotify Circular / Clean", value: "'DM Sans', sans-serif" },
  { label: "Studio Neutral", value: "'Inter', sans-serif" },
  { label: "Editorial Serif", value: "'Playfair Display', serif" },
];

function App() {
  const [song, setSong] = useState("Viva La Vida");
  const [artist, setArtist] = useState("Coldplay");
  const [lyrics, setLyrics] = useState(DEFAULT_LYRICS);
  const [fullLyrics, setFullLyrics] = useState(DEFAULT_LYRICS);
  const [lyricsMode, setLyricsMode] = useState<LyricsInputMode>("edit");
  const [selectedLineIndices, setSelectedLineIndices] = useState<number[]>([
    0, 1,
  ]);

  const [background, setBackground] = useState("#ff514c");
  const [albumPalette, setAlbumPalette] = useState<PaletteColor[]>([]);
  const [font, setFont] = useState(FONT_OPTIONS[0].value);
  const [fontSize, setFontSize] = useState(22);
  const [cover, setCover] = useState<string | null>(null);

  const [cardStyle, setCardStyle] = useState<CardStyle>("ytm");
  const [cardRatio, setCardRatio] = useState<CardRatio>("auto");
  const [exportFrameMode, setExportFrameMode] =
    useState<ExportFrameMode>("framed");
  const [watermark, setWatermark] = useState<WatermarkBrand>("lyricframe");
  const [roundedCorners, setRoundedCorners] = useState(true);

  const [sourceTab, setSourceTab] = useState<"search" | "link">("search");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SongSearchResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<
    "idle" | "loading" | "error" | "empty"
  >("idle");

  const [musicLink, setMusicLink] = useState("");
  const [linkStatus, setLinkStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");

  const [actionFeedback, setActionFeedback] = useState<
    "idle" | "working" | "copied" | "shared" | "downloaded" | "error"
  >("idle");

  const fileInput = useRef<HTMLInputElement>(null);
  const colorPickerInput = useRef<HTMLInputElement>(null);
  const lyricsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const coverRef = useRef<string | null>(null);

  useEffect(() => {
    coverRef.current = cover;
  }, [cover]);

  useEffect(() => {
    return () => {
      if (coverRef.current?.startsWith("blob:")) {
        URL.revokeObjectURL(coverRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!cover) return;
    let cancelled = false;
    extractAlbumPalette(cover).then((colors) => {
      if (!cancelled) setAlbumPalette(colors);
    });
    return () => {
      cancelled = true;
    };
  }, [cover]);

  const replaceCover = (nextCover: string | null) => {
    if (cover?.startsWith("blob:")) {
      URL.revokeObjectURL(cover);
    }
    if (!nextCover) {
      setAlbumPalette([]);
    }
    setCover(nextCover);
  };

  const textColor = getCardTextColor(background);
  const mutedColor = getCardMutedColor(background);
  const dividerColor = getCardDividerColor(background);
  const stageBackdrop = useMemo(() => getStageBackdrop(background), [background]);
  const dimensions = useMemo(
    () => resolveCardDimensions(cardRatio, lyrics),
    [cardRatio, lyrics]
  );
  const exportDimensions = useMemo(
    () => resolveExportDimensions(exportFrameMode, cardRatio, lyrics),
    [exportFrameMode, cardRatio, lyrics]
  );

  const pickerLines = useMemo(() => {
    return fullLyrics
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }, [fullLyrics]);

  const allSwatches = useMemo(() => {
    const seen = new Set<string>();
    const combined: PaletteColor[] = [];
    for (const item of [...albumPalette, ...PRESET_PALETTES]) {
      const key = item.value.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }
    return combined;
  }, [albumPalette]);

  function handleStylePreset(nextStyle: CardStyle) {
    setCardStyle(nextStyle);
    if (nextStyle === "ytm" && watermark === "spotify") {
      setWatermark("ytm");
    } else if (nextStyle === "spotify" && watermark === "ytm") {
      setWatermark("spotify");
    } else if (nextStyle === "minimal") {
      setWatermark("none");
    } else if (watermark === "none") {
      setWatermark("lyricframe");
    }
  }

  function formatLyrics() {
    const formatted = lyrics
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/ {2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    setLyrics(formatted);
  }

  function handleImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    replaceCover(URL.createObjectURL(file));
  }

  async function handleSongSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    setSearchStatus("loading");
    setSearchResults([]);
    try {
      const results = await searchSongsAndLyrics(q);
      setSearchResults(results);
      setSearchStatus(results.length === 0 ? "empty" : "idle");
    } catch {
      setSearchStatus("error");
    }
  }

  async function applySearchResult(result: SongSearchResult) {
    setSong(result.title);
    setArtist(result.artist);
    setSearchResults([]);

    const [coverBlobUrl, fetchedLyrics] = await Promise.all([
      result.artworkUrl ? fetchImageAsBlobUrl(result.artworkUrl) : Promise.resolve(null),
      result.plainLyrics
        ? Promise.resolve(result.plainLyrics)
        : fetchLyricsForTrack(result.title, result.artist),
    ]);

    if (coverBlobUrl) {
      replaceCover(coverBlobUrl);
    }

    if (fetchedLyrics) {
      const cleanLines = fetchedLyrics
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      setFullLyrics(cleanLines.join("\n"));
      const initialIndices = cleanLines.slice(0, 5).map((_, idx) => idx);
      setSelectedLineIndices(initialIndices);
      setLyrics(cleanLines.slice(0, 5).join("\n"));
      setLyricsMode("pick");
    }
  }

  async function loadFromYouTube() {
    if (!musicLink.trim()) return;
    setLinkStatus("loading");

    try {
      const track = await fetchYouTubeTrack(musicLink);
      setSong(track.song);
      setArtist(track.artist);
      if (track.coverUrl) replaceCover(track.coverUrl);
      setLinkStatus("success");

      const foundLyrics = await fetchLyricsForTrack(track.song, track.artist);
      if (foundLyrics) {
        const cleanLines = foundLyrics
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        setFullLyrics(cleanLines.join("\n"));
        const initialIndices = cleanLines.slice(0, 5).map((_, idx) => idx);
        setSelectedLineIndices(initialIndices);
        setLyrics(cleanLines.slice(0, 5).join("\n"));
        setLyricsMode("pick");
      }
    } catch {
      setLinkStatus("error");
    }
  }

  function switchLyricsMode(mode: LyricsInputMode) {
    if (mode === "pick") {
      if (!fullLyrics.trim() && lyrics.trim()) {
        const lines = lyrics
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        setFullLyrics(lines.join("\n"));
        setSelectedLineIndices(lines.map((_, idx) => idx));
      }
    }
    setLyricsMode(mode);
  }

  function togglePickedLine(index: number) {
    setSelectedLineIndices((prev) => {
      const exists = prev.includes(index);
      const next = exists
        ? prev.filter((i) => i !== index)
        : [...prev, index].sort((a, b) => a - b);

      const pickedText = next.map((i) => pickerLines[i]).filter(Boolean).join("\n");
      setLyrics(pickedText);
      return next;
    });
  }

  async function exportBlob(): Promise<Blob> {
    return renderCardToBlob({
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
    });
  }

  function triggerDownload(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (song || "lyricframe")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.download = `${safeName || "lyricframe"}-lyrics.png`;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleDownload() {
    setActionFeedback("working");
    try {
      const blob = await exportBlob();
      triggerDownload(blob);
      setActionFeedback("downloaded");
      setTimeout(() => setActionFeedback("idle"), 2000);
    } catch {
      setActionFeedback("error");
      setTimeout(() => setActionFeedback("idle"), 2500);
    }
  }

  async function handleCopyImage() {
    setActionFeedback("working");
    try {
      const blob = await exportBlob();
      if (navigator.clipboard && "ClipboardItem" in window) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        setActionFeedback("copied");
        setTimeout(() => setActionFeedback("idle"), 2000);
      } else {
        triggerDownload(blob);
        setActionFeedback("downloaded");
        setTimeout(() => setActionFeedback("idle"), 2000);
      }
    } catch {
      setActionFeedback("error");
      setTimeout(() => setActionFeedback("idle"), 2500);
    }
  }

  async function handleShare() {
    setActionFeedback("working");
    try {
      const blob = await exportBlob();
      const file = new File([blob], `${song || "lyricframe"}-lyrics.png`, {
        type: "image/png",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${song} — ${artist}`,
          text: `"${lyrics.split("\n")[0] || ""}"`,
          files: [file],
        });
        setActionFeedback("shared");
        setTimeout(() => setActionFeedback("idle"), 2000);
      } else {
        triggerDownload(blob);
        setActionFeedback("downloaded");
        setTimeout(() => setActionFeedback("idle"), 2000);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setActionFeedback("idle");
        return;
      }
      setActionFeedback("error");
      setTimeout(() => setActionFeedback("idle"), 2500);
    }
  }

  const watermarkText =
    watermark === "ytm"
      ? "YouTube Music"
      : watermark === "spotify"
        ? "Spotify"
        : "LyricFrame";

  const lyricParagraphs = (lyrics || "Your lyrics will appear here...").split(
    "\n"
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Music2 size={21} />
          </div>
          <div>
            <h1>LyricFrame</h1>
            <span>YouTube Music &amp; Spotify-style Lyric Cards</span>
          </div>
        </div>
        <div className="topbar-actions">
          <button
            className="secondary-button"
            onClick={handleCopyImage}
            disabled={actionFeedback === "working"}
          >
            {actionFeedback === "copied" ? <Check size={16} /> : <Copy size={16} />}
            <span>{actionFeedback === "copied" ? "Copied!" : "Copy PNG"}</span>
          </button>
          <button
            className="export-button"
            onClick={handleDownload}
            disabled={actionFeedback === "working"}
          >
            <Download size={16} />
            <span>
              {actionFeedback === "downloaded" ? "Saved!" : "Download PNG"}
            </span>
          </button>
        </div>
      </header>

      <section className="workspace">
        <div className="editor-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">CREATE LYRIC CARD</span>
              <h2>Song &amp; Lyrics</h2>
            </div>
            <Sparkles size={20} className="accent-icon" />
          </div>

          <div className="form-section">
            <div className="source-box">
              <div className="segmented-tabs">
                <button
                  type="button"
                  className={sourceTab === "search" ? "active" : ""}
                  onClick={() => setSourceTab("search")}
                >
                  <Search size={14} /> Search Song &amp; Lyrics
                </button>
                <button
                  type="button"
                  className={sourceTab === "link" ? "active" : ""}
                  onClick={() => setSourceTab("link")}
                >
                  <Link2 size={14} /> YouTube Link
                </button>
              </div>

              {sourceTab === "search" ? (
                <div className="source-content">
                  <div className="link-input-row">
                    <div className="link-input">
                      <Search size={15} />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search song or artist (e.g. Blinding Lights)"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSongSearch();
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="load-link-button"
                      onClick={handleSongSearch}
                      disabled={searchStatus === "loading" || !searchQuery.trim()}
                    >
                      {searchStatus === "loading" ? (
                        <LoaderCircle className="spinner" size={16} />
                      ) : (
                        "Find"
                      )}
                    </button>
                  </div>

                  {searchStatus === "empty" && (
                    <span className="link-message">
                      No matching tracks found. Try another query.
                    </span>
                  )}
                  {searchStatus === "error" && (
                    <span className="link-message error">
                      Could not reach song search. Check your connection.
                    </span>
                  )}

                  {searchResults.length > 0 && (
                    <div className="search-results">
                      {searchResults.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="search-result-item"
                          onClick={() => applySearchResult(item)}
                        >
                          {item.artworkUrl ? (
                            <img src={item.artworkUrl} alt={item.title} />
                          ) : (
                            <div className="result-thumb-placeholder">
                              <Music2 size={16} />
                            </div>
                          )}
                          <div className="result-meta">
                            <strong>{item.title}</strong>
                            <span>
                              {item.artist}
                              {item.plainLyrics ? " · Lyrics ready" : ""}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="source-content">
                  <div className="link-input-row">
                    <div className="link-input">
                      <Link2 size={15} />
                      <input
                        value={musicLink}
                        onChange={(e) => {
                          setMusicLink(e.target.value);
                          if (linkStatus !== "idle") setLinkStatus("idle");
                        }}
                        placeholder="music.youtube.com/watch?v=... or youtu.be/..."
                        onKeyDown={(e) => {
                          if (e.key === "Enter") loadFromYouTube();
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="load-link-button"
                      onClick={loadFromYouTube}
                      disabled={linkStatus === "loading" || !musicLink.trim()}
                    >
                      {linkStatus === "loading" ? (
                        <LoaderCircle className="spinner" size={16} />
                      ) : (
                        "Load"
                      )}
                    </button>
                  </div>
                  {linkStatus === "error" && (
                    <span className="link-message error">
                      Could not load that link. Check the URL and try again.
                    </span>
                  )}
                  {linkStatus === "success" && (
                    <span className="link-message success">
                      Track details and artwork loaded.
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="two-col-fields">
              <div className="field">
                <span>Song title</span>
                <input
                  value={song}
                  onChange={(e) => setSong(e.target.value)}
                  placeholder="Enter song title"
                />
              </div>
              <div className="field">
                <span>Artist</span>
                <input
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Enter artist name"
                />
              </div>
            </div>

            <div className="field">
              <span>Album artwork</span>
              <div className="artwork-row">
                <button
                  type="button"
                  className="upload-box"
                  onClick={() => fileInput.current?.click()}
                >
                  {cover ? (
                    <img src={cover} alt="Album artwork" />
                  ) : (
                    <ImagePlus size={22} />
                  )}
                  <span>{cover ? "Change artwork" : "Upload cover image"}</span>
                  <Upload size={16} />
                </button>
                {cover && (
                  <button
                    type="button"
                    className="remove-cover-icon"
                    title="Remove artwork"
                    onClick={() => replaceCover(null)}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={handleImageUpload}
              />
            </div>
          </div>

          <div className="form-section">
            <div className="lyrics-label-row">
              <label>
                {lyricsMode === "pick" ? (
                  <ListChecks size={15} />
                ) : (
                  <AlignLeft size={15} />
                )}
                LYRICS
              </label>
              <div className="lyrics-actions">
                <div className="mini-toggle">
                  <button
                    type="button"
                    className={lyricsMode === "edit" ? "active" : ""}
                    onClick={() => switchLyricsMode("edit")}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={lyricsMode === "pick" ? "active" : ""}
                    onClick={() => switchLyricsMode("pick")}
                  >
                    Pick Lines
                  </button>
                </div>
                {lyricsMode === "edit" && (
                  <>
                    <button
                      type="button"
                      className="format-button"
                      onClick={formatLyrics}
                    >
                      Format
                    </button>
                    {lyrics.length > 0 && (
                      <button
                        type="button"
                        className="clear-button"
                        onClick={() => {
                          setLyrics("");
                          setSelectedLineIndices([]);
                          lyricsTextareaRef.current?.focus();
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {lyricsMode === "edit" ? (
              <>
                <textarea
                  ref={lyricsTextareaRef}
                  value={lyrics}
                  onChange={(e) => setLyrics(e.target.value)}
                  placeholder="Paste your favorite lines here..."
                  rows={5}
                />
                <span className="helper-text">
                  {lyrics.length} characters · Switch to &ldquo;Pick Lines&rdquo; to
                  tap lines like Spotify &amp; YouTube Music.
                </span>
              </>
            ) : (
              <div className="line-picker-box">
                <div className="line-picker-header">
                  <span>
                    Tap lines to highlight ({selectedLineIndices.length} selected)
                  </span>
                  <button
                    type="button"
                    className="format-button"
                    onClick={() => {
                      setSelectedLineIndices([]);
                      setLyrics("");
                    }}
                  >
                    Clear
                  </button>
                </div>
                <div className="line-picker-list">
                  {pickerLines.length === 0 ? (
                    <p className="picker-empty">
                      Search a song above or paste lyrics in Edit mode first.
                    </p>
                  ) : (
                    pickerLines.map((line, index) => {
                      const active = selectedLineIndices.includes(index);
                      return (
                        <button
                          key={`${index}-${line.slice(0, 16)}`}
                          type="button"
                          className={`picker-line ${active ? "selected" : ""}`}
                          onClick={() => togglePickedLine(index)}
                        >
                          <span className="picker-check">
                            {active ? <Check size={13} /> : null}
                          </span>
                          <span>{line}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="form-section">
            <label>
              <Palette size={15} /> CARD STYLE &amp; RATIO
            </label>
            <div className="pill-row">
              {(
                [
                  { id: "ytm", label: "YouTube Music" },
                  { id: "spotify", label: "Spotify" },
                  { id: "minimal", label: "Minimal" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-pill ${cardStyle === item.id ? "active" : ""}`}
                  onClick={() => handleStylePreset(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="pill-row">
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "square", label: "1:1 Square" },
                  { id: "portrait", label: "4:5 Post" },
                  { id: "story", label: "9:16 Story" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`choice-pill ${cardRatio === item.id ? "active" : ""}`}
                  onClick={() => setCardRatio(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-section">
            <label>
              <Type size={15} /> TYPOGRAPHY &amp; BADGE
            </label>
            <div className="two-col-fields">
              <div className="field">
                <span>Font</span>
                <select value={font} onChange={(e) => setFont(e.target.value)}>
                  {FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <span>Footer Badge</span>
                <select
                  value={watermark}
                  onChange={(e) =>
                    setWatermark(e.target.value as WatermarkBrand)
                  }
                >
                  <option value="lyricframe">LyricFrame</option>
                  <option value="ytm">YouTube Music</option>
                  <option value="spotify">Spotify</option>
                  <option value="none">Hidden</option>
                </select>
              </div>
            </div>

            <div className="font-size-control">
              <span>Lyric text size</span>
              <span>{fontSize}px</span>
            </div>
            <input
              type="range"
              min="16"
              max="34"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
            />

            <div className="field">
              <span>Saved image layout</span>
              <div className="pill-row">
                <button
                  type="button"
                  className={`choice-pill ${
                    exportFrameMode === "framed" ? "active" : ""
                  }`}
                  onClick={() => setExportFrameMode("framed")}
                >
                  9:16 Vertical + Backdrop
                </button>
                <button
                  type="button"
                  className={`choice-pill ${
                    exportFrameMode === "card" ? "active" : ""
                  }`}
                  onClick={() => setExportFrameMode("card")}
                >
                  Card Only
                </button>
              </div>
            </div>

            {exportFrameMode === "card" && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={roundedCorners}
                  onChange={(e) => setRoundedCorners(e.target.checked)}
                />
                <span>Export PNG with rounded card corners</span>
              </label>
            )}
          </div>
        </div>

        <div className="preview-panel">
          <div className="preview-heading">
            <div>
              <span className="eyebrow">SHARE LYRICS STAGE</span>
              <h2>Live Card Preview</h2>
            </div>
            <span className="live-indicator">
              ● {exportDimensions.width}×{exportDimensions.height}px
            </span>
          </div>

          <div
            className="share-stage"
            style={{ background: stageBackdrop.background }}
          >
            <div className="stage-topbar">
              <span className="stage-title">Share Lyrics</span>
              <span className="stage-badge">
                {cardStyle === "ytm"
                  ? "YouTube Music Layout"
                  : cardStyle === "spotify"
                    ? "Spotify Layout"
                    : "Minimal Layout"}
              </span>
            </div>

            <div className="stage-card-wrap">
              <div
                className={`lyric-card style-${cardStyle} ratio-${cardRatio}`}
                style={{
                  backgroundColor: background,
                  color: textColor,
                  aspectRatio: dimensions.aspectCss,
                  fontFamily: font,
                  borderRadius:
                    exportFrameMode === "framed" || roundedCorners
                      ? "20px"
                      : "6px",
                }}
              >
                <div className="card-song">
                  {cover ? (
                    <img src={cover} alt="Album cover" />
                  ) : (
                    <div
                      className="placeholder-cover"
                      style={{ backgroundColor: dividerColor, color: mutedColor }}
                    >
                      <Music2 size={26} />
                    </div>
                  )}
                  <div className="card-song-meta">
                    <h3>{song || "Untitled Song"}</h3>
                    <p style={{ color: mutedColor }}>
                      {artist || "Unknown Artist"}
                    </p>
                  </div>
                </div>

                {cardStyle !== "minimal" && (
                  <div
                    className="card-divider"
                    style={{ backgroundColor: dividerColor }}
                  />
                )}

                <div
                  className="card-lyrics"
                  style={{
                    fontSize: `${fontSize}px`,
                  }}
                >
                  {lyricParagraphs.map((line, i) =>
                    line.trim() === "" ? (
                      <div key={i} className="lyric-stanza-gap" />
                    ) : (
                      <p key={i} className="lyric-line">
                        {line}
                      </p>
                    )
                  )}
                </div>

                {watermark !== "none" && cardStyle !== "minimal" && (
                  <div className="card-footer">
                    <BrandIcon brand={watermark} size={17} />
                    <span>{watermarkText}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="stage-controls">
              {albumPalette.length > 0 && (
                <span className="palette-hint">
                  Extracted from album art + presets
                </span>
              )}
              <div className="stage-palette">
                {allSwatches.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    title={item.name}
                    aria-label={item.name}
                    className={`swatch ${
                      background.toLowerCase() === item.value.toLowerCase()
                        ? "selected"
                        : ""
                    }`}
                    style={{ backgroundColor: item.value }}
                    onClick={() => setBackground(item.value)}
                  />
                ))}
                <button
                  type="button"
                  className="swatch custom-swatch"
                  title="Pick custom color"
                  onClick={() => colorPickerInput.current?.click()}
                >
                  <Plus size={16} />
                </button>
                <input
                  ref={colorPickerInput}
                  type="color"
                  value={background}
                  hidden
                  onChange={(e) => setBackground(e.target.value)}
                />
              </div>

              <div className="stage-action-pills">
                <button
                  type="button"
                  className="share-pill primary"
                  onClick={handleShare}
                  disabled={actionFeedback === "working"}
                >
                  <Share2 size={16} />
                  <span>
                    {actionFeedback === "shared" ? "Shared!" : "Share"}
                  </span>
                </button>
                <button
                  type="button"
                  className="share-pill"
                  onClick={handleDownload}
                  disabled={actionFeedback === "working"}
                >
                  <Download size={16} />
                  <span>Save PNG</span>
                </button>
                <button
                  type="button"
                  className="share-pill"
                  onClick={handleCopyImage}
                  disabled={actionFeedback === "working"}
                >
                  {actionFeedback === "copied" ? (
                    <Check size={16} />
                  ) : (
                    <Copy size={16} />
                  )}
                  <span>
                    {actionFeedback === "copied" ? "Copied" : "Copy"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="preview-note">
            <Sparkles size={15} />
            <span>
              {actionFeedback === "error"
                ? "Export failed — try re-uploading the artwork or saving PNG."
                : "Tip: Search any song to load official artwork, palette colors, and clickable lyric lines."}
            </span>
          </div>
        </div>
      </section>

      <footer className="footer">
        <span>LYRICFRAME © 2026</span>
        <span>Inspired by YouTube Music &amp; Spotify Share Lyrics</span>
      </footer>
    </main>
  );
}

export default App;
