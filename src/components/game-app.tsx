// @ts-nocheck
import { dailyChallenge, dailyState } from "@/game/spikeGhost";
import { useEffect, useRef, useState } from "react";
import { jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
const _jsxDEV = (type, props, key) => _jsx(type, props, key);
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { createRally } from "@/game/rally";
import { startSpike3d } from "@/game/spike3d";
import * as Sfx from "@/game/audio";
import { mountFrontMenu } from "@/game/front/menu";
import { pickedRacer } from "@/game/front/roster";
import { speedClass } from "@/game/spikeClass";
/** Each speed class has its own Grand Prix board. */
const boardMode = (mode) => mode === "gp" && speedClass() !== "rally" ? `gp-${speedClass()}` : mode;
import { ITEM_LABEL, TRACKS } from "@/game/types";
import { useP2PRoom } from "@/lib/multiplayer/use-p2p-room";
import { listScores, submitScore } from "@/game/scores";
import { addLocalScore, guestName, listLocalScores, loadGuestName, loadGuestStats, recordGuestFinish, saveGuestName } from "@/game/guest";

const _jsxFileName = "/workspace/src/components/game-app.tsx";
// [ui-designer shippreview] menu = exactly the 9 Meshy ships (Jelly/Crab/Moth/Cactus removed).
const SHIPS = [
	{
		id: "dogelon",
		name: "Dogelon",
		src: "/sprites/menu/ship-dogelon.png?v=4",
		color: "#e24b3a"
	},
	{
		id: "elon",
		name: "Steel",
		src: "/sprites/menu/ship-elon.png?v=4",
		color: "#c9a227"
	},
	{
		id: "saylor",
		name: "Vault",
		src: "/sprites/menu/ship-saylor.png?v=4",
		color: "#e07a28"
	},
	{
		id: "vitalik",
		name: "Crystal",
		src: "/sprites/menu/ship-vitalik.png?v=4",
		color: "#7b6cff"
	},
	{
		id: "cz",
		name: "Stinger",
		src: "/sprites/menu/ship-cz.png?v=4",
		color: "#f0b90b"
	},
	{
		id: "coinbase",
		name: "Bubble",
		src: "/sprites/menu/ship-coinbase.png?v=4",
		color: "#1652f0"
	},
	{
		id: "kraken",
		name: "Deep",
		src: "/sprites/menu/ship-kraken.png?v=4",
		color: "#7132f5"
	},
	{
		id: "robinhood",
		name: "Arrow",
		src: "/sprites/menu/ship-robinhood.png?v=4",
		color: "#00c805"
	},
	{
		id: "cryptocom",
		name: "Admiral",
		src: "/sprites/menu/ship-cryptocom.png?v=4",
		color: "#1199fa"
	}
];
const CLASSIC_SPRITE_IDS = new Set([
	"dogelon",
	"elon",
	"saylor",
	"vitalik"
]);
const classicSprite = (id) => CLASSIC_SPRITE_IDS.has(id) ? id : "dogelon";
const PACK = SHIPS;
function ItemIcon({ item }) {
	const src = {
		magnet: "/sprites/item-magnet.png?v=1",
		laser: "/sprites/item-laser.png?v=1",
		bone: "/sprites/item-bone.png?v=1",
		bark: "/sprites/item-bark.png?v=1"
	};
	const url = src[item];
	if (!url) return null;
	return /* @__PURE__ */ _jsxDEV("img", {
		src: url,
		alt: "",
		className: "h-10 w-auto max-w-[4.5rem] object-contain"
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 37,
		columnNumber: 10
	}, this);
}
function loadSprite() {
	try {
		const s = localStorage.getItem("drr-sprite");
		if (s && SHIPS.some((x) => x.id === s)) return s;
	} catch {}
	return "dogelon";
}
const EMPTY = {
	mode: "title",
	place: 8,
	lap: 1,
	laps: 3,
	time: 0,
	best: null,
	coins: 0,
	item: null,
	spinning: false,
	itemLeft: 0,
	speed: 0,
	maxSpeed: 1,
	surface: "normal",
	announcement: "",
	muted: false,
	drifting: false,
	barked: false,
	results: [],
	playerName: "Dogelon",
	aim: "fwd",
	trackId: "highway",
	trackName: "Space Highway",
	playMode: "gp",
	coinsTotal: 0,
	itemsOn: true,
	rocksOn: true,
	difficulty: "normal",
	timeLeft: 0,
	online: false,
	hyper: false,
	hyperHave: 0,
	hyperNeed: 169,
	cupRound: 0,
	cupTotal: 3,
	cupPts: 0,
	cupDone: false,
	finished: false,
	burst: "",
	order: []
};
function fmt(t) {
	const m = Math.floor(t / 60);
	const s = t - m * 60;
	return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
// [arcade-hud r2c] Two racers whose times round to the same hundredth get thousandths, so a same-frame finish never reads as a copied time.
function fmtStand(t, all) {
	const twin = all.some((o) => o.time !== t && fmt(o.time) === fmt(t));
	if (!twin) return fmt(t);
	const m = Math.floor(t / 60);
	return `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}`;
}
function showName(n, fallback = "Dogelon") {
	const s = (n ?? "").replace(/[^\w\s.\-]/g, "").trim();
	if (!s || /^guest$/i.test(s) || /^you$/i.test(s) || /^p-/.test(s) || /^rival$/i.test(s)) return fallback;
	return s;
}
function mergeBoard(trackId, playMode, remote) {
	const local = listLocalScores(trackId, playMode).map((r) => ({
		id: r.id,
		name: showName(r.name),
		timeSec: r.timeSec,
		coins: r.coins
	}));
	const seen = new Set();
	const out = [];
	for (const row of [...local, ...remote]) {
		const named = {
			...row,
			name: showName(row.name)
		};
		const k = `${named.name}|${named.timeSec.toFixed(2)}|${named.coins}`;
		if (seen.has(k)) continue;
		seen.add(k);
		out.push(named);
	}
	if (playMode === "coins") out.sort((a, b) => b.coins - a.coins || a.timeSec - b.timeSec);
	else out.sort((a, b) => a.timeSec - b.timeSec);
	return out.slice(0, 12);
}
function ordinal(n) {
	if (n === 1) return "1st";
	if (n === 2) return "2nd";
	if (n === 3) return "3rd";
	return `${n}th`;
}
const MODE_LABEL = {
	gp: "Grand Prix",
	trial: "Time Trial",
	coins: "Coin Hunt"
};
const MODE_CAPTION = {
	gp: "3-race cup · points",
	trial: "Solo · beat the clock",
	coins: "Timed · grab coins"
};
/** Course names. */
const SPIKE_THEME_NAME = {
	comet: "Comet",
	saturn: "Saturn",
	io: "Io",
	station: "Station",
	europa: "Europa",
	starbridge: "Starbridge",
	valles: "Valles",
	tranquility: "Tranquility",
	ceres: "Ceres",
	hyperlane: "Hyperlane",
	vesta: "Vesta",
	horizon: "Horizon",
	highway: "Highway",
	olympus: "Olympus",
	belt: "Neon Belt"
};
/** Four cups, three courses each. */
/** Title, racer and track screens. They keep their own state, so React only mounts them. */
function FrontScreens({ blocked, screen, pick, ai, links, onAi, onRacer, onRace }) {
	const host = useRef(null);
	const live = useRef({});
	live.current = { links, onAi, onRacer, onRace };
	useEffect(() => {
		const m = mountFrontMenu(host.current, {
			screen, ai, pick,
			modes: ["gp", "trial", "coins"],
			onAi: (v) => live.current.onAi(v),
			onRacer: (v) => live.current.onRacer(v),
			onRace: (v) => live.current.onRace(v),
			links: links.map((l, i) => ({ label: l.label, onClick: () => live.current.links[i].onClick() }))
		});
		return m.dispose;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return <div ref={host} className="absolute inset-0 z-30" inert={blocked} />;
}
const SPIKE_CUPS = [
	{
		id: "rocket",
		name: "Rocket",
		tracks: ["station", "europa", "tranquility"]
	},
	{
		id: "comet",
		name: "Comet",
		tracks: ["comet", "valles", "io"]
	},
	{
		id: "ring",
		name: "Ring",
		tracks: ["saturn", "starbridge", "hyperlane"]
	},
	{
		id: "singularity",
		name: "Singularity",
		tracks: ["ceres", "horizon", "vesta"]
	}
];
const SPIKE_PICKS = [
	"station",
	"io",
	"europa",
	"tranquility",
	"valles",
	"saturn",
	"hyperlane",
	"horizon",
	"starbridge",
	"ceres",
	"comet",
	"vesta"
];
/** Cup points by finishing place (9-racer field: player + 8 rivals). Every finisher scores. */
const CUP_POINTS = [
	15,
	12,
	10,
	9,
	8,
	7,
	6,
	5,
	1
];
const spikeTrackKey = (theme) => `spike-${theme}`;
// [arcade-hud r2] AI difficulty persisted like drr-view; shared with the Mode-7 "AI x" chip.
const AI_LEVELS = [
	{
		id: "easy",
		label: "Easy"
	},
	{
		id: "normal",
		label: "Med"
	},
	{
		id: "hard",
		label: "Hard"
	}
];
function loadAi() {
	try {
		const v = localStorage.getItem("drr-ai");
		return v === "easy" || v === "hard" ? v : "normal";
	} catch {
		return "normal";
	}
}
function loadView() {
	try {
		return localStorage.getItem("drr-view") === "classic" ? "classic" : "spike";
	} catch {
		return "spike";
	}
}
/** Display-layer remap for Mode-7 slam popups (does not touch rally timing). */
function mapAnnouncement(raw) {
	const s = raw.trim();
	if (!s) return {
		text: "",
		variant: "default"
	};
	const lower = s.toLowerCase();
	if (lower === "boost") return {
		text: "BOOST",
		variant: "boost"
	};
	if (lower === "turbo") return {
		text: "DRIFT TURBO",
		variant: "turbo"
	};
	if (lower === "mini-turbo") return {
		text: "MINI TURBO",
		variant: "mini"
	};
	if (lower === "hyper") return {
		text: "HYPERSPEED",
		variant: "hyper"
	};
	if (lower === "shield") return {
		text: "SHIELD",
		variant: "shield"
	};
	if (lower === "shield broke") return {
		text: "SHIELD BROKE",
		variant: "shield"
	};
	if (lower === "finish") return {
		text: "FINISH",
		variant: "finish"
	};
	if (lower === "go") return {
		text: "GO",
		variant: "go"
	};
	if (/^lap\s+\d+/i.test(s)) return {
		text: s.toUpperCase(),
		variant: "lap"
	};
	return {
		text: s.toUpperCase(),
		variant: "default"
	};
}
function ItemFace({ item, spinning, compact, left }) {
	if (spinning) return /* @__PURE__ */ _jsxDEV("p", {
		className: "text-sm font-medium",
		children: "..."
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 233,
		columnNumber: 24
	}, this);
	if (!item) return /* @__PURE__ */ _jsxDEV("p", {
		className: "text-sm font-medium",
		children: compact ? "Item" : "—"
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 234,
		columnNumber: 21
	}, this);
	const hasIcon = item === "magnet" || item === "laser" || item === "bone" || item === "bark";
	if (hasIcon) {
		return /* @__PURE__ */ _jsxDEV("div", {
			className: "flex flex-col items-center gap-0.5",
			children: [/* @__PURE__ */ _jsxDEV(ItemIcon, { item }, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 239,
				columnNumber: 9
			}, this), /* @__PURE__ */ _jsxDEV("p", {
				className: "text-[10px] font-medium tracking-wide uppercase",
				children: [
					ITEM_LABEL[item],
					item === "laser" && left != null && left > 0 ? ` ×${left}` : "",
					item === "bone" && left != null && left > 0 ? ` ×${left}` : ""
				]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 240,
				columnNumber: 9
			}, this)]
		}, void 0, true, {
			fileName: _jsxFileName,
			lineNumber: 238,
			columnNumber: 7
		}, this);
	}
	return /* @__PURE__ */ _jsxDEV("p", {
		className: "text-sm font-medium",
		children: ITEM_LABEL[item]
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 248,
		columnNumber: 10
	}, this);
}
export function GameApp() {
	const canvasRef = useRef(null);
	const gameRef = useRef(null);
	const [ui, setUi] = useState(EMPTY);
	const [lobby, setLobby] = useState(false);
	const [mpOn, setMpOn] = useState(false);
	const [mpCode, setMpCode] = useState("rally");
	const netFire = useRef(null);
	const rotateWhy = useRef("solo");
	const [board, setBoard] = useState(false);
	const [rows, setRows] = useState([]);
	const posted = useRef(false);
	const [racerName, setRacerName] = useState(loadGuestName);
	const [shipId, setShipId] = useState(loadSprite);
	const [peerPicks, setPeerPicks] = useState({});
	const [guestStats, setGuestStats] = useState(loadGuestStats);
	const [menuOpen, setMenuOpen] = useState(false);
	const [frontScreen, setFrontScreen] = useState("title");
	const frontPick = useRef({});
	const [spikeRun, setSpikeRun] = useState(null);
	const spike3d = spikeRun !== null;
	const [spikeFinish, setSpikeFinish] = useState(null);
	const [spikeBoardOpen, setSpikeBoardOpen] = useState(false);
	const [spikeBoardSel, setSpikeBoardSel] = useState({
		mode: "gp",
		theme: "comet"
	});
	const [spikeBoardRows, setSpikeBoardRows] = useState([]);
	const spikeCup = useRef({});
	const spikeCupBase = useRef({});
	const spikeLiveRacers = useRef(null);
	const [view, setView] = useState(loadView);
	const [spikeTheme, setSpikeTheme] = useState("station");
	const [spikeCupId, setSpikeCupId] = useState("rocket");
	const [spikeBoot, setSpikeBoot] = useState(null);
	const spikeHostRef = useRef(null);
	const [touch, setTouch] = useState(false);
	const [waitRotate, setWaitRotate] = useState(false);
	const [portrait, setPortrait] = useState(false);
	const [mpHost, setMpHost] = useState(true);
	const [mpAi, setMpAi] = useState(true);
	const steerLayer = useRef(null);
	const { user } = useCurrentUserState();
	// [arcade-hud r2b] latest Mode-7 UI snapshot (menu settings) kept across the Spike-run teardown.
	const uiRef = useRef(ui);
	uiRef.current = ui;
	const mode7Snap = useRef(null);
	useEffect(() => {
		// Phone preview stays a tall box. On a touch device, turn that box into a
		// landscape game so it is played sideways. A wide viewport is already
		// landscape and is not rotated again. No motion-sensor flipping.
		const box = document.body;
		let last = "";
		const fit = () => {
			const vv = window.visualViewport;
			const shown = Math.round(vv?.height ?? window.innerHeight);
			const top = Math.round(vv?.offsetTop ?? 0);
			let h = Math.max(1, Math.min(shown, window.innerHeight));
			let w = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
			// A phone browser can report a short layout viewport (390x664) while the
			// screen is taller (390x844). Using the short box leaves a black band.
			// When the visual viewport starts at the top, fill the screen instead.
			if (top === 0 && window.screen) {
				const a = Math.round(window.screen.width);
				const b = Math.round(window.screen.height);
				const portrait = h > w;
				const sw = portrait ? Math.min(a, b) : Math.max(a, b);
				const sh = portrait ? Math.max(a, b) : Math.min(a, b);
				if (sw >= w - 2 && sh > h + 40) {
					w = sw;
					h = sh;
				}
			}
			const fine = window.matchMedia("(pointer: fine)").matches;
			const coarse = window.matchMedia("(pointer: coarse)").matches;
			const phone = coarse || !fine && navigator.maxTouchPoints > 0;
			const mode = phone && h > w + 40 ? "-90" : "";
			const key = `${w}x${h}@${top}:${mode}`;
			box.style.transformOrigin = "top left";
			document.documentElement.dataset.land = mode;
			if (mode === "-90") {
				box.style.right = "auto";
				box.style.bottom = "auto";
				box.style.left = "0px";
				box.style.top = `${h}px`;
				box.style.width = `${h}px`;
				box.style.height = `${w}px`;
				box.style.transform = "rotate(-90deg)";
			} else {
				box.style.left = "0px";
				box.style.top = "0px";
				box.style.right = "0px";
				box.style.bottom = "0px";
				box.style.width = "100%";
				box.style.height = "100%";
				box.style.transform = "none";
			}
			document.documentElement.style.setProperty("--app-h", `${mode ? w : h}px`);
			const shell = document.getElementById("app");
			if (shell) {
				shell.style.width = "100%";
				shell.style.height = "100%";
			}
			if (key === last) return;
			last = key;
			requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
		};
		fit();
		window.addEventListener("resize", fit);
		window.addEventListener("orientationchange", fit);
		window.visualViewport?.addEventListener("resize", fit);
		window.visualViewport?.addEventListener("scroll", fit);
		return () => {
			window.removeEventListener("resize", fit);
			window.removeEventListener("orientationchange", fit);
			window.visualViewport?.removeEventListener("resize", fit);
			window.visualViewport?.removeEventListener("scroll", fit);
		};
	}, []);
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		// [arcade-hud r2b] The Mode-7 engine (own rAF loop + 2D draw) is not run under a 3D Spike race:
		// it is destroyed when spikeRun is set and re-created when the run ends (Menu / Classic race),
		// with the menu settings it held carried over from the last UI snapshot.
		if (spike3d) return;
		const prev = mode7Snap.current;
		const g = createRally(canvas, setUi);
		gameRef.current = g;
		g.setOptions({ difficulty: loadAi() });
		const ship = SHIPS.find((s) => s.id === shipId);
		g.setSprite(classicSprite(shipId), ship?.color);
		if (prev) {
			g.setPlayMode(prev.playMode);
			g.setTrack(prev.trackId);
			g.setOptions({
				items: prev.itemsOn,
				rocks: prev.rocksOn,
				laps: prev.laps
			});
			if (prev.muted) g.toggleMute();
			g.setPlayerName(guestName(racerName.trim() || user?.displayName) || ship?.name || "Dogelon");
		}
		return () => {
			mode7Snap.current = uiRef.current;
			g.destroy();
			gameRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [spike3d]);
	useEffect(() => {
		const ship = SHIPS.find((s) => s.id === shipId)?.name ?? "Dogelon";
		const n = guestName(racerName.trim() || user?.displayName) || ship;
		gameRef.current?.setPlayerName(n);
	}, [
		racerName,
		user?.displayName,
		shipId
	]);
	useEffect(() => {
		const ship = SHIPS.find((s) => s.id === shipId);
		gameRef.current?.setSprite(classicSprite(shipId), ship?.color);
		try {
			localStorage.setItem("drr-sprite", shipId);
		} catch {}
	}, [shipId]);
	useEffect(() => {
		const onFirst = () => {
			Sfx.unlockAudio();
			Sfx.startBed("title");
			window.removeEventListener("pointerdown", onFirst);
			window.removeEventListener("keydown", onFirst);
		};
		window.addEventListener("pointerdown", onFirst);
		window.addEventListener("keydown", onFirst);
		return () => {
			window.removeEventListener("pointerdown", onFirst);
			window.removeEventListener("keydown", onFirst);
		};
	}, []);
	useEffect(() => {
		if (ui.mode === "race" || ui.mode === "countdown" || ui.mode === "results") setMenuOpen(false);
	}, [ui.mode]);
	const openMenu = () => {
		Sfx.unlockAudio();
		Sfx.startBed("hangar");
		setMenuOpen(true);
	};
	const quitMenu = () => {
		gameRef.current?.toTitle();
		setMenuOpen(true);
	};
	useEffect(() => {
		if (spike3d) return;
		if (ui.mode !== "title" || !menuOpen) return;
		const onKey = (e) => {
			if (e.code === "Escape") setMenuOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		ui.mode,
		menuOpen,
		spike3d
	]);
	// [arcade-hud r2] one setter for both views: Mode-7 options + persisted choice for 3D Spike.
	const setAi = (d) => {
		gameRef.current?.setOptions({ difficulty: d });
		try {
			localStorage.setItem("drr-ai", d);
		} catch {}
	};
	const curAi = () => ui.difficulty === "easy" || ui.difficulty === "hard" ? ui.difficulty : "normal";
	const spikePlayer = () => showName(guestName(racerName) || SHIPS.find((s) => s.id === shipId)?.name, "Dogelon");
	const startSpike = (mode, round = 1, only = null, cupId = spikeCupId, ai = curAi()) => {
		const cup = SPIKE_CUPS.find((c) => c.id === cupId) ?? SPIKE_CUPS[0];
		const theme = mode === "gp" ? cup.tracks[Math.max(0, Math.min(cup.tracks.length - 1, round - 1))] : only ?? spikeTheme;
		if (mode === "gp" && round === 1) spikeCup.current = {};
		saveGuestName(racerName);
		Sfx.stopBed();
		setSpikeFinish(null);
		setSpikeBoardOpen(false);
		setMenuOpen(false);
		setBoard(false);
		setSpikeBoot({
			ratio: 0,
			label: "Track"
		});
		setSpikeRun({
			mode,
			theme,
			round,
			key: Date.now(),
			ai,
			cupId: cup.id
		});
	};
	const exitSpike = () => {
		setSpikeRun(null);
		setSpikeFinish(null);
		setSpikeBoardOpen(false);
		setSpikeBoot(null);
		setMenuOpen(false);
		Sfx.startBed("hangar");
	};
	// [arcade-hud r2c] cup = base (before this race) + this race's points by current standing.
	const scoreCup = (racers, name) => {
		const next = Object.fromEntries(Object.entries(spikeCupBase.current).map(([k, v]) => [k, { ...v }]));
		const racePts = {};
		for (const row of racers) {
			const pts = CUP_POINTS[row.place - 1] ?? 0;
			racePts[row.id] = pts;
			const cur = next[row.id] ?? {
				id: row.id,
				name: row.isPlayer ? name : row.name,
				pts: 0,
				isPlayer: row.isPlayer
			};
			next[row.id] = {
				...cur,
				pts: cur.pts + pts
			};
		}
		spikeCup.current = next;
		const cup = Object.values(next).sort((a, b) => b.pts - a.pts || Number(b.isPlayer) - Number(a.isPlayer));
		return {
			racePts,
			cup
		};
	};
	const onSpikeFinish = (run, r) => {
		const name = spikePlayer();
		const trackKey = spikeTrackKey(r.theme);
		const prev = listLocalScores(trackKey, boardMode(r.mode));
		const prevBest = prev.length ? r.mode === "coins" ? prev[0].coins : prev[0].timeSec : null;
		// [arcade-hud r2] a 0-coin Coin Hunt is never a "new record" (it used to badge any first run).
		const newRecord = r.mode === "coins" ? r.coins > 0 && (prevBest === null || r.coins > prevBest) : prevBest === null || r.time < prevBest;
		// [arcade-hud r2c] points come from a cup snapshot taken before this race, so they can be
		// re-derived when a rival's "~" estimate is replaced by its real crossing on the live results.
		spikeCupBase.current = Object.fromEntries(Object.entries(spikeCup.current).map(([k, v]) => [k, { ...v }]));
		spikeLiveRacers.current = r.racers;
		const { racePts, cup } = r.mode === "gp" ? scoreCup(r.racers, name) : {
			racePts: {},
			cup: Object.values(spikeCup.current)
		};
		setSpikeFinish({
			...r,
			racers: r.racers.map((x) => ({ ...x })),
			prevBest,
			newRecord,
			racePts,
			cup,
			round: run.round,
			cupId: run.cupId
		});
		// Best times: local board + scores.ts (spike-<theme> ids; never mixed with Mode-7 boards).
		const scoreTime = r.mode === "coins" ? r.time : Math.round(r.time * 100) / 100;
		addLocalScore({
			name,
			trackId: trackKey,
			playMode: boardMode(r.mode),
			timeSec: scoreTime,
			coins: r.coins
		});
		setGuestStats(recordGuestFinish(r.mode === "gp" ? r.place : 0, r.coins));
		setSpikeBoardSel({
			mode: r.mode,
			theme: r.theme
		});
		submitScore({ data: {
			trackId: trackKey,
			playMode: boardMode(r.mode),
			name,
			time: scoreTime,
			coins: r.coins
		} }).catch(() => null).finally(() => setSpikeBoardSel((s) => ({ ...s })));
	};
	useEffect(() => {
		const run = spikeRun;
		if (!run) return;
		const host = spikeHostRef.current;
		if (!host) return;
		const handle = startSpike3d(host, {
			mode: run.mode,
			theme: run.theme,
			laps: ui.laps,
			playerName: spikePlayer(),
			cupLabel: run.mode === "gp" ? `${SPIKE_CUPS.find((c) => c.id === run.cupId)?.name ?? "Cup"} ${run.round}/${SPIKE_CUPS.find((c) => c.id === run.cupId)?.tracks.length ?? 3}` : undefined,
			aiDifficulty: run.mode === "trial" ? undefined : run.ai,
			onProgress: (p) => setSpikeBoot(p),
			onReady: () => setSpikeBoot(null),
			onFinish: (r) => onSpikeFinish(run, r),
			onRestart: () => {
				if (run.mode === "gp" && run.round === 1) spikeCup.current = {};
				setSpikeFinish(null);
				setSpikeBoot({
					ratio: 0,
					label: "Track"
				});
				setSpikeRun({
					...run,
					key: Date.now()
				});
			}
		});
		// [arcade-hud r3] H2: 3D race plays its theme bed (SONGS.highway / olympus / belt). Restart keeps
		// the same bed running; exitSpike() → openMenu() brings the title bed back.
		Sfx.unlockAudio();
		Sfx.startBed(run.theme);
		const onExit = () => exitSpike();
		host.addEventListener("spike3d-exit", onExit);
		return () => {
			host.removeEventListener("spike3d-exit", onExit);
			handle.dispose();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [spikeRun]);
	// [arcade-hud r2c] Live results: while any rival still shows a "~" estimate, poll the race's
	// standings (spikeRace swaps in real crossing times in place) and re-derive order + points.
	useEffect(() => {
		if (!spikeFinish || spikeFinish.mode === "coins" || spikeFinish.racers.every((x) => x.finished || x.isPlayer)) return;
		const sig = (rs) => rs.map((x) => `${x.id}:${x.finished ? 1 : 0}:${x.time.toFixed(3)}`).join("|");
		const shown = sig(spikeFinish.racers);
		const id = window.setInterval(() => {
			const live = spikeLiveRacers.current;
			if (!live || sig(live) === shown) return;
			const name = spikePlayer();
			const pts = spikeFinish.mode === "gp" ? scoreCup(live, name) : null;
			setSpikeFinish((f) => f ? {
				...f,
				racers: live.map((x) => ({ ...x })),
				...pts ?? {}
			} : f);
		}, 300);
		return () => window.clearInterval(id);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [spikeFinish]);
	// Spike leaderboard rows (local board + scores.ts remote, merged like Mode-7).
	useEffect(() => {
		if (!spikeBoardOpen && !spikeFinish) return;
		const key = spikeTrackKey(spikeBoardSel.theme);
		setSpikeBoardRows(mergeBoard(key, boardMode(spikeBoardSel.mode), []));
		let live = true;
		listScores({ data: {
			trackId: key,
			playMode: boardMode(spikeBoardSel.mode)
		} }).then((remote) => live && setSpikeBoardRows(mergeBoard(key, boardMode(spikeBoardSel.mode), remote))).catch(() => null);
		return () => {
			live = false;
		};
	}, [
		spikeBoardOpen,
		spikeFinish,
		spikeBoardSel
	]);
	useEffect(() => {
		const mq = window.matchMedia("(pointer: coarse), (max-width: 900px)");
		const sync = () => setTouch(window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
		sync();
		mq.addEventListener("change", sync);
		return () => mq.removeEventListener("change", sync);
	}, []);
	useEffect(() => {
		const sync = () => setPortrait(window.innerHeight > window.innerWidth + 48);
		sync();
		window.addEventListener("resize", sync);
		window.addEventListener("orientationchange", sync);
		return () => {
			window.removeEventListener("resize", sync);
			window.removeEventListener("orientationchange", sync);
		};
	}, []);
	const racing = ui.mode === "race" || ui.mode === "countdown";
	const keepAwake = racing || ui.mode === "pause";
	useEffect(() => {
		gameRef.current?.setAutoAccel(false);
	}, [racing]);
	useEffect(() => {
		if (!keepAwake || !("wakeLock" in navigator)) return;
		let lock = null;
		let dead = false;
		const grab = () => {
			if (dead || document.visibilityState !== "visible") return;
			navigator.wakeLock.request("screen").then((s) => {
				if (dead) {
					void s.release();
					return;
				}
				lock = s;
			}).catch(() => {});
		};
		grab();
		document.addEventListener("visibilitychange", grab);
		return () => {
			dead = true;
			document.removeEventListener("visibilitychange", grab);
			void lock?.release();
		};
	}, [keepAwake]);
	useEffect(() => {
		if (waitRotate && !portrait) {
			setWaitRotate(false);
			if (rotateWhy.current === "host") netFire.current?.();
			else if (rotateWhy.current === "solo") gameRef.current?.startRace();
		}
	}, [waitRotate, portrait]);
	const start = () => {
		const typed = saveGuestName(racerName);
		const n = typed || SHIPS.find((s) => s.id === shipId)?.name || "Dogelon";
		setRacerName(typed);
		gameRef.current?.setPlayerName(n);
		if (mpOn) {
			if (!mpHost || gameRef.current?.isNetGuest()) {
				return;
			}
			netFire.current?.();
			return;
		}
		gameRef.current?.startRace();
	};
	useEffect(() => {
		const el = steerLayer.current;
		if (!el || !touch || !racing) return;
		// Same phone model as the live race: slide from where the thumb landed.
		// Full lock is a longer slide than live (0.16 of the width) so a small
		// move is a small turn. Drift stays a deep slide, not every corner.
		const pts = new Map();
		let coast = null;
		let lastTap = 0;
		let lastX = 0;
		const along = (x, y) => document.documentElement.dataset.land === "-90" ? window.innerHeight - y : x;
		const clearCoast = () => {
			if (coast != null) window.clearTimeout(coast);
			coast = null;
		};
		const apply = () => {
			if (pts.size === 0) {
				gameRef.current?.setTouchSteer(null);
				return;
			}
			clearCoast();
			const box = el.getBoundingClientRect();
			const wide = document.documentElement.dataset.land === "-90" ? box.height : box.width;
			const span = Math.max(72, wide * .26);
			let best = 0;
			for (const p of pts.values()) {
				const v = (p.origin - p.x) / span;
				if (Math.abs(v) > Math.abs(best)) best = v;
			}
			const mag = Math.abs(best);
			const steer = mag < .04 ? 0 : Math.sign(best) * Math.min(1, mag);
			gameRef.current?.setTouchSteer(steer);
			gameRef.current?.setAction("accel", true);
		};
		const down = (e) => {
			if (e.target?.closest("button")) return;
			e.preventDefault();
			try {
				el.setPointerCapture(e.pointerId);
			} catch {}
			const x = along(e.clientX, e.clientY);
			const now = performance.now();
			if (now - lastTap < 280 && Math.abs(x - lastX) < 48) gameRef.current?.hop();
			lastTap = now;
			lastX = x;
			pts.set(e.pointerId, {
				origin: x,
				x
			});
			apply();
		};
		const move = (e) => {
			const p = pts.get(e.pointerId);
			if (!p) return;
			e.preventDefault();
			p.x = along(e.clientX, e.clientY);
			apply();
		};
		const up = (e) => {
			pts.delete(e.pointerId);
			apply();
			if (pts.size === 0) {
				clearCoast();
				coast = window.setTimeout(() => {
					coast = null;
					if (pts.size === 0) gameRef.current?.setAction("accel", false);
				}, 3e3);
			}
		};
		const block = (e) => e.preventDefault();
		el.addEventListener("pointerdown", down);
		el.addEventListener("pointermove", move);
		el.addEventListener("pointerup", up);
		el.addEventListener("pointercancel", up);
		el.addEventListener("lostpointercapture", up);
		el.addEventListener("touchstart", block, { passive: false });
		el.addEventListener("touchmove", block, { passive: false });
		return () => {
			el.removeEventListener("pointerdown", down);
			el.removeEventListener("pointermove", move);
			el.removeEventListener("pointerup", up);
			el.removeEventListener("pointercancel", up);
			el.removeEventListener("lostpointercapture", up);
			el.removeEventListener("touchstart", block);
			el.removeEventListener("touchmove", block);
			clearCoast();
			pts.clear();
			gameRef.current?.setTouchSteer(null);
			gameRef.current?.setAction("accel", false);
		};
	}, [touch, racing]);
	useEffect(() => {
		if (!board && ui.mode !== "results") return;
		const local = mergeBoard(ui.trackId, ui.playMode, []);
		setRows(local);
		listScores({ data: {
			trackId: ui.trackId,
			playMode: ui.playMode
		} }).then((remote) => setRows(mergeBoard(ui.trackId, ui.playMode, remote))).catch(() => setRows(local));
	}, [
		board,
		ui.trackId,
		ui.playMode,
		ui.mode
	]);
	useEffect(() => {
		if (ui.mode !== "results") {
			posted.current = false;
			return;
		}
		if (posted.current) return;
		if (ui.playMode === "gp" && !ui.cupDone) {
			posted.current = true;
			return;
		}
		posted.current = true;
		setGuestStats(recordGuestFinish(ui.place, ui.coins));
		addLocalScore({
			name: showName(ui.playerName),
			trackId: ui.trackId,
			playMode: ui.playMode,
			timeSec: ui.time,
			coins: ui.coins
		});
		setRows(mergeBoard(ui.trackId, ui.playMode, []));
		submitScore({ data: {
			trackId: ui.trackId,
			playMode: ui.playMode,
			name: showName(ui.playerName),
			time: ui.time,
			coins: ui.coins
		} }).then((res) => {
			if (res && "ok" in res && !res.ok) return;
			return listScores({ data: {
				trackId: ui.trackId,
				playMode: ui.playMode
			} }).then((remote) => setRows(mergeBoard(ui.trackId, ui.playMode, remote)));
		}).catch(() => setRows(mergeBoard(ui.trackId, ui.playMode, [])));
	}, [
		ui.mode,
		ui.trackId,
		ui.playMode,
		ui.playerName,
		ui.time,
		ui.coins,
		ui.cupDone,
		ui.place
	]);
	const press = (a) => ({
		onPointerDown: (e) => {
			e.preventDefault();
			e.currentTarget.setPointerCapture(e.pointerId);
			gameRef.current?.setAction(a, true);
		},
		onPointerUp: () => gameRef.current?.setAction(a, false),
		onPointerCancel: () => gameRef.current?.setAction(a, false)
	});
	const speedPct = Math.min(1, ui.speed / ui.maxSpeed);
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "relative h-full w-full overflow-hidden bg-bg text-fg",
		children: [
			/* @__PURE__ */ _jsxDEV("canvas", {
				ref: canvasRef,
				className: "absolute inset-0 h-full w-full",
				style: { touchAction: "none" }
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 827,
				columnNumber: 7
			}, this),
			spikeRun && /* @__PURE__ */ _jsxDEV("div", {
				ref: spikeHostRef,
				"data-spike-mode": spikeRun.mode,
				"data-spike-ai": spikeRun.mode === "trial" ? "solo" : spikeRun.ai,
				className: "absolute inset-0 z-50 bg-[#070812]",
				style: { touchAction: "none" }
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 829,
				columnNumber: 9
			}, this),
			spikeRun && spikeBoot && /* @__PURE__ */ _jsxDEV("div", {
				className: "spike-boot",
				style: { backgroundImage: `url(/hud-l3c/track-${spikeRun.theme}.jpg)` },
				role: "status",
				"aria-live": "polite",
				children: [
					/* @__PURE__ */ _jsxDEV("div", {
						className: "spike-boot-ship",
						"aria-hidden": true,
						children: /* @__PURE__ */ _jsxDEV("i", {}, void 0, false, { fileName: _jsxFileName, lineNumber: 1, columnNumber: 1 }, this)
					}, void 0, false, { fileName: _jsxFileName, lineNumber: 1, columnNumber: 1 }, this),
					/* @__PURE__ */ _jsxDEV("p", {
						className: "spike-boot-kicker",
						children: spikeRun.mode === "gp" ? `Grand Prix · Race ${spikeRun.round} of 3` : spikeRun.mode === "trial" ? "Time Trial" : "Coin Hunt"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 839,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("h2", {
						className: "spike-boot-title",
						children: SPIKE_THEME_NAME[spikeRun.theme] ?? "Track"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 840,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("p", {
						className: "spike-boot-label",
						children: spikeBoot.error ? spikeBoot.error : ["Loading ", spikeBoot.label]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 841,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("div", {
						className: "spike-boot-track",
						"aria-hidden": true,
						children: /* @__PURE__ */ _jsxDEV("div", {
							className: "spike-boot-fill",
							style: { width: `${Math.max(8, Math.round(spikeBoot.ratio * 100))}%` }
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 843,
							columnNumber: 13
						}, this)
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 842,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("p", {
						className: "spike-boot-pct",
						children: [Math.round(spikeBoot.ratio * 100), "%"]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 845,
						columnNumber: 11
					}, this),
					spikeBoot.error && /* @__PURE__ */ _jsxDEV("div", {
						className: "spike-boot-actions",
						children: [
							/* @__PURE__ */ _jsxDEV("button", { type: "button", className: "res-go", onClick: (e) => { e.preventDefault(); e.stopPropagation(); Sfx.unlockAudio(); setSpikeBoot({ ratio: 0, label: "Track" }); setSpikeRun((rr) => rr ? { ...rr, key: Date.now() } : rr); }, children: "Retry" }, void 0, false, { fileName: _jsxFileName, lineNumber: 1, columnNumber: 1 }, this),
							/* @__PURE__ */ _jsxDEV("button", { type: "button", className: "res-quiet", onClick: (e) => { e.preventDefault(); e.stopPropagation(); exitSpike(); }, children: "Menu" }, void 0, false, { fileName: _jsxFileName, lineNumber: 1, columnNumber: 1 }, this)
						]
					}, void 0, true, { fileName: _jsxFileName, lineNumber: 1, columnNumber: 1 }, this)
				]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 838,
				columnNumber: 9
			}, this),
			spikeRun && spikeFinish && !spikeBoardOpen && /* @__PURE__ */ _jsxDEV(SpikeResults, {
				r: spikeFinish,
				onNext: () => spikeFinish.mode === "gp" && spikeFinish.round < (SPIKE_CUPS.find((c) => c.id === spikeFinish.cupId)?.tracks.length ?? 3) ? startSpike("gp", spikeFinish.round + 1) : startSpike(spikeFinish.mode, 1),
				onMenu: exitSpike
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 849,
				columnNumber: 9
			}, this),
			spikeBoardOpen && /* @__PURE__ */ _jsxDEV(SpikeBoard, {
				rows: spikeBoardRows,
				sel: spikeBoardSel,
				onSel: setSpikeBoardSel,
				you: spikePlayer(),
				highlight: spikeFinish && spikeFinish.theme === spikeBoardSel.theme && spikeFinish.mode === spikeBoardSel.mode ? spikeFinish : null,
				onBack: () => setSpikeBoardOpen(false),
				backLabel: spikeFinish ? "Results" : "Menu",
				onMenu: spikeRun ? exitSpike : undefined
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 861,
				columnNumber: 9
			}, this),
			mpOn && gameRef.current && /* @__PURE__ */ _jsxDEV(NetLink, {
				room: `drr-${mpCode || "rally"}`.slice(0, 64),
				name: ui.playerName,
				sprite: shipId,
				color: SHIPS.find((s) => s.id === shipId)?.color ?? "#e24b3a",
				trackId: ui.trackId,
				playMode: ui.playMode,
				laps: ui.laps,
				cupRound: ui.cupRound,
				cupDone: ui.cupDone,
				mode: ui.mode,
				game: gameRef.current,
				fireRef: netFire,
				onPicks: setPeerPicks,
				onHost: setMpHost,
				aiRacers: mpAi,
				onAiRacers: setMpAi,
				onNeedRotate: () => {
					/* portrait no longer covers the race */
				}
			}, `${mpCode}-${ui.playerName}`, false, {
				fileName: _jsxFileName,
				lineNumber: 873,
				columnNumber: 9
			}, this),
			!spikeRun && ui.mode === "title" && !menuOpen && <FrontScreens
				blocked={spikeBoardOpen}
				screen={frontScreen}
				pick={frontPick.current}
				ai={curAi()}
				onAi={setAi}
				onRacer={setShipId}
				onRace={(p) => {
					frontPick.current = p;
					setFrontScreen("track");
					gameRef.current?.setPlayMode(p.mode);
					setSpikeCupId(p.cup);
					setSpikeTheme(p.theme);
					startSpike(p.mode, 1, p.theme, p.cup, p.ai);
				}}
				links={[
					{ label: "How to play", onClick: () => gameRef.current?.showHowTo() },
					{ label: "Leaderboard", onClick: () => { setSpikeBoardSel({ mode: "trial", theme: spikeTheme }); setSpikeBoardOpen(true); } },
					{ label: "Multiplayer and options", onClick: openMenu }
				]}
			/>,
			!spikeRun && (ui.mode === "title" || ui.mode === "howto") && /* @__PURE__ */ _jsxDEV("div", {
				"data-title-layer": true,
				className: "absolute inset-0 flex flex-col justify-between overflow-hidden p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-7",
				children: [
					/* @__PURE__ */ _jsxDEV("div", {
						className: "pointer-events-none absolute inset-0",
						children: [/* @__PURE__ */ _jsxDEV("img", {
							src: "/title-art.jpg?v=11",
							alt: "",
							className: `intro-ken h-full w-full object-cover ${menuOpen || ui.mode === "howto" ? "opacity-45" : "opacity-95"}`
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 901,
							columnNumber: 13
						}, this), /* @__PURE__ */ _jsxDEV("div", { className: `absolute inset-0 ${menuOpen || ui.mode === "howto" ? "bg-gradient-to-t from-bg via-bg/70 to-bg/40" : "bg-gradient-to-t from-bg/80 via-transparent to-bg/25"}` }, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 906,
							columnNumber: 13
						}, this)]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 900,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("div", {
						className: `menu-wrap relative z-10 mx-auto flex w-full max-w-lg items-center justify-center lg:max-w-4xl ${ui.mode === "title" && menuOpen ? "my-auto max-h-[calc(100dvh-48px)]" : "pointer-events-none mt-auto"}`,
						children: ui.mode === "title" && menuOpen ? /* @__PURE__ */ _jsxDEV("div", {
							className: "menu-slide menu-card w-full p-3.5 sm:p-5",
							children: [
								<button type="button" className="res-quiet mb-2" onClick={() => setMenuOpen(false)}>Back</button>,
								/* @__PURE__ */ _jsxDEV("div", {
									className: "menu-grid lg:grid lg:grid-cols-[1fr_1.1fr] lg:gap-6",
									children: [/* @__PURE__ */ _jsxDEV("div", {
										className: "menu-col-left",
										children: [
											/* @__PURE__ */ _jsxDEV("div", {
												className: "menu-pack mb-2 hidden items-end justify-center gap-1 sm:mb-3 sm:flex sm:gap-2",
												children: PACK.map((p) => /* @__PURE__ */ _jsxDEV("img", {
													src: p.src,
													alt: p.name,
													title: p.name,
													className: "h-14 w-auto min-w-0 max-w-[12%] object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)] lg:h-11"
												}, p.name, false, {
													fileName: _jsxFileName,
													lineNumber: 940,
													columnNumber: 21
												}, this))
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 938,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("h1", {
												className: "menu-hero title-chrome-wrap text-center",
												children: [/* @__PURE__ */ _jsxDEV("span", {
													className: "title-chrome block text-2xl sm:text-5xl",
													children: "Dogelon"
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 944,
													columnNumber: 19
												}, this), /* @__PURE__ */ _jsxDEV("span", {
													className: "title-sub block text-[10px] sm:text-sm",
													children: "Rocket Rally"
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 945,
													columnNumber: 19
												}, this)]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 943,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("label", {
												className: "mt-3 flex flex-col items-center gap-1 text-xs text-muted",
												children: [/* @__PURE__ */ _jsxDEV("span", {
													className: "flex items-center gap-2",
													children: [/* @__PURE__ */ _jsxDEV("span", {
														className: "menu-label",
														children: "Playing as"
													}, void 0, false, {
														fileName: _jsxFileName,
														lineNumber: 949,
														columnNumber: 21
													}, this), /* @__PURE__ */ _jsxDEV("input", {
														value: racerName,
														placeholder: SHIPS.find((s) => s.id === shipId)?.name ?? "Dogelon",
														maxLength: 24,
														onChange: (e) => {
															const v = e.target.value.slice(0, 24);
															setRacerName(v);
															saveGuestName(v);
														},
														onBlur: () => setRacerName(saveGuestName(racerName)),
														className: "menu-name w-40 rounded-md border border-line bg-surface/80 px-2 py-1.5 text-sm text-fg"
													}, void 0, false, {
														fileName: _jsxFileName,
														lineNumber: 950,
														columnNumber: 21
													}, this)]
												}, void 0, true, {
													fileName: _jsxFileName,
													lineNumber: 948,
													columnNumber: 19
												}, this), /* @__PURE__ */ _jsxDEV("span", {
													className: "menu-stats text-[10px] text-subtle",
													children: [
														guestName(racerName) || SHIPS.find((s) => s.id === shipId)?.name || "Dogelon",
														" · ",
														guestStats.races,
														" race",
														guestStats.races === 1 ? "" : "s",
														guestStats.wins ? ` · ${guestStats.wins} win${guestStats.wins === 1 ? "" : "s"}` : "",
														guestStats.coins ? ` · ${guestStats.coins} coins` : ""
													]
												}, void 0, true, {
													fileName: _jsxFileName,
													lineNumber: 963,
													columnNumber: 19
												}, this)]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 947,
												columnNumber: 17
											}, this),
											!(lobby && mpOn) && /* @__PURE__ */ _jsxDEV(ShipPicker, {
												shipId,
												onPick: setShipId,
												picks: peerPicks
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 969,
												columnNumber: 38
											}, this)
										]
									}, void 0, true, {
										fileName: _jsxFileName,
										lineNumber: 937,
										columnNumber: 17
									}, this), /* @__PURE__ */ _jsxDEV("div", {
										className: "menu-col-right mt-3 lg:mt-0 lg:flex lg:flex-col lg:justify-center",
										children: [
											/* @__PURE__ */ _jsxDEV("div", {
												className: "menu-view flex items-center justify-center gap-2",
												role: "radiogroup",
												"aria-label": "View",
												children: [/* @__PURE__ */ _jsxDEV("span", {
													className: "menu-label",
													children: "View"
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 973,
													columnNumber: 19
												}, this), ["classic", "spike"].map((v) => /* @__PURE__ */ _jsxDEV("button", {
													type: "button",
													role: "radio",
													"aria-checked": view === v,
													"data-view": v,
													onClick: () => {
														setView(v);
														try {
															localStorage.setItem("drr-view", v);
														} catch {}
													},
													className: `menu-view-btn ${view === v ? "menu-view-on" : ""}`,
													children: v === "classic" ? "Classic" : "Rally"
												}, v, false, {
													fileName: _jsxFileName,
													lineNumber: 975,
													columnNumber: 21
												}, this))]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 972,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("div", {
												className: "mt-2.5 grid grid-cols-3 gap-1.5",
												children: [
													"gp",
													"trial",
													"coins"
												].map((id) => {
													const on = ui.playMode === id;
													return /* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														"data-mode": id,
														onClick: () => gameRef.current?.setPlayMode(id),
														className: `menu-mode-btn min-h-12 rounded-md border px-2 py-2 text-xs font-semibold ${on ? "menu-mode-on border-accent bg-elevated text-fg shadow-[0_0_0_1px_rgba(208,138,50,0.45),0_0_18px_rgba(208,138,50,0.28)]" : "border-line bg-surface/55 text-muted hover:border-line-strong hover:text-fg"}`,
														children: [/* @__PURE__ */ _jsxDEV("span", {
															className: "block",
															children: MODE_LABEL[id]
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1010,
															columnNumber: 25
														}, this), /* @__PURE__ */ _jsxDEV("span", {
															className: "menu-mode-cap block",
															children: MODE_CAPTION[id]
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1011,
															columnNumber: 25
														}, this)]
													}, id, true, {
														fileName: _jsxFileName,
														lineNumber: 999,
														columnNumber: 23
													}, this);
												})
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 995,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("div", {
												className: "mt-2 grid gap-1.5",
												children: view === "spike" && ui.playMode === "gp" ? /* @__PURE__ */ _jsxDEV(_Fragment, { children: [/* @__PURE__ */ _jsxDEV("div", {
													className: "grid grid-cols-4 gap-1.5",
													children: SPIKE_CUPS.map((c) => /* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														onClick: () => setSpikeCupId(c.id),
														className: `menu-mode-btn min-h-10 rounded-md border px-1 py-1.5 text-center text-[11px] font-semibold ${spikeCupId === c.id ? "menu-mode-on border-accent bg-elevated text-fg" : "border-line bg-surface/55 text-muted"}`,
														children: c.name
													}, c.id, false, {
														fileName: _jsxFileName,
														lineNumber: 1021,
														columnNumber: 27
													}, this))
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 1019,
													columnNumber: 23
												}, this), /* @__PURE__ */ _jsxDEV("div", {
													className: "grid grid-cols-3 gap-1.5",
													children: (SPIKE_CUPS.find((c) => c.id === spikeCupId) ?? SPIKE_CUPS[0]).tracks.map((id, i) => /* @__PURE__ */ _jsxDEV("div", {
														className: "menu-track-cup min-h-11 rounded-md border border-line bg-surface/50 px-2 py-2 text-center",
														children: [/* @__PURE__ */ _jsxDEV("span", {
															className: "block text-[10px] text-muted",
															children: ["Race ", i + 1]
														}, void 0, true, {
															fileName: _jsxFileName,
															lineNumber: 1038,
															columnNumber: 29
														}, this), /* @__PURE__ */ _jsxDEV("span", {
															className: "block text-[11px] font-medium leading-tight sm:text-xs",
															children: SPIKE_THEME_NAME[id]
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1039,
															columnNumber: 29
														}, this)]
													}, id + i, true, {
														fileName: _jsxFileName,
														lineNumber: 1037,
														columnNumber: 27
													}, this))
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 1035,
													columnNumber: 23
												}, this)] }, void 0, true, {
													fileName: _jsxFileName,
													lineNumber: 1018,
													columnNumber: 21
												}, this) : view === "spike" ? /* @__PURE__ */ _jsxDEV("div", {
													className: "grid max-h-36 grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4",
													children: SPIKE_PICKS.map((id) => {
														const on = spikeTheme === id;
														return /* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															"data-track": id,
															onClick: () => setSpikeTheme(id),
															className: `menu-mode-btn min-h-11 rounded-md border px-2 py-2 text-center ${on ? "menu-mode-on border-accent bg-elevated text-fg shadow-[0_0_0_1px_rgba(208,138,50,0.45),0_0_18px_rgba(208,138,50,0.28)]" : "border-line bg-surface/55 text-muted hover:border-line-strong hover:text-fg"}`,
															children: /* @__PURE__ */ _jsxDEV("span", {
																className: "block text-[11px] font-medium leading-tight sm:text-xs",
																children: SPIKE_THEME_NAME[id]
															}, void 0, false, {
																fileName: _jsxFileName,
																lineNumber: 1060,
																columnNumber: 29
															}, this)
														}, id, false, {
															fileName: _jsxFileName,
															lineNumber: 1049,
															columnNumber: 27
														}, this);
													})
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 1045,
													columnNumber: 21
												}, this) : /* @__PURE__ */ _jsxDEV("div", {
													className: "grid grid-cols-3 gap-1.5",
													children: ui.playMode === "gp" ? TRACKS.map((tr, i) => /* @__PURE__ */ _jsxDEV("div", {
														className: "menu-track-cup min-h-11 rounded-md border border-line bg-surface/50 px-2 py-2 text-center",
														children: [/* @__PURE__ */ _jsxDEV("span", {
															className: "block text-[10px] text-muted",
															children: ["Race ", i + 1]
														}, void 0, true, {
															fileName: _jsxFileName,
															lineNumber: 1070,
															columnNumber: 31
														}, this), /* @__PURE__ */ _jsxDEV("span", {
															className: "block text-[11px] font-medium leading-tight sm:text-xs",
															children: tr.name
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1071,
															columnNumber: 31
														}, this)]
													}, tr.id, true, {
														fileName: _jsxFileName,
														lineNumber: 1069,
														columnNumber: 29
													}, this)) : TRACKS.map((tr) => {
														const on = ui.trackId === tr.id;
														return /* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															"data-track": tr.id,
															onClick: () => gameRef.current?.setTrack(tr.id),
															className: `menu-mode-btn min-h-11 rounded-md border px-2 py-2 text-center ${on ? "menu-mode-on border-accent bg-elevated text-fg shadow-[0_0_0_1px_rgba(208,138,50,0.45),0_0_18px_rgba(208,138,50,0.28)]" : "border-line bg-surface/55 text-muted hover:border-line-strong hover:text-fg"}`,
															children: /* @__PURE__ */ _jsxDEV("span", {
																className: "block text-[11px] font-medium leading-tight sm:text-xs",
																children: tr.name
															}, void 0, false, {
																fileName: _jsxFileName,
																lineNumber: 1088,
																columnNumber: 33
															}, this)
														}, tr.id, false, {
															fileName: _jsxFileName,
															lineNumber: 1077,
															columnNumber: 31
														}, this);
													})
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 1066,
													columnNumber: 21
												}, this)
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 1016,
												columnNumber: 17
											}, this),
											view === "spike" && ui.playMode !== "trial" && /* @__PURE__ */ _jsxDEV("div", {
												className: "menu-ai mt-2 flex items-center justify-center gap-2",
												role: "radiogroup",
												"aria-label": "AI difficulty",
												children: [/* @__PURE__ */ _jsxDEV("span", {
													className: "menu-label",
													children: "AI"
												}, void 0, false, {
													fileName: _jsxFileName,
													lineNumber: 1098,
													columnNumber: 21
												}, this), AI_LEVELS.map((a) => /* @__PURE__ */ _jsxDEV("button", {
													type: "button",
													role: "radio",
													"aria-checked": curAi() === a.id,
													"data-ai": a.id,
													onClick: () => setAi(a.id),
													className: `menu-view-btn ${curAi() === a.id ? "menu-view-on" : ""}`,
													children: a.label
												}, a.id, false, {
													fileName: _jsxFileName,
													lineNumber: 1100,
													columnNumber: 23
												}, this))]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 1097,
												columnNumber: 19
											}, this),
											/* @__PURE__ */ _jsxDEV("p", {
												className: "menu-blurb mt-2 text-center text-xs leading-relaxed text-muted",
												children: [view === "spike" ? ui.playMode === "gp" ? `3-race cup vs 8 rivals. Points by place: ${CUP_POINTS.join(" · ")}.` : ui.playMode === "trial" ? "Solo. Three laps. Your best lap is saved." : "45 seconds. Grab coins and hit the target." : ui.playMode === "gp" ? "Cup of 3 races. Points by finishing place." : TRACKS.find((t) => t.id === ui.trackId)?.blurb, view === "spike" || ui.best === null ? "" : ui.playMode === "coins" ? ` · Best ${ui.best} coins` : ` · Best ${fmt(ui.best)}`]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 1114,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("div", {
												className: "mt-3 flex flex-col gap-2",
												children: [/* @__PURE__ */ _jsxDEV("button", {
													type: "button",
													"data-start": true,
													onClick: () => view === "spike" && !mpOn ? startSpike(ui.playMode, 1) : start(),
													disabled: mpOn && !mpHost,
													className: "menu-start min-h-12 rounded-lg bg-fg px-6 py-3.5 text-base font-bold tracking-wide text-accent-fg shadow-[0_8px_24px_rgba(242,238,230,0.22)] hover:opacity-95 disabled:opacity-50",
													children: [mpOn && !mpHost ? "Wait for host" : ui.playMode === "trial" ? "Start trial" : ui.playMode === "coins" ? "Start hunt" : "Start race"]
												}, void 0, true, {
													fileName: _jsxFileName,
													lineNumber: 1127,
													columnNumber: 19
												}, this), (() => {
													const day = dailyChallenge();
													const st = dailyState();
													return <button type="button" data-daily className="menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated" onClick={() => { setSpikeTheme(day.theme); startSpike("trial", 1, day.theme); }}>
														{st.done ? `Daily challenge done. Streak ${st.streak}` : `Daily challenge: ${SPIKE_THEME_NAME[day.theme]}, lap under ${day.goal.toFixed(1)} s`}
													</button>;
												})(), /* @__PURE__ */ _jsxDEV("div", {
													className: "menu-secondary grid grid-cols-2 gap-2 sm:grid-cols-4",
													children: [
														/* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															onClick: () => gameRef.current?.showHowTo(),
															className: "menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated",
															children: "How to play"
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1144,
															columnNumber: 21
														}, this),
														/* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															"data-board": true,
															onClick: () => {
																if (view === "spike") {
																	setSpikeBoardSel({
																		mode: ui.playMode,
																		theme: ui.trackId ?? "highway"
																	});
																	setSpikeBoardOpen(true);
																} else setBoard((v) => !v);
															},
															className: "menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated",
															children: "Leaderboard"
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1151,
															columnNumber: 21
														}, this),
														/* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															onClick: () => setLobby((v) => !v),
															className: "menu-sec-btn min-h-11 rounded-md border border-line-strong bg-elevated/80 px-3 text-sm font-medium text-fg hover:border-accent/50 hover:bg-elevated",
															children: "Multiplayer"
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1164,
															columnNumber: 21
														}, this),
														/* @__PURE__ */ _jsxDEV("button", {
															type: "button",
															onClick: () => gameRef.current?.toggleMute(),
															className: "menu-sec-btn min-h-11 rounded-md border border-line bg-surface/70 px-3 text-sm font-medium text-muted hover:border-line-strong hover:text-fg sm:col-span-1",
															children: ui.muted ? "Sound off" : "Sound on"
														}, void 0, false, {
															fileName: _jsxFileName,
															lineNumber: 1171,
															columnNumber: 21
														}, this)
													]
												}, void 0, true, {
													fileName: _jsxFileName,
													lineNumber: 1143,
													columnNumber: 19
												}, this)]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 1126,
												columnNumber: 17
											}, this),
											/* @__PURE__ */ _jsxDEV("div", {
												className: "mt-3 flex flex-wrap justify-center gap-1.5 text-[10px] text-muted",
												children: [
													/* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														className: "menu-opt rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg",
														onClick: () => gameRef.current?.setOptions({ items: !ui.itemsOn }),
														children: ["Items ", ui.itemsOn ? "on" : "off"]
													}, void 0, true, {
														fileName: _jsxFileName,
														lineNumber: 1181,
														columnNumber: 19
													}, this),
													/* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														className: "menu-opt rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg",
														onClick: () => gameRef.current?.setOptions({ rocks: !ui.rocksOn }),
														children: ["Asteroids ", ui.rocksOn ? "on" : "off"]
													}, void 0, true, {
														fileName: _jsxFileName,
														lineNumber: 1188,
														columnNumber: 19
													}, this),
													/* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														className: "menu-opt rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg",
														onClick: () => gameRef.current?.setOptions({ laps: ui.laps <= 1 ? 3 : ui.laps === 3 ? 5 : 1 }),
														children: [ui.laps, " laps"]
													}, void 0, true, {
														fileName: _jsxFileName,
														lineNumber: 1195,
														columnNumber: 19
													}, this),
													/* @__PURE__ */ _jsxDEV("button", {
														type: "button",
														className: "menu-opt rounded border border-line bg-surface/50 px-2 py-1 hover:text-fg",
														onClick: () => setAi(ui.difficulty === "easy" ? "normal" : ui.difficulty === "normal" ? "hard" : "easy"),
														children: ["AI ", ui.difficulty]
													}, void 0, true, {
														fileName: _jsxFileName,
														lineNumber: 1202,
														columnNumber: 19
													}, this)
												]
											}, void 0, true, {
												fileName: _jsxFileName,
												lineNumber: 1180,
												columnNumber: 17
											}, this)
										]
									}, void 0, true, {
										fileName: _jsxFileName,
										lineNumber: 971,
										columnNumber: 17
									}, this)]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 936,
									columnNumber: 17
								}, this),
								board && /* @__PURE__ */ _jsxDEV(BoardPanel, {
									rows,
									playMode: ui.playMode,
									trackName: ui.trackName,
									you: showName(racerName || ui.playerName),
									onClose: () => setBoard(false)
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1213,
									columnNumber: 19
								}, this),
								lobby && gameRef.current && /* @__PURE__ */ _jsxDEV(LobbyPanel, {
									code: mpCode,
									live: mpOn,
									onCode: setMpCode,
									onLive: (on) => {
										setMpOn(on);
										if (!on) {
											setPeerPicks({});
											setMpHost(true);
											setMpAi(true);
										}
									},
									onClose: () => setLobby(false),
									shipId,
									onShip: setShipId,
									picks: peerPicks,
									canStart: mpHost,
									cpuRacers: mpAi,
									onCpuRacers: setMpAi,
									onStart: () => {
										if (!mpHost) return;
										netFire.current?.();
									}
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1222,
									columnNumber: 19
								}, this)
							]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 935,
							columnNumber: 15
						}, this) : ui.mode === "howto" ? /* @__PURE__ */ _jsxDEV("div", {
							className: "res-card res-hue-gold",
							children: [
								/* @__PURE__ */ _jsxDEV("h2", {
									className: "res-place",
									style: { fontSize: "2rem" },
									children: "How to play"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1250,
									columnNumber: 17
								}, this),
								/* @__PURE__ */ _jsxDEV("ul", {
									className: "howto-list",
									children: [
										/* @__PURE__ */ _jsxDEV("li", { children: [/* @__PURE__ */ _jsxDEV("span", {
											className: "text-fg",
											children: "Drive"
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1253,
											columnNumber: 21
										}, this), " — hold the screen. Slide to steer."] }, void 0, true, {
											fileName: _jsxFileName,
											lineNumber: 1252,
											columnNumber: 19
										}, this),
										/* @__PURE__ */ _jsxDEV("li", { children: [
											/* @__PURE__ */ _jsxDEV("span", {
												className: "text-fg",
												children: "Drift"
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 1256,
												columnNumber: 21
											}, this),
											" — hold a hard turn, then let go for a mini-turbo. ",
											/* @__PURE__ */ _jsxDEV("span", {
												className: "text-fg",
												children: "Item"
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 1256,
												columnNumber: 67
											}, this),
											" — tap once. Double-tap to hop."
										] }, void 0, true, {
											fileName: _jsxFileName,
											lineNumber: 1255,
											columnNumber: 19
										}, this),
										/* @__PURE__ */ _jsxDEV("li", { children: [/* @__PURE__ */ _jsxDEV("span", {
											className: "text-fg",
											children: "Boost"
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1259,
											columnNumber: 21
										}, this), " — the gold button, once it lights up."] }, void 0, true, {
											fileName: _jsxFileName,
											lineNumber: 1258,
											columnNumber: 19
										}, this),
										/* @__PURE__ */ _jsxDEV("li", { children: [/* @__PURE__ */ _jsxDEV("span", {
											className: "text-fg",
											children: "Keys"
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1262,
											columnNumber: 21
										}, this), ": W drive, A and D steer, Shift drift, F item, E boost."] }, void 0, true, {
											fileName: _jsxFileName,
											lineNumber: 1261,
											columnNumber: 19
										}, this),
										/* @__PURE__ */ _jsxDEV("li", { children: [/* @__PURE__ */ _jsxDEV("span", {
											className: "text-fg",
											children: "Pause"
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1265,
											columnNumber: 21
										}, this), " — the gold mark in the corner. Menu is on that card."] }, void 0, true, {
											fileName: _jsxFileName,
											lineNumber: 1264,
											columnNumber: 19
										}, this)
									]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1251,
									columnNumber: 17
								}, this),
								/* @__PURE__ */ _jsxDEV("p", {
									className: "howto-note",
									children: "Shield blocks items. Magnet pulls the racer ahead back. Laser is three shots. Bones orbit you. Bark scrambles one rival. A full coin meter is a hyperboost."
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1268,
									columnNumber: 17
								}, this),
								/* @__PURE__ */ _jsxDEV("div", {
									className: "mt-6 flex gap-2",
									children: [/* @__PURE__ */ _jsxDEV("button", {
										type: "button",
										onClick: () => view === "spike" && !mpOn ? startSpike(ui.playMode, 1) : start(),
										className: "res-go",
										children: "Start race"
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1272,
										columnNumber: 19
									}, this), /* @__PURE__ */ _jsxDEV("button", {
										type: "button",
										onClick: quitMenu,
										className: "res-quiet",
										children: "Menu"
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1275,
										columnNumber: 19
									}, this)]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1271,
									columnNumber: 17
								}, this)
							]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1249,
							columnNumber: 15
						}, this) : null
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 933,
						columnNumber: 11
					}, this)
				]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 899,
				columnNumber: 9
			}, this),
			waitRotate && /* @__PURE__ */ _jsxDEV("div", {
				className: "absolute inset-0 z-30 grid place-items-center bg-bg/80 p-6 text-center",
				children: /* @__PURE__ */ _jsxDEV("div", { children: [
					/* @__PURE__ */ _jsxDEV("p", {
						className: "title-chrome text-3xl",
						children: "Turn your phone"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1288,
						columnNumber: 13
					}, this),
					/* @__PURE__ */ _jsxDEV("p", {
						className: "title-sub mt-3 text-xs",
						children: "Landscape to race"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1289,
						columnNumber: 13
					}, this),
					/* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						className: "mt-6 min-h-11 rounded-md border border-line px-4 text-sm text-muted",
						onClick: () => setWaitRotate(false),
						children: "Cancel"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1290,
						columnNumber: 13
					}, this)
				] }, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1287,
					columnNumber: 11
				}, this)
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1286,
				columnNumber: 9
			}, this),
			touch && racing && /* @__PURE__ */ _jsxDEV("div", {
				ref: steerLayer,
				"data-steer": "1",
				className: "absolute inset-0 z-[1]",
				style: {
					touchAction: "none",
					userSelect: "none",
					WebkitUserSelect: "none"
				}
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1298,
				columnNumber: 9
			}, this),
			racing && /* @__PURE__ */ _jsxDEV("div", {
				className: "hud-safe pointer-events-none absolute inset-0 z-[2] flex flex-col justify-between",
				children: [
					/* @__PURE__ */ _jsxDEV("div", {
						className: "flex items-start justify-between gap-3",
						children: [/* @__PURE__ */ _jsxDEV("div", {
							className: "hud-plate hud-plate--pos",
							children: [
								/* @__PURE__ */ _jsxDEV("p", {
									className: "hud-pos-num",
									children: ui.playMode === "gp" || ui.playMode === "coins" ? ordinal(ui.place) : "TT"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1310,
									columnNumber: 15
								}, this),
								/* @__PURE__ */ _jsxDEV("p", {
									className: "hud-pos-lap",
									children: [
										ui.playMode === "gp" ? `Cup ${ui.cupRound}/${ui.cupTotal} · ` : "",
										"Lap ",
										ui.lap,
										"/",
										ui.laps
									]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1313,
									columnNumber: 15
								}, this),
								/* @__PURE__ */ _jsxDEV("p", {
									className: "hud-pos-track",
									children: ui.trackName
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1317,
									columnNumber: 15
								}, this)
							]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1309,
							columnNumber: 13
						}, this), /* @__PURE__ */ _jsxDEV("div", {
							className: "flex items-start gap-2",
							children: [/* @__PURE__ */ _jsxDEV("div", {
								className: "hud-plate hud-plate--status",
								children: [
									/* @__PURE__ */ _jsxDEV("p", {
										className: "hud-timer",
										children: fmt(ui.time)
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1321,
										columnNumber: 17
									}, this),
									/* @__PURE__ */ _jsxDEV("p", {
										className: "hud-coin-row",
										children: [/* @__PURE__ */ _jsxDEV("img", {
											src: "/sprites/coin.png",
											alt: "",
											width: 18,
											height: 18
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1323,
											columnNumber: 19
										}, this), ui.coins]
									}, void 0, true, {
										fileName: _jsxFileName,
										lineNumber: 1322,
										columnNumber: 17
									}, this),
									ui.mode !== "countdown" && /* @__PURE__ */ _jsxDEV(_Fragment, { children: [/* @__PURE__ */ _jsxDEV("p", {
										className: `hud-hyper-label${ui.hyper ? " is-on" : ""}`,
										children: ui.hyper ? "Hyperboost" : `Hyper ${ui.hyperHave}/${ui.hyperNeed}`
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1328,
										columnNumber: 21
									}, this), /* @__PURE__ */ _jsxDEV("div", {
										className: "hud-hyper-bar",
										children: /* @__PURE__ */ _jsxDEV("div", {
											className: "hud-hyper-fill",
											style: { width: `${ui.hyper ? 100 : ui.hyperHave / Math.max(1, ui.hyperNeed) * 100}%` }
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1332,
											columnNumber: 23
										}, this)
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1331,
										columnNumber: 21
									}, this)] }, void 0, true, {
										fileName: _jsxFileName,
										lineNumber: 1327,
										columnNumber: 19
									}, this)
								]
							}, void 0, true, {
								fileName: _jsxFileName,
								lineNumber: 1320,
								columnNumber: 15
							}, this), (ui.mode === "race" || ui.mode === "pause") && /* @__PURE__ */ _jsxDEV("button", {
								type: "button",
								className: "hud-pause",
								onClick: () => gameRef.current?.togglePause(),
								children: ui.mode === "pause" ? "Resume" : "Pause"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1341,
								columnNumber: 15
							}, this)]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1319,
							columnNumber: 13
						}, this)]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 1308,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("div", {
						className: "flex flex-col items-center gap-1.5",
						children: [
							ui.announcement ? /* @__PURE__ */ _jsxDEV("p", {
								className: `hud-popup hud-popup--${mapAnnouncement(ui.announcement).variant}`,
								children: mapAnnouncement(ui.announcement).text
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1353,
								columnNumber: 15
							}, this) : null,
							ui.hyper && ui.mode === "race" && mapAnnouncement(ui.announcement).variant !== "hyper" && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper hud-whisper--accent",
								children: "Hyperboost"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1358,
								columnNumber: 15
							}, this),
							ui.finished && ui.mode === "race" && ui.online && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper",
								children: "Waiting"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1361,
								columnNumber: 15
							}, this),
							ui.surface === "rainbow" && ui.mode === "race" && !ui.hyper && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper hud-whisper--accent",
								children: "Hyperspeed"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1364,
								columnNumber: 15
							}, this),
							ui.surface === "ice" && ui.mode === "race" && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper",
								children: "Ice"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1367,
								columnNumber: 15
							}, this),
							ui.surface === "ramp" && ui.mode === "race" && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper",
								children: "Ramp"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1370,
								columnNumber: 15
							}, this),
							ui.surface === "gap" && ui.mode === "race" && /* @__PURE__ */ _jsxDEV("p", {
								className: "hud-whisper",
								children: "Jump"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1373,
								columnNumber: 15
							}, this)
						]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 1351,
						columnNumber: 11
					}, this),
					/* @__PURE__ */ _jsxDEV("div", {
						className: "flex items-end justify-between gap-3",
						children: [
							!touch && /* @__PURE__ */ _jsxDEV("div", {
								className: "hud-plate hud-plate--speed",
								children: [/* @__PURE__ */ _jsxDEV("div", {
									className: "hud-speed-head",
									children: [/* @__PURE__ */ _jsxDEV("span", { children: "Speed" }, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1380,
										columnNumber: 19
									}, this), /* @__PURE__ */ _jsxDEV("span", {
										className: "hud-speed-num",
										children: Math.round(ui.speed / 18)
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1381,
										columnNumber: 19
									}, this)]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1379,
									columnNumber: 17
								}, this), /* @__PURE__ */ _jsxDEV("div", {
									className: "hud-speed-bar",
									children: /* @__PURE__ */ _jsxDEV("div", {
										className: `hud-speed-fill${ui.hyper ? " is-hyper" : ""}`,
										style: { width: `${speedPct * 100}%` }
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1384,
										columnNumber: 19
									}, this)
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1383,
									columnNumber: 17
								}, this)]
							}, void 0, true, {
								fileName: _jsxFileName,
								lineNumber: 1378,
								columnNumber: 15
							}, this),
							touch && /* @__PURE__ */ _jsxDEV("span", {
								className: "hud-touch-hint title-keys",
								children: "slide to steer · tap item · double-tap boost"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1391,
								columnNumber: 23
							}, this),
							/* @__PURE__ */ _jsxDEV("div", {
								className: "ml-auto flex items-end gap-2",
								children: [!touch && /* @__PURE__ */ _jsxDEV("div", {
									className: "hud-item-wrap",
									"aria-label": "Item",
									children: [/* @__PURE__ */ _jsxDEV("p", {
										className: "hud-item-label",
										children: "Item"
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1395,
										columnNumber: 19
									}, this), /* @__PURE__ */ _jsxDEV("div", {
										className: "hud-item-plate",
										children: /* @__PURE__ */ _jsxDEV("div", {
											className: "hud-item-face",
											children: /* @__PURE__ */ _jsxDEV(ItemFace, {
												item: ui.item,
												spinning: ui.spinning,
												left: ui.itemLeft
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 1398,
												columnNumber: 23
											}, this)
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1397,
											columnNumber: 21
										}, this)
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1396,
										columnNumber: 19
									}, this)]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1394,
									columnNumber: 17
								}, this), touch && /* @__PURE__ */ _jsxDEV("div", {
									className: "hud-item-wrap",
									children: [/* @__PURE__ */ _jsxDEV("p", {
										className: "hud-item-label",
										children: "Item"
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1405,
										columnNumber: 19
									}, this), /* @__PURE__ */ _jsxDEV("button", {
										type: "button",
										className: "hud-item-btn",
										"aria-label": "Use item",
										...press("item"),
										children: /* @__PURE__ */ _jsxDEV("div", {
											className: "hud-item-face",
											children: /* @__PURE__ */ _jsxDEV(ItemFace, {
												item: ui.item,
												spinning: ui.spinning,
												compact: true,
												left: ui.itemLeft
											}, void 0, false, {
												fileName: _jsxFileName,
												lineNumber: 1413,
												columnNumber: 23
											}, this)
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1412,
											columnNumber: 21
										}, this)
									}, void 0, false, {
										fileName: _jsxFileName,
										lineNumber: 1406,
										columnNumber: 19
									}, this)]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1404,
									columnNumber: 17
								}, this)]
							}, void 0, true, {
								fileName: _jsxFileName,
								lineNumber: 1392,
								columnNumber: 13
							}, this)
						]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 1376,
						columnNumber: 11
					}, this)
				]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 1307,
				columnNumber: 9
			}, this),
			ui.mode === "pause" && /* @__PURE__ */ _jsxDEV("div", {
				className: "pz-screen absolute inset-0 z-[60] grid place-items-center p-4",
				children: /* @__PURE__ */ _jsxDEV("div", {
					className: "pz-panel w-full max-w-sm",
					children: [
						/* @__PURE__ */ _jsxDEV("h2", {
							className: "pz-title",
							children: "Paused"
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1426,
							columnNumber: 13
						}, this),
						/* @__PURE__ */ _jsxDEV("div", {
							className: "mt-4 flex flex-col gap-2",
							children: [
								/* @__PURE__ */ _jsxDEV("button", {
									type: "button",
									onClick: () => gameRef.current?.togglePause(),
									className: "pz-btn pz-btn-gold",
									children: "Resume"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1428,
									columnNumber: 15
								}, this),
								/* @__PURE__ */ _jsxDEV("button", {
									type: "button",
									onClick: quitMenu,
									className: "pz-btn",
									children: "Quit to menu"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1431,
									columnNumber: 15
								}, this),
								/* @__PURE__ */ _jsxDEV("button", {
									type: "button",
									onClick: () => gameRef.current?.toggleMute(),
									className: "pz-btn pz-btn-dim",
									children: ui.muted ? "Sound off" : "Sound on"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1434,
									columnNumber: 15
								}, this)
							]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1427,
							columnNumber: 13
						}, this),
						!touch && /* @__PURE__ */ _jsxDEV("p", {
							className: "pz-esc mt-3 text-center text-[10px] tracking-[0.16em] text-[#c88a40] uppercase",
							children: "Esc to resume"
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1438,
							columnNumber: 24
						}, this)
					]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1425,
					columnNumber: 11
				}, this)
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1424,
				columnNumber: 9
			}, this),
			ui.mode === "results" && /* @__PURE__ */ _jsxDEV("div", {
				className: "absolute inset-0 z-20 grid place-items-center bg-bg/75 p-3 sm:p-4",
				children: /* @__PURE__ */ _jsxDEV("div", {
					className: "res-card res-hue-gold",
					children: [
						/* @__PURE__ */ _jsxDEV("p", {
							className: "shrink-0 text-xs font-medium tracking-[0.2em] text-accent uppercase",
							children: ui.playMode === "gp" ? ui.cupDone ? "Cup complete" : `Race ${ui.cupRound} of ${ui.cupTotal}` : "Race complete"
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1446,
							columnNumber: 13
						}, this),
						/* @__PURE__ */ _jsxDEV("h2", {
							className: "mt-1 shrink-0 font-display text-3xl font-semibold tracking-tight",
							children: ui.playMode === "coins" ? ui.results[0]?.isPlayer ? "Most coins" : `${ordinal(ui.place)} — ${ui.coins} coins` : ui.playMode === "gp" && ui.cupDone ? ui.results[0]?.isPlayer ? "Cup champion" : `${ordinal(ui.results.find((r) => r.isPlayer)?.place ?? ui.place)} overall` : ui.results[0]?.isPlayer ? `${guestName(ui.playerName) || ui.playerName} wins` : `${ordinal(ui.place)} place`
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1449,
							columnNumber: 13
						}, this),
						/* @__PURE__ */ _jsxDEV("ol", {
							className: "results-finish mt-4 min-h-0 flex-1 space-y-1.5 overflow-y-auto",
							children: ui.results.map((r) => /* @__PURE__ */ _jsxDEV("li", {
								className: `results-finish-row flex items-center justify-between rounded-lg px-3 py-2.5 ${r.isPlayer ? "results-finish-you bg-elevated ring-1 ring-accent/55" : "bg-bg/40"}`,
								children: [/* @__PURE__ */ _jsxDEV("span", {
									className: "min-w-0 text-[15px] font-medium text-fg",
									children: [
										/* @__PURE__ */ _jsxDEV("span", {
											className: `results-finish-place mr-2.5 inline-block tabular-nums ${r.place <= 3 ? "text-accent" : "text-muted"}`,
											children: ordinal(r.place)
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1471,
											columnNumber: 21
										}, this),
										showName(r.name),
										r.isPlayer && /* @__PURE__ */ _jsxDEV("span", {
											className: "ml-2 text-[11px] font-semibold tracking-[0.16em] text-accent uppercase",
											children: "you"
										}, void 0, false, {
											fileName: _jsxFileName,
											lineNumber: 1476,
											columnNumber: 23
										}, this)
									]
								}, void 0, true, {
									fileName: _jsxFileName,
									lineNumber: 1470,
									columnNumber: 19
								}, this), /* @__PURE__ */ _jsxDEV("span", {
									className: "ml-3 shrink-0 font-mono text-[15px] tabular-nums text-fg/90",
									children: ui.playMode === "coins" ? `${r.coins}` : ui.playMode === "gp" ? `${r.cupPts ?? 0} pts` : fmt(r.time)
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1479,
									columnNumber: 19
								}, this)]
							}, r.id, true, {
								fileName: _jsxFileName,
								lineNumber: 1464,
								columnNumber: 17
							}, this))
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1462,
							columnNumber: 13
						}, this),
						/* @__PURE__ */ _jsxDEV("p", {
							className: "mt-3 flex shrink-0 items-center gap-2 text-sm text-muted",
							children: [
								/* @__PURE__ */ _jsxDEV("img", {
									src: "/sprites/coin.png",
									alt: "",
									className: "h-5 w-5 object-contain"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1486,
									columnNumber: 15
								}, this),
								ui.coins,
								" coins",
								ui.best === null ? "" : ui.playMode === "coins" ? ` · best ${ui.best}` : ` · best ${fmt(ui.best)}`
							]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1485,
							columnNumber: 13
						}, this),
						rows.length > 0 && /* @__PURE__ */ _jsxDEV("div", {
							className: "results-board mt-3 min-h-0 flex-[0.85] overflow-hidden rounded-lg border border-line-strong bg-[#0a0b10] p-3 shadow-inner sm:p-3.5",
							children: [/* @__PURE__ */ _jsxDEV("p", {
								className: "results-board-title shrink-0 text-xs font-semibold tracking-[0.22em] text-[#f4d48a] uppercase sm:text-sm",
								children: "Leaderboard"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1492,
								columnNumber: 17
							}, this), /* @__PURE__ */ _jsxDEV("div", {
								className: "mt-2 min-h-0 max-h-[9.5rem] overflow-y-auto sm:max-h-[11rem]",
								children: /* @__PURE__ */ _jsxDEV(BoardList, {
									rows: rows.slice(0, 8),
									playMode: ui.playMode,
									you: showName(ui.playerName),
									variant: "results"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1496,
									columnNumber: 19
								}, this)
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1495,
								columnNumber: 17
							}, this)]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1491,
							columnNumber: 15
						}, this),
						/* @__PURE__ */ _jsxDEV("div", {
							className: "mt-4 flex shrink-0 gap-2",
							children: [/* @__PURE__ */ _jsxDEV("button", {
								type: "button",
								onClick: start,
								className: "min-h-11 flex-1 rounded-md bg-fg px-4 text-sm font-semibold text-accent-fg shadow-[0_6px_18px_rgba(242,238,230,0.18)]",
								children: ui.playMode === "gp" && !ui.cupDone ? `Next: ${TRACKS[ui.cupRound]?.name ?? "next board"}` : ui.playMode === "gp" ? "New cup" : "Race again"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1501,
								columnNumber: 15
							}, this), /* @__PURE__ */ _jsxDEV("button", {
								type: "button",
								onClick: quitMenu,
								className: "min-h-11 rounded-md border border-line-strong px-4 text-sm font-medium hover:bg-elevated",
								children: "Menu"
							}, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 1508,
								columnNumber: 15
							}, this)]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1500,
							columnNumber: 13
						}, this)
					]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1445,
					columnNumber: 11
				}, this)
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1444,
				columnNumber: 9
			}, this)
		]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 826,
		columnNumber: 5
	}, this);
}
function LobbyPanel({ code, live, onCode, onLive, onClose, onStart, shipId, onShip, picks, canStart, cpuRacers, onCpuRacers }) {
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "mt-3 rounded-lg border border-line bg-surface/85 p-3 text-left",
		children: [/* @__PURE__ */ _jsxDEV("div", {
			className: "flex items-center justify-between gap-2",
			children: [/* @__PURE__ */ _jsxDEV("p", {
				className: "text-xs font-medium tracking-wide text-muted uppercase",
				children: "Casual lobby"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1549,
				columnNumber: 9
			}, this), /* @__PURE__ */ _jsxDEV("button", {
				type: "button",
				className: "text-xs text-muted hover:text-fg",
				onClick: onClose,
				children: "Close"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1550,
				columnNumber: 9
			}, this)]
		}, void 0, true, {
			fileName: _jsxFileName,
			lineNumber: 1548,
			columnNumber: 7
		}, this), live ? /* @__PURE__ */ _jsxDEV("div", {
			className: "mt-2 space-y-2",
			children: [
				/* @__PURE__ */ _jsxDEV("p", {
					className: "text-xs text-muted",
					children: [
						"Room ",
						/* @__PURE__ */ _jsxDEV("span", {
							className: "text-fg",
							children: ["drr-", code || "rally"]
						}, void 0, true, {
							fileName: _jsxFileName,
							lineNumber: 1557,
							columnNumber: 18
						}, this),
						" · same code on both phones."
					]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1556,
					columnNumber: 11
				}, this),
				/* @__PURE__ */ _jsxDEV(ShipPicker, {
					shipId,
					onPick: onShip,
					picks
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1559,
					columnNumber: 11
				}, this),
				/* @__PURE__ */ _jsxDEV("p", {
					className: "text-[11px] text-subtle",
					children: canStart ? "Host — start when linked." : "Wait for the host to start."
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1560,
					columnNumber: 11
				}, this),
				canStart ? /* @__PURE__ */ _jsxDEV("button", {
					type: "button",
					className: `rounded-md border px-3 py-1.5 text-xs ${cpuRacers ? "border-line text-muted" : "border-fg text-fg"}`,
					onClick: () => onCpuRacers(!cpuRacers),
					children: ["CPU racers ", cpuRacers ? "on" : "off"]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1564,
					columnNumber: 13
				}, this) : /* @__PURE__ */ _jsxDEV("p", {
					className: "text-[11px] text-subtle",
					children: cpuRacers ? "CPU on" : "Humans only"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1572,
					columnNumber: 13
				}, this),
				/* @__PURE__ */ _jsxDEV("div", {
					className: "flex gap-2",
					children: [canStart ? /* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						className: "rounded-md bg-fg px-3 py-1.5 text-sm font-semibold text-accent-fg",
						onClick: onStart,
						children: "Start together"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1576,
						columnNumber: 15
					}, this) : /* @__PURE__ */ _jsxDEV("span", {
						className: "rounded-md border border-line px-3 py-1.5 text-sm text-muted",
						children: "Wait for host"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1580,
						columnNumber: 15
					}, this), /* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						className: "rounded-md border border-line px-3 py-1.5 text-xs text-muted",
						onClick: () => onLive(false),
						children: "Leave"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 1582,
						columnNumber: 13
					}, this)]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1574,
					columnNumber: 11
				}, this)
			]
		}, void 0, true, {
			fileName: _jsxFileName,
			lineNumber: 1555,
			columnNumber: 9
		}, this) : /* @__PURE__ */ _jsxDEV("div", {
			className: "mt-2 flex gap-2",
			children: [/* @__PURE__ */ _jsxDEV("input", {
				value: code,
				onChange: (e) => onCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16)),
				className: "min-w-0 flex-1 rounded-md border border-line bg-elevated px-2 py-1.5 text-sm",
				placeholder: "room code"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1589,
				columnNumber: 11
			}, this), /* @__PURE__ */ _jsxDEV("button", {
				type: "button",
				className: "rounded-md bg-fg px-3 py-1.5 text-sm font-semibold text-accent-fg",
				onClick: () => onLive(true),
				children: "Join"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1595,
				columnNumber: 11
			}, this)]
		}, void 0, true, {
			fileName: _jsxFileName,
			lineNumber: 1588,
			columnNumber: 9
		}, this)]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 1547,
		columnNumber: 5
	}, this);
}
function ShipPicker({ shipId, onPick, picks }) {
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "mt-2",
		children: [
			/* @__PURE__ */ _jsxDEV("p", {
				className: "menu-label mb-1 text-center",
				children: "Your ship"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1615,
				columnNumber: 7
			}, this),
			/* @__PURE__ */ _jsxDEV("div", {
				className: "menu-ships-wrap relative",
				children: [/* @__PURE__ */ _jsxDEV("div", {
					className: "menu-ships grid grid-cols-5 gap-1.5",
					onScroll: (e) => {
						const t = e.currentTarget;
						const p = t.parentElement;
						if (!p) return;
						p.toggleAttribute("data-end", t.scrollLeft + t.clientWidth >= t.scrollWidth - 4);
						p.toggleAttribute("data-start", t.scrollLeft > 4);
					},
					children: SHIPS.map((s) => {
						const taken = Object.values(picks).filter((p) => p.sprite === s.id);
						const on = shipId === s.id;
						return /* @__PURE__ */ _jsxDEV("button", {
							type: "button",
							onClick: () => onPick(s.id),
							className: `menu-ship flex flex-col items-center rounded-md border px-1 py-1.5 ${on ? "menu-ship-on" : ""}`,
							children: [
								/* @__PURE__ */ _jsxDEV("img", {
									src: s.src,
									alt: s.name,
									className: "h-10 w-auto object-contain sm:h-12"
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1637,
									columnNumber: 15
								}, this),
								/* @__PURE__ */ _jsxDEV("span", {
									className: "mt-0.5 text-[9px] text-fg",
									children: s.name
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1638,
									columnNumber: 15
								}, this),
								taken.length > 0 && /* @__PURE__ */ _jsxDEV("span", {
									className: "max-w-full truncate text-[8px] text-subtle",
									children: taken.map((p) => p.name).join(", ")
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 1639,
									columnNumber: 36
								}, this)
							]
						}, s.id, true, {
							fileName: _jsxFileName,
							lineNumber: 1631,
							columnNumber: 13
						}, this);
					})
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1617,
					columnNumber: 7
				}, this), /* @__PURE__ */ _jsxDEV("span", {
					className: "menu-ships-hint",
					"aria-hidden": "true",
					children: "›"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1644,
					columnNumber: 7
				}, this)]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 1616,
				columnNumber: 7
			}, this),
			/* @__PURE__ */ _jsxDEV(BikePick, { selShip: shipId }, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1646,
				columnNumber: 7
			}, this)
		]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 1614,
		columnNumber: 5
	}, this);
}
const BIKE_GLB = {
	rocket: "dogelon-rocket",
	v3: "dogelon-rocket-v3",
	old: "dogelon-rocket-old",
	bikeA: "dogelon"
};
function loadBike() {
	try {
		const b = localStorage.getItem("drr-bike");
		return b && b in BIKE_GLB ? b : "rocket";
	} catch {
		return "rocket";
	}
}
const BIKE_PREVIEW_ID = {
	rocket: "dogelon",
	v3: "dogelon-v3",
	old: "dogelon-old",
	bikeA: "dogelon-bikeA"
};
function previewIdFor(shipId, bike) {
	return shipId === "dogelon" ? BIKE_PREVIEW_ID[bike] : shipId;
}
function BikePick({ selShip = "dogelon" }) {
	const [bike, setBike] = useState("rocket");
	const [failed, setFailed] = useState(false);
	const boxRef = useRef(null);
	const hangarRef = useRef(null);
	useEffect(() => setBike(loadBike()), []);
	useEffect(() => {
		const el = boxRef.current;
		if (!el) return;
		let live = true;
		void import("/src/game/shipPreview.ts").then(({ mountShipPreview }) => {
			if (!live || !boxRef.current) return;
			hangarRef.current = mountShipPreview(boxRef.current, previewIdFor(selShip, loadBike()), { onError: () => setFailed(true) });
		});
		return () => {
			live = false;
			hangarRef.current?.dispose();
			hangarRef.current = null;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	useEffect(() => {
		setFailed(false);
		hangarRef.current?.setShip(previewIdFor(selShip, bike));
	}, [selShip, bike]);
	const pick = (b) => {
		setBike(b);
		setFailed(false);
		try {
			localStorage.setItem("drr-bike", b);
		} catch {}
		hangarRef.current?.setShip(previewIdFor(selShip, b));
	};
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "mt-2",
		"data-bike-pick": bike,
		children: [
			/* @__PURE__ */ _jsxDEV("p", {
				className: "mb-1 text-center text-[10px] tracking-wide text-muted uppercase",
				children: selShip === "dogelon" ? "Dogelon ride" : "Hangar"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1702,
				columnNumber: 7
			}, this),
			/* @__PURE__ */ _jsxDEV("div", {
				className: "ship-preview-slot relative mx-auto w-full overflow-hidden rounded-md",
				children: [/* @__PURE__ */ _jsxDEV("div", {
					ref: boxRef,
					className: "absolute inset-0"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1704,
					columnNumber: 9
				}, this), failed && /* @__PURE__ */ _jsxDEV("img", {
					src: SHIPS.find((s) => s.id === selShip)?.src ?? "/sprites/ship-dogelon.png",
					alt: "",
					className: "absolute inset-0 m-auto h-24 w-auto object-contain"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 1705,
					columnNumber: 20
				}, this)]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 1703,
				columnNumber: 7
			}, this),
			selShip === "dogelon" && /* @__PURE__ */ _jsxDEV("div", {
				className: "mt-1.5 grid grid-cols-4 gap-1.5",
				children: [
					"rocket",
					"v3",
					"old",
					"bikeA"
				].map((b) => /* @__PURE__ */ _jsxDEV("button", {
					type: "button",
					"data-bike": b,
					onClick: () => pick(b),
					className: `rounded-md border px-1 py-1 text-[11px] ${bike === b ? "border-[#ffb547] bg-[rgba(60,40,20,0.45)] text-[#ffb547] shadow-[0_0_12px_rgba(255,181,71,0.45)]" : "border-[rgba(90,200,255,0.28)] bg-[rgba(14,24,46,0.55)] text-[#a9cde6]"}`,
					children: {
						rocket: "Rocket",
						v3: "Rocket v3",
						old: "Rocket (old)",
						bikeA: "Bike A"
					}[b]
				}, b, false, {
					fileName: _jsxFileName,
					lineNumber: 1709,
					columnNumber: 11
				}, this))
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 1707,
				columnNumber: 33
			}, this)
		]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 1701,
		columnNumber: 5
	}, this);
}
// [drive-feel glb] end
function NetLink({ room, name, sprite, color, trackId, playMode, laps, cupRound, cupDone, mode, game, fireRef, onPicks, onHost, onNeedRotate, aiRacers, onAiRacers }) {
	const p2p = useP2PRoom({
		room,
		name
	});
	const seen = useRef(new Set());
	const picks = useRef({});
	const armed = useRef(new Set());
	const arming = useRef(false);
	const armTimer = useRef(0);
	const finishArm = useRef(null);
	const p2pRef = useRef(p2p);
	p2pRef.current = p2p;
	const modeRef = useRef(mode);
	modeRef.current = mode;
	const isRoomHost = (() => {
		const ids = [p2p.selfId, ...p2p.peers.filter((p) => p.connectionState === "connected").map((p) => p.id)];
		return ids.slice().sort()[0] === p2p.selfId;
	})();
	const hostRef = useRef(isRoomHost);
	hostRef.current = isRoomHost;
	useEffect(() => {
		onHost(isRoomHost);
	}, [isRoomHost, onHost]);
	const buildGo = () => ({
		t: "go",
		trackId,
		playMode,
		laps,
		seed: Math.random() * 1e9 | 0,
		startAt: 0,
		cupRound: playMode === "gp" ? mode === "results" && cupRound > 0 && cupRound < 3 && !cupDone ? cupRound + 1 : 1 : undefined,
		aiRacers
	});
	const launchHost = (go) => {
		const rtts = p2pRef.current.peers.map((p) => p.rttMs).filter((n) => typeof n === "number" && n > 0);
		const delay = rtts.length ? Math.min(80, Math.max(16, Math.max(...rtts) / 2)) : 40;
		window.setTimeout(() => {
			game.applyGo(go, true);
			p2pRef.current.broadcast(game.getPose());
			const pack = game.getPack();
			if (pack) p2pRef.current.broadcast(pack);
		}, delay);
	};
	const fire = () => {
		if (modeRef.current === "race" || modeRef.current === "countdown" || game.isNetGuest() || !hostRef.current) return;
		const go = buildGo();
		const live = p2p.peers.filter((p) => p.connectionState === "connected");
		if (live.length === 0) {
			p2p.send(go);
			launchHost(go);
			return;
		}
		if (arming.current) return;
		arming.current = true;
		armed.current = new Set();
		const finish = () => {
			if (!arming.current) return;
			arming.current = false;
			if (armTimer.current) window.clearTimeout(armTimer.current);
			armTimer.current = 0;
			finishArm.current = null;
			p2p.send(go);
			launchHost(go);
		};
		finishArm.current = finish;
		p2p.send({
			...go,
			t: "arm"
		});
		armTimer.current = window.setTimeout(finish, 800);
	};
	useEffect(() => {
		fireRef.current = fire;
		return () => {
			fireRef.current = null;
		};
	});
	useEffect(() => {
		game.setSelfId(p2p.selfId);
	}, [game, p2p.selfId]);
	useEffect(() => {
		game.setNetEvent((ev) => p2p.send(ev));
		return () => game.setNetEvent(null);
	}, [p2p, game]);
	useEffect(() => {
		game.setOnline(true);
		return () => game.setOnline(false);
	}, [game]);
	const dummyPose = (n, s, c) => ({
		t: "pose",
		name: n,
		sprite: s,
		color: c,
		x: .2,
		z: 0,
		speed: 0,
		hop: 0,
		heading: 0,
		lean: 0,
		coins: 0,
		lap: 0,
		finished: false,
		falling: 0,
		spinout: 0,
		item: null
	});
	useEffect(() => p2p.onMessage((from, data) => {
		const msg = data;
		if (msg?.t === "pose") game.ingestRemote(from, data);
		if (msg?.t === "item") game.ingestItem(from, data);
		if (msg?.t === "pack") {
			for (const r of msg.racers ?? []) if (r?.id) game.ingestRemote(r.id, r.pose);
		}
		if (msg?.t === "opt" && typeof msg.aiRacers === "boolean") {
			onAiRacers(msg.aiRacers);
		}
		if (msg?.t === "pick" && msg.sprite) {
			picks.current = {
				...picks.current,
				[from]: {
					name: msg.name || from,
					sprite: msg.sprite
				}
			};
			onPicks({ ...picks.current });
			if (modeRef.current === "title" || modeRef.current === "howto") game.ingestRemote(from, dummyPose(msg.name || from, msg.sprite, msg.color || "#c9a227"));
		}
		if (msg?.t === "arm") {
			if (arming.current || game.isNetHost()) return;
			if (modeRef.current === "race" || modeRef.current === "countdown") return;
			game.primeNet(data);
			p2p.send({ t: "armed" });
		}
		if (msg?.t === "armed") {
			armed.current.add(from);
			const need = p2pRef.current.peers.filter((p) => p.connectionState === "connected").map((p) => p.id);
			if (need.length && need.every((id) => armed.current.has(id))) finishArm.current?.();
		}
		if (msg?.t === "go") {
			if (arming.current || game.isNetHost()) return;
			if (modeRef.current === "race" || modeRef.current === "countdown") return;
			if (window.innerHeight > window.innerWidth + 48) onNeedRotate();
			game.applyGo(data, false);
		}
	}), [
		p2p,
		game,
		onNeedRotate,
		onPicks,
		onAiRacers
	]);
	useEffect(() => {
		if (!isRoomHost) return;
		p2p.send({
			t: "opt",
			aiRacers
		});
	}, [
		p2p,
		isRoomHost,
		aiRacers
	]);
	useEffect(() => {
		p2p.send({
			t: "pick",
			name,
			sprite,
			color
		});
	}, [
		p2p,
		name,
		sprite,
		color,
		p2p.peers.length
	]);
	useEffect(() => {
		game.setNetTick(() => {
			if (modeRef.current !== "race" && modeRef.current !== "countdown" && modeRef.current !== "results") return;
			p2p.broadcast(game.getPose());
			const pack = game.getPack();
			if (pack) p2p.broadcast(pack);
		});
		return () => game.setNetTick(null);
	}, [p2p, game]);
	useEffect(() => {
		const live = new Set(p2p.peers.map((p) => p.id));
		for (const id of seen.current) {
			if (!live.has(id)) {
				game.dropRemote(id);
				delete picks.current[id];
				onPicks({ ...picks.current });
			}
		}
		seen.current = live;
	}, [
		p2p.peers,
		game,
		onPicks
	]);
	if (mode === "title" || mode === "howto") {
		return /* @__PURE__ */ _jsxDEV("p", {
			className: "pointer-events-none absolute right-3 top-[max(0.6rem,env(safe-area-inset-top))] z-20 text-[10px] text-muted",
			children: p2p.joined ? `linked · ${p2p.peers.filter((p) => p.connectionState === "connected").length} ready` : "linking…"
		}, void 0, false, {
			fileName: _jsxFileName,
			lineNumber: 1942,
			columnNumber: 7
		}, this);
	}
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "pointer-events-none absolute left-3 top-[max(0.6rem,env(safe-area-inset-top))] z-20 rounded-md border border-line bg-surface/80 px-2 py-1 text-[10px] text-muted",
		children: [
			"LIVE ",
			p2p.joined ? "·" : "…",
			" ",
			p2p.peers.filter((p) => p.connectionState === "connected").length + 1
		]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 1950,
		columnNumber: 5
	}, this);
}
function BoardList({ rows, playMode, you, variant = "default" }) {
	const results = variant === "results";
	return /* @__PURE__ */ _jsxDEV("ol", {
		className: results ? "results-board-list space-y-1" : "mt-2 space-y-1",
		children: rows.map((r, i) => {
			const name = showName(r.name);
			const mine = name === you;
			return /* @__PURE__ */ _jsxDEV("li", {
				className: results ? `results-board-row flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] sm:text-sm ${mine ? "results-board-you bg-elevated text-fg ring-1 ring-accent/50" : "bg-surface/60 text-fg/90"}` : `flex items-center justify-between rounded-md px-2.5 py-2 text-sm ${mine ? "bg-elevated text-fg ring-1 ring-accent/40" : "text-muted"}`,
				children: [/* @__PURE__ */ _jsxDEV("span", {
					className: "min-w-0 truncate font-medium",
					children: [
						/* @__PURE__ */ _jsxDEV("span", {
							className: `mr-2.5 inline-block min-w-[1.25rem] font-mono tabular-nums ${i < 3 ? "text-accent" : results ? "text-fg/70" : "text-muted"}`,
							children: i + 1
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1987,
							columnNumber: 15
						}, this),
						name,
						mine && /* @__PURE__ */ _jsxDEV("span", {
							className: "ml-1.5 text-[10px] font-semibold tracking-[0.16em] text-accent uppercase sm:text-[11px]",
							children: "you"
						}, void 0, false, {
							fileName: _jsxFileName,
							lineNumber: 1996,
							columnNumber: 17
						}, this)
					]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 1986,
					columnNumber: 13
				}, this), /* @__PURE__ */ _jsxDEV("span", {
					className: `ml-3 shrink-0 font-mono tabular-nums ${results ? "text-fg" : ""}`,
					children: playMode === "coins" ? `${r.coins}` : fmt(r.timeSec)
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2001,
					columnNumber: 13
				}, this)]
			}, r.id, true, {
				fileName: _jsxFileName,
				lineNumber: 1974,
				columnNumber: 11
			}, this);
		})
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 1969,
		columnNumber: 5
	}, this);
}
function BoardPanel({ rows, playMode, trackName, you, onClose }) {
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "board-panel mt-3 rounded-lg border border-line-strong bg-[#0a0b10]/95 p-3.5 text-left shadow-[inset_0_1px_0_rgba(244,212,138,0.08)]",
		children: [
			/* @__PURE__ */ _jsxDEV("div", {
				className: "flex items-center justify-between gap-2",
				children: [/* @__PURE__ */ _jsxDEV("p", {
					className: "text-xs font-semibold tracking-[0.2em] text-[#f4d48a] uppercase sm:text-sm",
					children: ["Leaderboard · ", trackName]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 2027,
					columnNumber: 9
				}, this), /* @__PURE__ */ _jsxDEV("button", {
					type: "button",
					className: "text-xs font-medium text-muted hover:text-fg",
					onClick: onClose,
					children: "Close"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2030,
					columnNumber: 9
				}, this)]
			}, void 0, true, {
				fileName: _jsxFileName,
				lineNumber: 2026,
				columnNumber: 7
			}, this),
			/* @__PURE__ */ _jsxDEV("p", {
				className: "mt-1 text-[11px] tracking-wide text-muted uppercase",
				children: playMode === "gp" ? "Grand Prix" : playMode === "trial" ? "Time Trial" : "Coin Hunt"
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 2034,
				columnNumber: 7
			}, this),
			rows.length === 0 ? /* @__PURE__ */ _jsxDEV("p", {
				className: "mt-3 text-sm text-muted",
				children: "Finish a race to post a time."
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 2038,
				columnNumber: 9
			}, this) : /* @__PURE__ */ _jsxDEV("div", {
				className: "mt-1 max-h-52 overflow-y-auto",
				children: /* @__PURE__ */ _jsxDEV(BoardList, {
					rows,
					playMode,
					you
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2041,
					columnNumber: 11
				}, this)
			}, void 0, false, {
				fileName: _jsxFileName,
				lineNumber: 2040,
				columnNumber: 9
			}, this)
		]
	}, void 0, true, {
		fileName: _jsxFileName,
		lineNumber: 2025,
		columnNumber: 5
	}, this);
}
/* ── Arcade HUD final: 3D Spike results + leaderboard (gold / dark chrome) ── */
const FACE_SRC = {
	player: "/hud-l3c/face_dogelon.png",
	dogelon: "/hud-l3c/face_dogelon.png",
	elon: "/hud-l3c/face_elon.png",
	saylor: "/hud-l3c/face_saylor.png",
	cz: "/hud-l3c/face_cz.png",
	coinbase: "/hud-l3c/face_coinbase.png"
};
function RacerFace({ id, you }) {
	const src = FACE_SRC[id];
	return /* @__PURE__ */ _jsxDEV("span", {
		className: `res-med ${you ? "res-med-you" : ""}`,
		children: src ? /* @__PURE__ */ _jsxDEV("img", {
			src,
			alt: ""
		}, void 0, false, {
			fileName: _jsxFileName,
			lineNumber: 2063,
			columnNumber: 14
		}, this) : /* @__PURE__ */ _jsxDEV("span", {
			className: "res-paw",
			children: "🐾"
		}, void 0, false, {
			fileName: _jsxFileName,
			lineNumber: 2063,
			columnNumber: 41
		}, this)
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 2062,
		columnNumber: 5
	}, this);
}
function courseHue(theme) {
	if (theme === "europa" || theme === "hyperlane" || theme === "comet" || theme === "belt") return "teal";
	if (theme === "starbridge") return "magenta";
	return "gold";
}
/** The prize-giving, shown over the results once a cup is finished. */
function CupPodium({ rows, cup, onDone }) {
	const host = useRef(null);
	useEffect(() => {
		let pod = null;
		let live = true;
		import("@/game/front/podium").then((m) => {
			if (live && host.current) pod = m.mountPodium(host.current, { rows, cup, onDone });
		}).catch(() => live && onDone());
		return () => {
			live = false;
			pod?.dispose();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return <div ref={host} className="absolute inset-0 z-[70]" data-spike-screen="podium" />;
}
function SpikeResults({ r, onNext, onMenu }) {
	const [podium, setPodium] = useState(true);
	const cup = SPIKE_CUPS.find((c) => c.id === r.cupId) ?? SPIKE_CUPS[0];
	const cupDone = r.mode === "gp" && r.round >= cup.tracks.length;
	const cupWin = cupDone && r.cup[0]?.isPlayer;
	const you = r.racers.find((x) => x.isPlayer);
	const playerPts = r.racePts[you?.id ?? ""] ?? r.racePts.player ?? 0;
	const cupPts = r.cup.find((c) => c.isPlayer)?.pts ?? playerPts;
	const stand = r.racers.slice().sort((a, b) => a.place - b.place);
	const headline = r.mode === "trial" ? fmt(r.time) : r.mode === "gp" && cupDone ? cupWin ? "Champion" : ordinal(Math.max(1, r.cup.findIndex((c) => c.isPlayer) + 1)) : ordinal(r.place);
	const stat = r.mode === "coins" ? `${r.coins} coins` : r.mode === "gp" ? cupDone ? `${cupPts} cup pts` : `+${playerPts} pts · ${fmt(r.time)}` : `${r.coins} coins`;
	const nextLabel = r.mode === "gp" ? r.round < cup.tracks.length ? `Next · ${SPIKE_THEME_NAME[cup.tracks[r.round] ?? "station"]}` : "New cup" : "Race again";
	if (cupDone && podium) {
		const rows = r.cup.map((c) => ({ id: c.isPlayer ? pickedRacer().id : c.id, name: c.isPlayer ? pickedRacer().name : c.name, points: c.pts, me: !!c.isPlayer }));
		return <CupPodium rows={rows} cup={`${cup.name} Cup`} onDone={() => setPodium(false)} />;
	}
	return (
		<div className={`res-screen res-hue-${courseHue(r.theme)} absolute inset-0 z-[60] grid place-items-center p-2`} data-spike-screen="results">
			<div className="res-card">
				<p className="res-kicker">
					{r.themeLabel}
					{" · "}
					{r.mode === "gp" ? (cupDone ? `${cup.name} cup` : `Race ${r.round} of ${cup.tracks.length}`) : MODE_LABEL[r.mode]}
				</p>
				<h2 className="res-place">{headline}</h2>
				<p className="res-stat">
					{stat}
					{r.newRecord ? <span className="res-record">New record</span> : null}
				</p>
				{r.mode === "trial" && r.lapSplits.length > 0 ? (
					<ol className="res-list">
						{r.lapSplits.map((t, i) => (
							<li key={i} className={r.bestLap != null && Math.abs(t - r.bestLap) < 1e-6 ? "res-you" : ""}>
								<span className="res-pos">{i + 1}</span>
								<span className="res-name">Lap {i + 1}</span>
								<span className="res-meta">{fmt(t)}</span>
							</li>
						))}
					</ol>
				) : null}
				{r.mode !== "trial" ? (
					<ol className="res-list">
						{stand.map((row) => (
							<li key={row.id} className={row.isPlayer ? "res-you" : ""}>
								<span className="res-pos">{row.place}</span>
								<span className="res-name">{row.name}{row.isPlayer ? " · you" : ""}</span>
								<span className="res-meta">{r.mode === "coins" ? row.coins : r.mode === "gp" ? `+${r.racePts[row.id] ?? 0}` : fmt(row.time)}</span>
							</li>
						))}
					</ol>
				) : null}
				<div className="res-actions">
					<button type="button" className="res-go" onClick={onNext} autoFocus data-spk-next>{nextLabel}</button>
					<button type="button" className="res-quiet" onClick={onMenu} data-spk-menu>Menu</button>
				</div>
			</div>
		</div>
	);
}

function SpikeBoard({ rows, sel, onSel, you, highlight, onBack, backLabel, onMenu }) {
	const hiKey = (row) => highlight !== null && row.name === you && (sel.mode === "coins" ? row.coins === highlight.coins : Math.abs(row.timeSec - Math.round(highlight.time * 100) / 100) < .011);
	let marked = false;
	return /* @__PURE__ */ _jsxDEV("div", {
		className: "res-screen absolute inset-0 z-[65] grid place-items-center p-3",
		"data-spike-screen": "leaderboard",
		children: /* @__PURE__ */ _jsxDEV("div", {
			className: "pz-panel w-full max-w-2xl",
			children: [
				/* @__PURE__ */ _jsxDEV("div", { children: [/* @__PURE__ */ _jsxDEV("p", {
					className: "res-kicker",
					children: "Best times"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2200,
					columnNumber: 11
				}, this), /* @__PURE__ */ _jsxDEV("h2", {
					className: "pz-title",
					children: "Leaderboard"
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2201,
					columnNumber: 11
				}, this)] }, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 2199,
					columnNumber: 9
				}, this),
				/* @__PURE__ */ _jsxDEV("div", {
					className: "mt-3 grid grid-cols-3 gap-2",
					role: "tablist",
					"aria-label": "Mode",
					children: [
						"gp",
						"trial",
						"coins"
					].map((m) => /* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						role: "tab",
						"aria-selected": sel.mode === m,
						className: `pz-btn ${sel.mode === m ? "pz-btn-gold" : ""}`,
						onClick: () => onSel({
							...sel,
							mode: m
						}),
						children: MODE_LABEL[m]
					}, m, false, {
						fileName: _jsxFileName,
						lineNumber: 2205,
						columnNumber: 13
					}, this))
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2203,
					columnNumber: 9
				}, this),
				/* @__PURE__ */ _jsxDEV("div", {
					className: "spk-tabs spk-tabs-sm",
					role: "tablist",
					"aria-label": "Track",
					children: SPIKE_PICKS.map((id) => /* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						role: "tab",
						"aria-selected": sel.theme === id,
						className: `spk-tab ${sel.theme === id ? "spk-tab-on" : ""}`,
						onClick: () => onSel({
							...sel,
							theme: id
						}),
						children: SPIKE_THEME_NAME[id]
					}, id, false, {
						fileName: _jsxFileName,
						lineNumber: 2212,
						columnNumber: 13
					}, this))
				}, void 0, false, {
					fileName: _jsxFileName,
					lineNumber: 2210,
					columnNumber: 9
				}, this),
				/* @__PURE__ */ _jsxDEV("div", {
					className: "spk-board",
					children: [/* @__PURE__ */ _jsxDEV("div", {
						className: "spk-board-hdr",
						children: [
							/* @__PURE__ */ _jsxDEV("span", { children: "#" }, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 2219,
								columnNumber: 13
							}, this),
							/* @__PURE__ */ _jsxDEV("span", { children: "Racer" }, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 2220,
								columnNumber: 13
							}, this),
							/* @__PURE__ */ _jsxDEV("span", { children: sel.mode === "coins" ? "Coins" : "Time" }, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 2221,
								columnNumber: 13
							}, this),
							/* @__PURE__ */ _jsxDEV("span", { children: sel.mode === "coins" ? "Time" : "Coins" }, void 0, false, {
								fileName: _jsxFileName,
								lineNumber: 2222,
								columnNumber: 13
							}, this)
						]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 2218,
						columnNumber: 11
					}, this), rows.length === 0 ? /* @__PURE__ */ _jsxDEV("p", {
						className: "spk-empty",
						children: [
							"No times yet. Finish a ",
							MODE_LABEL[sel.mode],
							" run on ",
							SPIKE_THEME_NAME[sel.theme],
							" to post one."
						]
					}, void 0, true, {
						fileName: _jsxFileName,
						lineNumber: 2225,
						columnNumber: 13
					}, this) : rows.slice(0, 10).map((row, i) => {
						const hi = !marked && hiKey(row);
						if (hi) marked = true;
						return /* @__PURE__ */ _jsxDEV("div", {
							className: `spk-board-row ${hi ? "spk-row-you" : row.name === you ? "spk-row-me" : ""}`,
							children: [
								/* @__PURE__ */ _jsxDEV("span", {
									className: `spk-row-pos spk-place-${Math.min(i + 1, 4)}`,
									children: ordinal(i + 1)
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 2232,
									columnNumber: 19
								}, this),
								/* @__PURE__ */ _jsxDEV("span", {
									className: "spk-row-name",
									children: row.name
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 2233,
									columnNumber: 19
								}, this),
								/* @__PURE__ */ _jsxDEV("span", {
									className: "spk-board-main",
									children: sel.mode === "coins" ? row.coins : fmt(row.timeSec)
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 2234,
									columnNumber: 19
								}, this),
								/* @__PURE__ */ _jsxDEV("span", {
									className: "spk-board-alt",
									children: sel.mode === "coins" ? fmt(row.timeSec) : row.coins
								}, void 0, false, {
									fileName: _jsxFileName,
									lineNumber: 2235,
									columnNumber: 19
								}, this)
							]
						}, `${row.id}-${i}`, true, {
							fileName: _jsxFileName,
							lineNumber: 2231,
							columnNumber: 17
						}, this);
					})]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 2217,
					columnNumber: 9
				}, this),
				/* @__PURE__ */ _jsxDEV("div", {
					className: "res-actions mt-3",
					children: [/* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						className: "pz-btn pz-btn-gold",
						onClick: onBack,
						autoFocus: true,
						"data-spk-back": true,
						children: backLabel
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 2242,
						columnNumber: 11
					}, this), onMenu && /* @__PURE__ */ _jsxDEV("button", {
						type: "button",
						className: "pz-btn",
						onClick: onMenu,
						children: "Menu"
					}, void 0, false, {
						fileName: _jsxFileName,
						lineNumber: 2246,
						columnNumber: 13
					}, this)]
				}, void 0, true, {
					fileName: _jsxFileName,
					lineNumber: 2241,
					columnNumber: 9
				}, this)
			]
		}, void 0, true, {
			fileName: _jsxFileName,
			lineNumber: 2198,
			columnNumber: 7
		}, this)
	}, void 0, false, {
		fileName: _jsxFileName,
		lineNumber: 2197,
		columnNumber: 5
	}, this);
}
