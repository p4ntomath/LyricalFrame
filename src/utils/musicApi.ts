import type { SongSearchResult } from "../types";

export function cleanYouTubeTitle(title: string): string {
  return title
    .replace(
      /\s*[([](?:official\s*)?(?:video|audio|music\s*video|lyric\s*video|visualizer|4k(?:\s*remaster)?)[)\]]/gi,
      ""
    )
    .replace(
      /\s*[-–|]\s*(?:official\s*)?(?:video|audio|music\s*video|lyric\s*video|visualizer).*$/gi,
      ""
    )
    .replace(/\s*\((?:official\s*)?(?:4k\s*)?(?:remaster(?:ed)?|hd)\)\s*$/gi, "")
    .trim();
}

export function splitArtistAndTitle(
  rawTitle: string,
  fallbackAuthor?: string
): { song: string; artist: string } {
  const cleaned = cleanYouTubeTitle(rawTitle);
  const separators = [" - ", " – ", " — "];

  for (const sep of separators) {
    const idx = cleaned.indexOf(sep);
    if (idx > 0 && idx < cleaned.length - sep.length) {
      const left = cleaned.slice(0, idx).trim();
      const right = cleaned.slice(idx + sep.length).trim();
      if (left && right) {
        return { artist: left, song: right };
      }
    }
  }

  const author = (fallbackAuthor || "")
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/VEVO$/i, "")
    .trim();

  return {
    song: cleaned || "Untitled Song",
    artist: author || "Unknown Artist",
  };
}

export function getYouTubeVideoId(link: string): string | null {
  try {
    const url = new URL(link.trim());
    if (url.hostname.includes("youtu.be")) {
      return url.pathname.slice(1).split("/")[0] || null;
    }
    if (url.hostname.includes("youtube.com")) {
      const watchId = url.searchParams.get("v");
      if (watchId) return watchId;
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") {
        return parts[1] || null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function fetchImageAsBlobUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function fetchYouTubeTrack(link: string): Promise<{
  song: string;
  artist: string;
  coverUrl: string | null;
}> {
  const videoId = getYouTubeVideoId(link);
  if (!videoId) {
    throw new Error("Invalid YouTube or YouTube Music link");
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const response = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`
  );

  if (!response.ok) {
    throw new Error("Unable to load this YouTube link");
  }

  const data = (await response.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };

  const parsed = splitArtistAndTitle(data.title || "", data.author_name);

  const candidates = [
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${videoId}/sddefault.jpg`,
    data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  ];

  let coverUrl: string | null = null;
  for (const candidate of candidates) {
    coverUrl = await fetchImageAsBlobUrl(candidate);
    if (coverUrl) break;
  }

  return {
    song: parsed.song,
    artist: parsed.artist,
    coverUrl,
  };
}

interface ItunesTrack {
  trackId: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
}

interface LrcLibRecord {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  plainLyrics?: string;
  syncedLyrics?: string;
}

function stripLrcTimestamps(synced: string): string {
  return synced
    .split("\n")
    .map((line) => line.replace(/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/g, "").trim())
    .filter(Boolean)
    .join("\n");
}

export async function fetchLyricsForTrack(
  song: string,
  artist: string
): Promise<string | null> {
  const q = `${song} ${artist}`.trim();
  if (!q) return null;

  try {
    const res = await fetch(
      `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`
    );
    if (!res.ok) return null;
    const records = (await res.json()) as LrcLibRecord[];
    const match = records.find((r) => r.plainLyrics || r.syncedLyrics);
    if (!match) return null;
    return (
      match.plainLyrics?.trim() ||
      (match.syncedLyrics ? stripLrcTimestamps(match.syncedLyrics) : null)
    );
  } catch {
    return null;
  }
}

export async function searchSongsAndLyrics(
  query: string
): Promise<SongSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const [itunesRes, lrcRes] = await Promise.allSettled([
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(
        trimmed
      )}&entity=song&limit=6`
    ),
    fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(trimmed)}`),
  ]);

  let itunesTracks: ItunesTrack[] = [];
  if (itunesRes.status === "fulfilled" && itunesRes.value.ok) {
    const json = (await itunesRes.value.json()) as { results?: ItunesTrack[] };
    itunesTracks = json.results || [];
  }

  let lrcRecords: LrcLibRecord[] = [];
  if (lrcRes.status === "fulfilled" && lrcRes.value.ok) {
    lrcRecords = (await lrcRes.value.json()) as LrcLibRecord[];
  }

  const findMatchingLyrics = (title: string, artist: string): string | undefined => {
    const normTitle = title.toLowerCase();
    const normArtist = artist.toLowerCase();
    const match =
      lrcRecords.find(
        (r) =>
          (r.plainLyrics || r.syncedLyrics) &&
          r.trackName?.toLowerCase().includes(normTitle.slice(0, 12)) &&
          r.artistName?.toLowerCase().includes(normArtist.split(" ")[0])
      ) ||
      lrcRecords.find((r) => Boolean(r.plainLyrics || r.syncedLyrics));

    if (!match) return undefined;
    return (
      match.plainLyrics?.trim() ||
      (match.syncedLyrics ? stripLrcTimestamps(match.syncedLyrics) : undefined)
    );
  };

  if (itunesTracks.length > 0) {
    return itunesTracks.map((track) => {
      const title = track.trackName || "Untitled Song";
      const artist = track.artistName || "Unknown Artist";
      return {
        id: `itunes-${track.trackId}`,
        title,
        artist,
        album: track.collectionName,
        artworkUrl: track.artworkUrl100
          ? track.artworkUrl100.replace("100x100bb", "600x600bb")
          : undefined,
        plainLyrics: findMatchingLyrics(title, artist),
      };
    });
  }

  return lrcRecords
    .filter((r) => r.trackName && (r.plainLyrics || r.syncedLyrics))
    .slice(0, 6)
    .map((r) => ({
      id: `lrc-${r.id}`,
      title: r.trackName || "Untitled Song",
      artist: r.artistName || "Unknown Artist",
      album: r.albumName,
      plainLyrics:
        r.plainLyrics?.trim() ||
        (r.syncedLyrics ? stripLrcTimestamps(r.syncedLyrics) : undefined),
    }));
}
