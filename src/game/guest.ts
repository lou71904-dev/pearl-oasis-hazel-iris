export const GUEST_NAME = "Guest";

export type GuestStats = {
  races: number;
  wins: number;
  coins: number;
};

export function guestName(raw?: string | null): string {
  const n = (raw ?? "").replace(/[^\w\s.\-]/g, "").trim().slice(0, 24);
  if (!n || /^you$/i.test(n) || /^guest$/i.test(n)) return "";
  return n;
}

export function loadGuestName(): string {
  try {
    return guestName(localStorage.getItem("drr-name"));
  } catch {
    return GUEST_NAME;
  }
}

export function saveGuestName(n: string): string {
  const v = guestName(n);
  try {
    localStorage.setItem("drr-name", v);
  } catch {
    /* ignore */
  }
  return v;
}

export function loadGuestStats(): GuestStats {
  try {
    const raw = localStorage.getItem("drr-guest-stats");
    if (!raw) return { races: 0, wins: 0, coins: 0 };
    const j = JSON.parse(raw) as Partial<GuestStats>;
    return {
      races: Number(j.races) || 0,
      wins: Number(j.wins) || 0,
      coins: Number(j.coins) || 0,
    };
  } catch {
    return { races: 0, wins: 0, coins: 0 };
  }
}

export function recordGuestFinish(place: number, coins: number): GuestStats {
  const s = loadGuestStats();
  s.races += 1;
  if (place === 1) s.wins += 1;
  s.coins += Math.max(0, Math.floor(coins));
  try {
    localStorage.setItem("drr-guest-stats", JSON.stringify(s));
  } catch {
    /* ignore */
  }
  return s;
}

export type SavedScore = {
  id: number;
  name: string;
  trackId: string;
  playMode: string;
  timeSec: number;
  coins: number;
};

function loadBoard(): SavedScore[] {
  try {
    localStorage.removeItem("drr-board-v1");
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem("drr-board-v2");
    if (!raw) return [];
    const j = JSON.parse(raw) as SavedScore[];
    if (!Array.isArray(j)) return [];
    return j.filter((r) => r && typeof r.name === "string").slice(0, 400);
  } catch {
    return [];
  }
}

function writeBoard(rows: SavedScore[]) {
  try {
    localStorage.setItem("drr-board-v2", JSON.stringify(rows.slice(0, 400)));
  } catch {
    /* ignore */
  }
}

export function addLocalScore(row: {
  name: string;
  trackId: string;
  playMode: string;
  timeSec: number;
  coins: number;
}): SavedScore {
  const rows = loadBoard();
  const saved: SavedScore = {
    id: Date.now() + Math.floor(Math.random() * 999),
    name: guestName(row.name) || "Dogelon",
    trackId: row.trackId,
    playMode: row.playMode,
    timeSec: row.timeSec,
    coins: row.coins,
  };
  rows.push(saved);
  writeBoard(rows);
  return saved;
}

export function listLocalScores(trackId: string, playMode: string): SavedScore[] {
  const rows = loadBoard().filter((r) => r.trackId === trackId && r.playMode === playMode);
  if (playMode === "coins") {
    return rows.sort((a, b) => b.coins - a.coins || a.timeSec - b.timeSec).slice(0, 12);
  }
  return rows
    .filter((r) => r.timeSec >= 8)
    .sort((a, b) => a.timeSec - b.timeSec)
    .slice(0, 12);
}

