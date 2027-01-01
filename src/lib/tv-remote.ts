/** The TV's remote control. It talks to a YouTube player or a plain video the same way: play, pause, skip, and where we are. */
export type Spot = { at: number; len: number; paused: boolean; /** a broadcast with no end */ live: boolean; ready: boolean };
const HOST = /^https:\/\/(www\.)?youtube(-nocookie)?\.com$/;
export const clockOf = (s: number) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s % 60).padStart(2, "0")}`; };
export class Remote {
  spot: Spot = { at: 0, len: 0, paused: false, live: false, ready: false };
  private frame: HTMLIFrameElement | null = null; private video: HTMLVideoElement | null = null; private stamp = 0; private timer = 0;
  constructor(private onSpot: (s: Spot) => void, private onEvent: (what: "ended" | "error" | "title", text?: string) => void = () => {}) { window.addEventListener("message", this.hear); this.timer = window.setInterval(() => this.tick(), 500); }
  /** Point the remote at whatever is on the screen now. */
  aim(screen: HTMLIFrameElement | HTMLVideoElement | null) {
    this.spot = { at: 0, len: 0, paused: false, live: false, ready: false }; this.stamp = Date.now(); this.frame = null; this.video = null;
    if (screen instanceof HTMLVideoElement) this.video = screen; else this.frame = screen;
    this.hello(); this.onSpot(this.spot);
  }
  hello() { this.frame?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "mc-tv", channel: "widget" }), "*"); }
  tell(func: string, args: unknown[] = []) { this.frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*"); }
  toggle() { this.pause(!this.spot.paused); }
  pause(on: boolean) { if (this.video) { if (on) this.video.pause(); else void this.video.play().catch(() => {}); } else this.tell(on ? "pauseVideo" : "playVideo"); this.at(this.now()); this.spot = { ...this.spot, paused: on }; this.onSpot(this.spot); }
  skip(by: number) { this.seek(this.now() + by); }
  seek(to: number) { const s = this.spot; to = Math.max(0, s.len && !s.live ? Math.min(s.len - 1, to) : to); if (this.video) this.video.currentTime = to; else this.tell("seekTo", [to, true]); this.at(to); this.onSpot(this.spot); }
  now() { const s = this.spot; return this.video ? this.video.currentTime : s.at + (s.paused || !s.ready ? 0 : (Date.now() - this.stamp) / 1000); }
  private at(t: number) { this.spot = { ...this.spot, at: t }; this.stamp = Date.now(); }
  private tick() {
    const v = this.video, s = this.spot; if (!v && !this.frame) return;
    if (v) this.spot = { at: v.currentTime, len: Number.isFinite(v.duration) ? v.duration : 0, paused: v.paused, live: !Number.isFinite(v.duration), ready: v.readyState > 1 };
    else if (!s.ready) { this.hello(); return; } else { const t = this.now(); this.at(s.len && !s.live ? Math.min(t, s.len) : t); }
    this.onSpot(this.spot);
  }
  private hear = (e: MessageEvent) => {
    if (!this.frame || e.source !== this.frame.contentWindow || !HOST.test(e.origin)) return;
    let d = e.data; if (typeof d === "string") { try { d = JSON.parse(d); } catch { return; } }
    const i = d?.info; if (d?.event === "onError") return this.onEvent("error");
    if (i && typeof i === "object") {
      if (typeof i.videoData?.title === "string" && i.videoData.title) this.onEvent("title", i.videoData.title);
      const s = { ...this.spot, ready: true }; if (typeof i.currentTime === "number") { s.at = i.currentTime; this.stamp = Date.now(); }
      if (typeof i.duration === "number") s.len = i.duration; if (typeof i.videoData?.isLive === "boolean") s.live = i.videoData.isLive;
      if (typeof i.playerState === "number") s.paused = i.playerState === 2 || i.playerState === 5 || i.playerState === 0;
      this.spot = s; this.onSpot(s);
    }
    if (d?.event === "onStateChange" && Number(i) === 0) this.onEvent("ended");
  };
  drop() { window.removeEventListener("message", this.hear); clearInterval(this.timer); this.frame = this.video = null; }
}
