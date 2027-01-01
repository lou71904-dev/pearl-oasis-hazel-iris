/** The Dogelons who work in the factories. A few bodies, made once, stand at whichever jobs are closest to you. */
import * as THREE from "three";
import { CAST, type Folk } from "./cast";
import { Dogelon, getStock, type Style } from "./dogelons";
import type { D3, Globe } from "./globe";
import type { Site } from "./sites";
import { SITES } from "./sites";
import type { Post, Structures } from "./structures";

type Hand = { folk: Folk; me: Dogelon; blob: THREE.Mesh; post: Post | null; head: number; hi: number; told: number };
type IO = { meets?: (d: D3, alt: number) => boolean; globe: Globe; base: string; phone: boolean; built: () => Structures | null };
const RAD = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
/** Dressed for the job: a hard hat where things hang overhead, a white coat where dust matters. */
const dressed = (s: Style, wear: Site["wear"], i: number): Style => wear === "hard" ? { ...s, hat: "hard", hatCol: [0xffffff, 0xf2b90f, 0xe8743b, 0x2f7fbf][i % 4]! } : wear === "clean" ? { ...s, hat: "beanie", hatCol: 0xf4f7f8, blazer: undefined, wear: s.wear ? { ...s.wear, outer: ["coat", 0xf6f8f9, 0xdfe6ea, 0xcfd8dd] } : s.wear } : s;
export class Crew {
  near: { key: string; name: string; lon: number; lat: number; up: number }[] = []; closest: Hand | null = null; gap = 1e9;
  private hands: Hand[] = []; private todo: [Folk, Style, number][] = []; private site: Site | null = null; private talkTo: Hand | null = null; private stock: Awaited<ReturnType<typeof getStock>> | null = null; private tick = 0; /** on foot, so people at home count too */ afoot = false; /** already out on the street */ busy: () => string[] = () => []; private mat: THREE.ShaderMaterial;
  constructor(private io: IO, mat: THREE.ShaderMaterial) { this.mat = mat; }
  /** Everybody for the place you are at has been made. */
  get ready() { return !this.site || (!!this.stock && !this.todo.length); }
  roots() { return this.hands.map((h) => h.me.root); }
  private cast(s: Site) {
    this.clear(); this.site = s; const out = this.busy(), all = s.items.reduce((n, i) => n + (i.crew?.length ?? 0), 0), most = s.wear ? Math.min(all, this.io.phone ? 4 : 9) : 0, no = [...s.name].reduce((a, c) => a + c.charCodeAt(0), 0), can = CAST.filter((c) => c.look.age !== "pup" && !out.includes(c.id) && (s.wear || c.look.chair === undefined) && !c.at.includes(s.name) && (c.trade ? !/gym|cinema|hair/.test(c.trade) : true));
    for (let i = 0; i < most; i++) { const f = can[(no + i * 7) % can.length]!; this.todo.push([f, dressed(f.look, s.wear, i + no), CAST.indexOf(f) + 60]); } void getStock(this.io.base).then((q) => { this.stock = q; }).catch(() => {});
  }
  update(dt: number, here: D3, v0: number, cam: D3, sites: boolean, place: (o: THREE.Object3D, d: D3, alt: number, head: number) => void, quick: boolean) {
    this.near = []; this.closest = null; this.gap = 1e9; this.tick++; const g = this.io.globe, R = g.w.R, built = this.io.built(); let s: Site | null = null, m = 1100;
    if (sites && built) for (const q of SITES[g.w.id] ?? []) { if (!q.wear && !(this.afoot && q.items.some((i) => i.town))) continue; const a = (90 - q.lat) * RAD, b = q.lon * RAD, d = Math.hypot(here[0] - Math.sin(a) * Math.sin(b), here[1] - Math.cos(a), here[2] - Math.sin(a) * Math.cos(b)) * R; if (d < m) { m = d; s = q; } }
    if (s !== this.site) { if (s) this.cast(s); else this.clear(); } if (!this.site || !built) return;
    if (this.stock && this.todo.length && (quick || this.tick % 6 === 0)) { const [f, look, n] = this.todo.shift()!, me = new Dogelon(look, this.stock, n), blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), this.mat); blob.renderOrder = 5; blob.visible = me.root.visible = false; g.scene.add(me.root, blob); this.hands.push({ folk: f, me, blob, post: null, head: 0, hi: 0, told: 0 }); }
    const reach = this.io.phone ? 34 : 64, posts = built.posts(here, reach * 1.25), at = new Map(posts.map((p) => [p.key, p]));
    if (!this.site.wear) this.homebodies(posts, quick);
    // Keep to your job while it is in reach. Whoever is free takes the closest empty one.
    for (const h of this.hands) { h.post = h.post ? at.get(h.post.key) ?? null : null; if (h.post) at.delete(h.post.key); }
    const want = !this.site.wear ? [] : [...at.values()].filter((p) => p.far < reach); for (const p of want) { let h = this.hands.find((q) => !q.post); if (!h && p.far < reach * 0.4) { h = this.hands.filter((q) => q !== this.talkTo).sort((a, b) => (b.post?.far ?? 0) - (a.post?.far ?? 0))[0]; if (h && (h.post?.far ?? 0) < p.far + 14) h = undefined; } if (!h) break; h.post = p; h.head = p.head; h.hi = 0; }
    for (const h of this.hands) {
      const p = h.post; h.me.root.visible = h.blob.visible = !!p; if (!p) continue; const w = p.work, moving = w.does === "walk" && this.talkTo !== h, c = Math.hypot(p.d[0], p.d[2]) || 1e-9, dx = here[0] - p.d[0], dy = here[1] - p.d[1], dz = here[2] - p.d[2], E = (p.d[2] * dx - p.d[0] * dz) / c, N = (-(p.d[1] * p.d[0]) * dx + c * c * dy - p.d[1] * p.d[2] * dz) / c, you = Math.atan2(E, N) / RAD;
      let want2 = p.head, move: Parameters<Dogelon["play"]>[0] = w.does === "walk" ? "walk" : w.does === "sit" ? "sit" : w.does === "work" ? "work" : w.does === "clap" ? "clap" : "look";
      if (this.talkTo === h) { want2 = w.does === "sit" ? p.head : you + 30; move = "talk"; h.me.gaze = 0; } else if (p.far < 6 && v0 < 5 && w.does !== "sit") { if (w.does !== "work") want2 = you; h.me.gaze = Math.max(-0.9, Math.min(0.9, -wrap(you - h.head) * RAD)); if (h.hi <= 0 && (w.does === "wave" || w.does === "look")) { h.hi = 30; h.told = h.me.long("wave"); h.me.play("wave", 0.25, true); } } else { h.me.gaze *= 1 - Math.min(1, dt * 2); if (w.does === "wave") move = p.far < 26 ? "wave" : "idle"; }
      h.hi -= dt; h.told -= dt; h.head += wrap(want2 - h.head) * Math.min(1, dt * 4); if (h.told <= 0 && this.talkTo !== h) h.me.play(move); const chair = h.me.style.chair !== undefined;
      place(h.me.root, p.d, p.alt, h.head); place(h.blob, p.d, p.alt + 0.03, h.head); if (w.does === "sit" && !chair) h.blob.visible = false; const slow = p.far > 30 ? 3 : 1; if ((this.tick + h.folk.id.length) % slow === 0) h.me.update(dt * slow, moving ? dt * slow * 0.85 : 0);
      if (!(this.io.meets?.(p.d, p.alt) ?? true)) continue; if (p.far < this.gap) { this.gap = p.far; this.closest = h; } if (p.far < 15) this.near.push({ key: "w:" + h.folk.id, name: h.folk.name, lon: Math.atan2(p.d[0], p.d[2]) / RAD, lat: Math.asin(Math.max(-1, Math.min(1, p.d[1]))) / RAD, up: p.alt - g.surface(Math.atan2(p.d[0], p.d[2]) / RAD, Math.asin(p.d[1]) / RAD) + h.folk.look.tall + 0.2 });
    }
    if (this.talkTo && (!this.talkTo.post || this.talkTo.post.far > 15)) this.hush();
  }
  /** In a town everybody has their own front door: the same people live in the same house every time you visit. */
  private homebodies(posts: { key: string; far: number }[], quick: boolean) {
    const s = this.site!, rows = s.items.filter((i) => i.town).map((i) => i.town!), near = posts.filter((p) => p.key.startsWith("in|") && p.far < 24).sort((a, b) => a.far - b.far).slice(0, 4);
    for (const h of [...this.hands]) if (h !== this.talkTo && (!h.post || (h.post.far > 30 && !near.some((p) => p.key === h.post!.key)))) { const p = posts.find((q) => q.key === h.post?.key); if (p && near.includes(p)) continue; h.me.dispose(); h.blob.removeFromParent(); h.blob.geometry.dispose(); this.hands.splice(this.hands.indexOf(h), 1); }
    if (!this.stock || (!quick && this.tick % 6)) return; const p = near.find((q) => !this.hands.some((h) => h.post?.key === q.key)); if (!p) return;
    const [, file, i] = p.key.split("|") as [string, string, string], out = this.busy(), able = CAST.filter((c) => !c.at.includes(s.name) && !out.includes(c.id) && c.look.chair === undefined && !(c.trade && /gym|cinema|hair/.test(c.trade))), pups = able.filter((c) => c.look.age === "pup"), grown = able.filter((c) => c.look.age !== "pup"), seed = [...s.name].reduce((a, c) => a + c.charCodeAt(0), 0), n = rows.indexOf(file) * 2 + +i;
    const young = file.startsWith("home") && i === "1" && n % 3 === 0 ? pups[(n / 3) % Math.max(1, pups.length)] : undefined, who = young && !this.hands.some((h) => h.folk === young) ? young : grown[(seed + n) % grown.length]; if (!who) return; const me = new Dogelon(who.look, this.stock, CAST.indexOf(who) + 60), blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), this.mat); blob.renderOrder = 5; blob.visible = me.root.visible = false; this.io.globe.scene.add(me.root, blob); const post = posts.find((q) => q.key === p.key) as Hand["post"]; this.hands.push({ folk: who, me, blob, post, head: post!.head, hi: 0, told: 0 });
  }
  /** Who he is today: himself, with this job. */
  folkOf(h: Hand): Folk { const w = h.post?.work; return { ...h.folk, id: "w:" + h.folk.id, can: undefined, trade: undefined, job: w?.job ?? h.folk.job, hello: w?.says ?? h.folk.hello, asks: [...(h.post?.note ? [["What happens here?", h.post.note] as [string, string]] : []), ...h.folk.asks.slice(0, 1)] }; }
  private of(key: string) { return this.hands.find((h) => "w:" + h.folk.id === key && h.post); }
  find(key: string) { const h = this.of(key); if (!h?.post) return null; return { d: h.post.d, alt: h.post.alt, head: h.head, item: { tall: h.folk.look.tall, r: 0.55, note: undefined } }; }
  talk(key: string): Folk | null { const h = this.of(key); if (!h) return null; this.hush(); this.talkTo = h; return this.folkOf(h); }
  get hand() { return this.talkTo?.me ?? null; }
  hush() { const h = this.talkTo; if (h) { h.me.talking = 0; h.me.play("idle"); } this.talkTo = null; }
  clear() { this.hush(); for (const h of this.hands) { h.me.dispose(); h.blob.removeFromParent(); h.blob.geometry.dispose(); } this.hands = []; this.todo = []; this.site = null; this.closest = null; this.near = []; }
}
