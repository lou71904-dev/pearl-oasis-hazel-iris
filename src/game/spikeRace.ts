import type { ItemId } from "./types";
import type { LapTracker } from "./spikeTrack";
import { GLB_SHIP_NAMES, type GlbShipId } from "./spikeShips";

/**
 * Arcade HUD final pass — Spike race SESSION adapter (mode rules + results).
 *
 * Reads, never re-implements, the other lanes' race systems:
 *  - laps / countdown / splits / race clock → Track Mesh `LapTracker` (spikeTrack.ts)
 *  - rival progress (laps, unbounded)       → Drive Feel `RivalField` (spikeRivals.ts)
 *  - coins collected                        → Spike Art `PickupsHandle.getCoins()` (spikePickups.ts)
 *  - item slot (item / rolling / usesLeft)  → Item Juice `getItemSlot()` (spikeItems.ts)
 *
 * Adds only what no lane owns yet: per-mode rules (Grand Prix / Time Trial /
 * Coin Hunt), POS ordering incl. rival finish times, the Coin Hunt clock +
 * target, the Time Trial 3-boost kit, the FINISH hold, and the result table the
 * React results / leaderboard screens consume. No drive / boost / camera numbers.
 */

export type RaceMode = "gp" | "trial" | "coins";
export type RacePhase = "countdown" | "race" | "finished" | "done";

export type SlotView = { item: ItemId | null; rolling: boolean; rollingFace?: ItemId; usesLeft?: number };

export type RaceEvent =
  | { kind: "count"; n: number }
  | { kind: "go" }
  | { kind: "lap"; lap: number; final: boolean; split: number }
  | { kind: "finish"; place: number }
  | { kind: "timeup" }
  | { kind: "target" }
  | { kind: "coin"; coins: number };

export type RaceRacerRow = {
  id: string;
  name: string;
  place: number;
  time: number;
  coins: number;
  isPlayer: boolean;
  finished: boolean;
};

export type RaceSnap = {
  mode: RaceMode;
  phase: RacePhase;
  showPos: boolean;
  place: number;
  field: number;
  lap: number;
  laps: number;
  time: number;
  timeLeft: number;
  lapSplits: number[];
  bestLap: number | null;
  coins: number;
  coinTarget: number;
  item: ItemId | null;
  rolling: boolean;
  rollingFace: ItemId | null;
  usesLeft: number;
  // [arcade-hud r7b] rival ids directly ahead of / behind the player (HUD ladder portraits)
  aheadId?: string | null;
  behindId?: string | null;
};

export type RaceResultCore = {
  time: number;
  lapSplits: number[];
  bestLap: number | null;
  place: number;
  field: number;
  coins: number;
  coinTarget: number;
  targetHit: boolean;
  racers: RaceRacerRow[];
};

export const RACE_KNOBS = {
  FINISH_HOLD_S: 2.8, // FINISH / TIME UP slam visible before results take over
  COIN_HUNT_S: 45,
  COIN_TARGET: 25, // fallback only; spike3d derives the real target from the path (coinTargetFor)
  TT_BOOSTS: 3, // MK-style Time Trial kit (three Rocket Boosts via Item Juice giveItem)
} as const;

export const rivalName = (id: string) =>
  id in GLB_SHIP_NAMES ? GLB_SHIP_NAMES[id as GlbShipId] : id.replace(/^\w/, (c) => c.toUpperCase());

export type SpikeRace = ReturnType<typeof createSpikeRace>;

export function createSpikeRace(cfg: {
  mode: RaceMode;
  trackLength: number;
  lap: LapTracker;
  rivals: () => { id: string; progress: number; index?: number }[];
  coins: () => number;
  /** Coin Hunt: coins each rival has actually collected, indexed like getRivalStates(). */
  rivalCoins?: () => number[];
  slot: () => SlotView;
  giveItem: (id: ItemId) => void;
  /** Drive Feel's live race position (spikeRivals getRacePositions). Used while racing when present. */
  position?: () => { position: number; total: number } | null;
  /** Coin Hunt target (derive with coinTargetFor so it follows the track length). */
  coinTarget?: number;
  playerName: string;
  /** Online: a shared clock (seconds since GO), finish times other machines report, and ours for them. */
  online?: { clock: () => number; isNet: (id: string) => boolean; finish: (id: string) => number | undefined; onCross: (id: string, time: number) => void; name: (id: string) => string | undefined };
  onEvent: (e: RaceEvent) => void;
}) {
  const K = RACE_KNOBS;
  const mode = cfg.mode;
  const lap = cfg.lap;
  const laps = lap.totalLaps;
  const L = Math.max(1, cfg.trackLength);
  const coinTarget = Math.max(1, Math.round(cfg.coinTarget ?? K.COIN_TARGET));

  let phase: RacePhase = "countdown";
  let finishHold = 0;
  let playerTime = 0;
  let placeNow = 1;
  let targetHit = false;
  let lastCoins = 0;
  let ttLeft = mode === "trial" ? K.TT_BOOSTS : 0;
  let ttHadItem = false;
  let result: RaceResultCore | null = null;
  const rivalFinish = new Map<string, number>();
  // [arcade-hud r2c] Own race clock + per-step history so every racer gets its OWN crossing time.
  // Track Mesh's clock stops at the player's finish, which is why rivals crossing on/after that
  // frame used to inherit the player's exact time. Crossings are interpolated inside the step from
  // progress before/after the line; unfinished rivals get an MK-style estimate (~) that is replaced
  // by the real crossing while the results are still live.
  let prevT = 0; // race clock at the end of the previous update
  let prevPlayerProg = 0;
  const prevRivalProg = new Map<string, number>();
  const paceHist = new Map<string, { t: number; p: number }[]>();
  let finishFrameT = 0; // race clock of the step the player crossed in
  let postT = 0; // race-clock seconds since that step (clock keeps running after Track Mesh's stops)
  let skipDtOnce = false;
  const raceNow = () => cfg.online && phase !== "countdown" ? cfg.online.clock() : (phase === "finished" || phase === "done" ? finishFrameT + postT : lap.totalTime);
  /** Sub-step crossing time of the `laps` line, from progress before (pp) and after (p) the step. */
  const crossAt = (pp: number, p: number, t0: number, t1: number) => {
    const f = p > pp && pp < laps ? Math.min(1, Math.max(0, (laps - pp) / (p - pp))) : 1;
    return t0 + (t1 - t0) * f;
  };
  const recordCrossings = (tNow: number) => {
    if (mode === "coins") return;
    for (const r of cfg.rivals()) {
      if (rivalFinish.has(r.id)) continue;
      if (cfg.online) {
        const told = cfg.online.finish(r.id);
        if (told != null) { rivalFinish.set(r.id, told); continue; }
        if (cfg.online.isNet(r.id)) continue;
      }
      if (r.progress < laps) continue;
      rivalFinish.set(r.id, crossAt(prevRivalProg.get(r.id) ?? r.progress, r.progress, prevT, tNow));
      cfg.online?.onCross(r.id, rivalFinish.get(r.id)!);
    }
  };
  const notePositions = (tNow: number) => {
    for (const r of cfg.rivals()) {
      prevRivalProg.set(r.id, r.progress);
      let h = paceHist.get(r.id);
      if (!h) paceHist.set(r.id, (h = []));
      h.push({ t: tNow, p: r.progress });
      while (h.length > 2 && tNow - h[0]!.t > 2.5) h.shift();
    }
    prevPlayerProg = lap.progress;
    prevT = tNow;
  };
  /** MK-style estimate: elapsed + remaining distance / recent speed (last ~2.5 s), avg-pace fallback. */
  const estimateFinish = (id: string, progress: number, tNow: number) => {
    const h = paceHist.get(id);
    let v = 0;
    if (h && h.length >= 2 && h[h.length - 1]!.t - h[0]!.t > 0.25) v = ((h[h.length - 1]!.p - h[0]!.p) * L) / (h[h.length - 1]!.t - h[0]!.t);
    if (!(v > 1)) v = (progress * L) / Math.max(0.5, tNow);
    v = Math.max(6, v);
    return tNow + (Math.max(0, laps - progress) * L) / v;
  };

  const clock = () => lap.totalTime;
  // [qa-gate 2026-10-04] Coin counts freeze at the finish / TIME UP. The ship coasts through the
  // FINISH hold and pickups keep colliding, so results used to show more coins than the HUD at the line.
  let frozenCoins: number | null = null;
  let frozenRivalCoins: number[] | null = null;
  const coins = () => frozenCoins ?? Math.max(0, cfg.coins());

  const standings = (): RaceRacerRow[] => {
    const done = phase === "finished" || phase === "done";
    const rc = frozenRivalCoins ?? cfg.rivalCoins?.() ?? [];
    const rows = [
      {
        id: "player",
        name: cfg.playerName,
        time: done ? playerTime : raceNow(),
        coins: coins(),
        isPlayer: true,
        finished: mode !== "coins" && done,
        prog: lap.progress,
        ft: mode !== "coins" && done ? playerTime : Infinity,
      },
      ...cfg.rivals().map((r, i) => {
        const ft = rivalFinish.get(r.id);
        const idx = r.index ?? i;
        return {
          id: r.id,
          name: cfg.online?.name(r.id) ?? rivalName(r.id),
          time: ft ?? raceNow(),
          coins: mode === "coins" ? (rc[idx] ?? 0) : 0,
          isPlayer: false,
          finished: ft != null,
          prog: r.progress,
          ft: ft ?? Infinity,
        };
      }),
    ];
    if (mode === "coins") rows.sort((a, b) => b.coins - a.coins || b.prog - a.prog);
    else rows.sort((a, b) => a.ft - b.ft || b.prog - a.prog);
    return rows.map((r, i) => ({
      id: r.id,
      name: r.name,
      place: i + 1,
      time: r.time,
      coins: r.coins,
      isPlayer: r.isPlayer,
      finished: r.finished,
    }));
  };

  // [arcade-hud r3] H1: live place before GO — Drive Feel's getRacePositions when present (same basis
  // as racing), else our own standings (progress order; Coin Hunt: coins then progress).
  const gridPlace = () => {
    if (mode !== "coins") {
      const live = cfg.position?.();
      if (live && live.position > 0) return live.position;
    }
    return standings().find((r) => r.isPlayer)?.place ?? 1;
  };

  const beginFinish = () => {
    if (phase === "finished" || phase === "done") return;
    // [arcade-hud r2c] Called from Track Mesh's finish event, i.e. inside this step and before
    // race.update(): rivals have already moved this step, so record their crossings first.
    const tNow = cfg.online ? cfg.online.clock() : lap.totalTime;
    // [arcade-hud r3] H3 coin freeze fix: GP / Time Trial coins stay LIVE through the line and the
    // FINISH hold. This event fires from spikeTrack.update, i.e. BEFORE pickups.update in the same
    // step, so freezing here dropped the coin taken on the crossing step and then left the counter
    // stuck while the coasting ship kept collecting. They freeze when the results are built
    // (buildResult), so the results card equals the last HUD value. Coin Hunt keeps its TIME UP freeze
    // (timed rule; that call runs after pickups.update, so the last coin counts).
    if (mode === "coins") {
      frozenCoins = coins();
      frozenRivalCoins = cfg.rivalCoins?.() ?? null;
    }
    if (mode !== "coins") recordCrossings(tNow);
    playerTime = mode === "coins" ? K.COIN_HUNT_S : crossAt(prevPlayerProg, lap.progress, prevT, tNow);
    cfg.online?.onCross("player", playerTime);
    finishFrameT = tNow;
    postT = 0;
    skipDtOnce = mode !== "coins"; // this step's dt is already inside lap.totalTime
    notePositions(tNow);
    phase = "finished";
    finishHold = 0;
    placeNow = standings().find((r) => r.isPlayer)?.place ?? 1;
    if (mode === "coins") cfg.onEvent({ kind: "timeup" });
    else cfg.onEvent({ kind: "finish", place: placeNow });
  };

  const unsubs: (() => void)[] = [
    lap.on("countdown", (e) => cfg.onEvent({ kind: "count", n: e.value })),
    lap.on("go", () => {
      phase = "race";
      cfg.onEvent({ kind: "go" });
    }),
    lap.on("lap", (e) => {
      if (mode === "coins" || e.lap >= e.totalLaps) return;
      const next = e.lap + 1;
      cfg.onEvent({ kind: "lap", lap: next, final: next === e.totalLaps, split: e.lapTime });
    }),
    lap.on("finish", () => {
      if (mode !== "coins") beginFinish();
    }),
  ];

  // [arcade-hud r2c] unfinished rivals → estimate (row.finished stays false → "~" in the UI).
  const estimateRows = (rows: RaceRacerRow[]) => {
    const tNow = raceNow();
    const rivals = cfg.rivals();
    for (const row of rows) {
      if (row.isPlayer) continue;
      const ft = rivalFinish.get(row.id);
      if (ft != null) {
        row.time = ft;
        row.finished = true;
        continue;
      }
      const r = rivals.find((x) => x.id === row.id);
      if (r) row.time = estimateFinish(r.id, r.progress, tNow);
    }
  };
  const sortByTime = (rows: RaceRacerRow[]) => {
    rows.sort((a, b) => a.time - b.time || Number(b.isPlayer) - Number(a.isPlayer));
    rows.forEach((r, i) => (r.place = i + 1));
  };
  /** After results are out: swap estimates for real crossings in place (same array the UI holds). */
  const refreshLive = () => {
    if (!result || mode === "coins") return;
    let changed = false;
    for (const row of result.racers) {
      if (row.isPlayer || row.finished) continue;
      const ft = rivalFinish.get(row.id);
      if (ft == null) continue;
      row.time = ft;
      row.finished = true;
      changed = true;
    }
    if (!changed) return;
    sortByTime(result.racers);
    result.place = result.racers.find((r) => r.isPlayer)?.place ?? result.place;
  };

  const buildResult = (): RaceResultCore => {
    if (frozenCoins == null) frozenCoins = coins(); // [arcade-hud r3] GP/TT: freeze at results, not at the line
    const rows = standings();
    if (mode === "coins") {
      for (const r of rows) r.time = K.COIN_HUNT_S;
    } else {
      estimateRows(rows);
      sortByTime(rows);
    }
    const splits = lap.lapTimes;
    // [arcade-hud r2c] total is the sub-step crossing; keep the splits summing to it.
    if (mode !== "coins" && splits.length) {
      const before = splits.slice(0, -1).reduce((a, b) => a + b, 0);
      splits[splits.length - 1] = Math.max(0, playerTime - before);
    }
    return {
      time: playerTime,
      lapSplits: mode === "coins" ? [] : splits,
      bestLap: mode === "coins" || !splits.length ? null : Math.min(...splits),
      place: rows.find((r) => r.isPlayer)?.place ?? 1,
      field: rows.length,
      coins: coins(),
      coinTarget: mode === "coins" ? coinTarget : 0,
      targetHit,
      racers: rows,
    };
  };

  const update = (dt: number) => {
    if (lap.raceState === "racing" && phase === "countdown") phase = "race";
    // [arcade-hud r2c] race clock keeps running after the player's finish (Track Mesh's stops).
    if (phase === "finished" || phase === "done") {
      if (skipDtOnce) skipDtOnce = false;
      else postT += dt;
    }
    const t = raceNow();

    if (phase !== "countdown") {
      recordCrossings(t);
      notePositions(t);
      if (phase === "done") refreshLive();
    }

    const c = coins();
    if (c > lastCoins && (phase === "race" || (phase === "finished" && mode !== "coins"))) { // [arcade-hud r3] pop through the FINISH hold
      cfg.onEvent({ kind: "coin", coins: c });
      if (mode === "coins" && !targetHit && c >= coinTarget) {
        targetHit = true;
        cfg.onEvent({ kind: "target" });
      }
    }
    lastCoins = c;

    // Time Trial kit: hand the next Rocket Boost to Item Juice once the last one is spent.
    if (mode === "trial" && phase === "race") {
      const s = cfg.slot();
      if (s.item) ttHadItem = true;
      if (!s.item && !s.rolling && ttLeft > 0 && (ttHadItem || ttLeft === K.TT_BOOSTS)) {
        ttLeft -= 1;
        ttHadItem = false;
        cfg.giveItem("boost");
      }
    }

    if (phase === "race") {
      if (mode === "coins") {
        if (t >= K.COIN_HUNT_S) beginFinish();
        else placeNow = standings().find((r) => r.isPlayer)?.place ?? 1;
      } else {
        const live = cfg.position?.();
        placeNow = live && live.position > 0 ? live.position : (standings().find((r) => r.isPlayer)?.place ?? 1);
      }
    } else if (phase === "countdown") {
      // [arcade-hud r3] H1: READY / countdown shows the real grid place (pole, with the
      // field queued behind the line). Read-only: the player is not moved.
      placeNow = gridPlace();
    } else if (phase === "finished") {
      finishHold += dt;
      if (finishHold >= K.FINISH_HOLD_S) {
        result = buildResult();
        phase = "done";
      }
    }
  };

  const snap = (): RaceSnap => {
    const s = cfg.slot();
    const fieldN = cfg.rivals().length + 1;
    return {
      mode,
      phase,
      // Coin Hunt place is coin count (rivals collect through spikePickups). Trial has no field.
      showPos: mode === "gp" || mode === "coins",
      place: placeNow,
      field: fieldN,
      lap: lap.lap,
      laps,
      time: phase === "finished" || phase === "done" ? playerTime : clock(),
      timeLeft: Math.max(0, K.COIN_HUNT_S - clock()),
      lapSplits: lap.lapTimes,
      bestLap: lap.bestLap,
      coins: coins(),
      coinTarget: mode === "coins" ? coinTarget : 0,
      item: s.item,
      rolling: s.rolling,
      rollingFace: s.rollingFace ?? null,
      usesLeft: mode === "trial" && s.item === "boost" ? ttLeft + 1 : (s.usesLeft ?? (s.item ? 1 : 0)),
      // [arcade-hud r7b] neighbours by the displayed place (rivals in standings order, player removed)
      ...(() => {
        if (mode === "trial") return { aheadId: null, behindId: null };
        const others = standings().filter((r) => !r.isPlayer);
        return { aheadId: others[placeNow - 2]?.id ?? null, behindId: others[placeNow - 1]?.id ?? null };
      })(),
    };
  };

  return {
    mode,
    laps,
    get phase() {
      return phase;
    },
    /** Coin Hunt time-up / post-finish: host should hold drive input. */
    locked: () => phase === "finished" || phase === "done",
    update,
    snap,
    result: () => result,
    dispose: () => unsubs.forEach((u) => u()),
  };
}

/**
 * Coin Hunt target from the track itself (no fixed-length assumption): laps a clean
 * run covers in the session, capped by coin respawn, x coins per lap, x a difficulty share.
 * ~104 m loop -> ~92; 760 m course with its 60-coin layout -> ~26 ([arcade-hud r2] coinsPerLap now passed from the real layout).
 */
export function coinTargetFor(o: { trackLength: number; refSpeed: number; coinsPerLap: number; coinRespawnS?: number }) {
  const laps = (RACE_KNOBS.COIN_HUNT_S * o.refSpeed) / Math.max(1, o.trackLength);
  const reachable = Math.min(laps, 1 + RACE_KNOBS.COIN_HUNT_S / (o.coinRespawnS ?? 8));
  return Math.round(Math.min(120, Math.max(20, 0.35 * o.coinsPerLap * reachable)));
}
