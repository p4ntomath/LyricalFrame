export type CardStyle = "ytm" | "spotify" | "minimal";

export type CardRatio = "auto" | "square" | "portrait" | "story";

export type ExportFrameMode = "framed" | "card";

export type LyricsInputMode = "edit" | "pick";

export interface PaletteColor {
  name: string;
  value: string;
}

export interface SongSearchResult {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  plainLyrics?: string;
}
