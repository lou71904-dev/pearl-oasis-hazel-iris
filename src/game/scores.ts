import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";

// Mode-7 boards + separate 3D Spike boards (spike-<theme>) so Spike times never mix with Mode-7.
const TRACKS = new Set([
  "highway", "olympus", "belt", "comet", "saturn", "io",
  "spike-highway", "spike-olympus", "spike-belt",
  "spike-station", "spike-io", "spike-europa", "spike-tranquility", "spike-valles",
  "spike-saturn", "spike-hyperlane", "spike-horizon", "spike-starbridge",
  "spike-ceres", "spike-comet", "spike-vesta",
]);
const MODES = new Set(["gp", "trial", "coins", "gp-cruise", "gp-rocket"]);

export type ScoreRow = {
  id: number;
  name: string;
  timeSec: number;
  coins: number;
};

function clean(d: { trackId: string; playMode: string; name?: string; time?: number; coins?: number }) {
  const trackId = TRACKS.has(d.trackId) ? d.trackId : "highway";
  const playMode = MODES.has(d.playMode) ? d.playMode : "gp";
  const raw = (d.name ?? "Dogelon").replace(/[^\w\s.\-]/g, "").trim().slice(0, 24);
  const name = !raw || /^you$/i.test(raw) || /^guest$/i.test(raw) ? "Dogelon" : raw;
  const time = Number.isFinite(d.time) ? Math.max(0, Math.min(900, d.time!)) : 0;
  const coins = Number.isFinite(d.coins) ? Math.max(0, Math.min(9999, Math.floor(d.coins!))) : 0;
  return { trackId, playMode, name, time, coins };
}

async function ensureScores() {
  const sql = await getSql();
  await sql.query(`
    create table if not exists rally_scores (
      id serial primary key,
      user_id text,
      name text not null,
      track_id text not null,
      play_mode text not null,
      time_sec real not null default 0,
      coins integer not null default 0,
      created_at timestamptz not null default now()
    )
  `);
  await sql.query(`create index if not exists rally_scores_board on rally_scores (track_id, play_mode, time_sec)`);
  await sql.query(`create index if not exists rally_scores_coins on rally_scores (track_id, play_mode, coins)`);
  return sql;
}

export const listScores = createServerFn({ method: "GET" })
  .validator((d: { trackId: string; playMode: string }) => clean(d))
  .handler(async ({ data }) => {
    const sql = await ensureScores();
    const rows =
      data.playMode === "coins"
        ? await sql<{ id: number; name: string; time_sec: number; coins: number }>`
            select id, name, time_sec, coins from rally_scores
            where track_id = ${data.trackId} and play_mode = ${data.playMode}
            order by coins desc, time_sec asc, id asc
            limit 12`
        : await sql<{ id: number; name: string; time_sec: number; coins: number }>`
            select id, name, time_sec, coins from rally_scores
            where track_id = ${data.trackId} and play_mode = ${data.playMode}
              and time_sec >= 8
            order by time_sec asc, id asc
            limit 12`;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      timeSec: Number(r.time_sec),
      coins: Number(r.coins),
    })) satisfies ScoreRow[];
  });

export const submitScore = createServerFn({ method: "POST" })
  .validator((d: { trackId: string; playMode: string; name: string; time: number; coins: number }) => clean(d))
  .handler(async ({ data }) => {
    const sql = await ensureScores();
    let userId: string | null = null;
    try {
      const { getSessionUser } = await import("@/lib/auth/verify.server");
      const u = await getSessionUser();
      userId = u?.id ?? null;
    } catch {
      userId = null;
    }
    if (data.playMode !== "coins" && data.time < 8) return { ok: false as const, error: "short" };
    try {
      await sql`
        insert into rally_scores (user_id, name, track_id, play_mode, time_sec, coins)
        values (${userId ?? ""}, ${data.name}, ${data.trackId}, ${data.playMode}, ${data.time}, ${data.coins})
      `;
      return { ok: true as const };
    } catch (e) {
      console.error("[scores] insert", e);
      return { ok: false as const, error: e instanceof Error ? e.message : "insert failed" };
    }
  });
