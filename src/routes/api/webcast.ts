import { createFileRoute } from "@tanstack/react-router";

function allowed(url: URL) {
  return url.protocol === "https:" && /(^|\.)pscp\.tv$/.test(url.hostname);
}

/** The small player cannot pull the 4K ladder. Keep the 720p stream. */
function keepOneRendition(text: string, base: string) {
  const lines = text.split("\n");
  const head: string[] = [];
  const blocks: { inf: string; url: string }[] = [];
  let inf = "";
  for (const line of lines) {
    const raw = line.trim();
    if (raw.startsWith("#EXT-X-STREAM-INF")) {
      inf = line;
      continue;
    }
    if (inf && raw && !raw.startsWith("#")) {
      blocks.push({ inf, url: line });
      inf = "";
      continue;
    }
    if (!inf && raw) head.push(line);
  }
  const pick =
    blocks.find((block) => /RESOLUTION=1280x720/.test(block.inf)) ||
    blocks.find((block) => /RESOLUTION=848x480/.test(block.inf)) ||
    blocks[0];
  if (!pick) return lines.map((line) => rewriteLine(line, base)).join("\n");
  return [...head, pick.inf, rewriteLine(pick.url, base)].filter(Boolean).join("\n");
}

function proxied(ref: string, base: string) {
  const abs = new URL(ref, base).toString();
  return `/api/webcast?src=${encodeURIComponent(abs)}`;
}

function rewriteLine(line: string, base: string) {
  const raw = line.trim();
  if (!raw) return line;
  if (raw.startsWith("#")) {
    return line.replace(/URI="([^"]+)"/g, (_, uri) => `URI="${proxied(uri, base)}"`);
  }
  return proxied(raw, base);
}

/** Keep the live edge. The full SpaceX playlist is every chunk since the webcast started. */
function rewrite(text: string, base: string) {
  if (text.includes("#EXT-X-STREAM-INF") && !text.includes("#EXTINF")) return keepOneRendition(text, base);
  const lines = text.split("\n");
  const header: string[] = [];
  const segs: string[][] = [];
  let buf: string[] = [];
  let sequence = 0;
  const flush = () => {
    if (buf.some((line) => line.trim() && !line.trim().startsWith("#"))) segs.push(buf);
    buf = [];
  };
  for (const line of lines) {
    const raw = line.trim();
    if (/^#EXT-X-MEDIA-SEQUENCE:/.test(raw)) {
      sequence = Number(raw.split(":")[1]) || 0;
      header.push(line);
      continue;
    }
    if (
      raw.startsWith("#EXT-X-PROGRAM-DATE-TIME") ||
      raw.startsWith("#EXTINF") ||
      raw.startsWith("#EXT-X-DISCONTINUITY")
    ) {
      if (buf.some((row) => row.trim().startsWith("#EXTINF"))) flush();
      buf.push(line);
      continue;
    }
    if (buf.length) {
      buf.push(line);
      if (raw && !raw.startsWith("#")) flush();
      continue;
    }
    header.push(line);
  }
  flush();
  const live = segs.length > 16 ? segs.slice(-12) : segs;
  const dropped = segs.length - live.length;
  return [...header, ...live.flat()]
    .map((line) => {
      if (/^#EXT-X-MEDIA-SEQUENCE:/.test(line.trim())) return `#EXT-X-MEDIA-SEQUENCE:${sequence + dropped}`;
      return rewriteLine(line, base);
    })
    .join("\n");
}

export const Route = createFileRoute("/api/webcast")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const src = new URL(request.url).searchParams.get("src") || "";
        let target: URL;
        try {
          target = new URL(src);
        } catch {
          return new Response("bad url", { status: 400 });
        }
        if (!allowed(target)) return new Response("not allowed", { status: 400 });
        const headers = new Headers();
        const range = request.headers.get("range");
        if (range) headers.set("range", range);
        headers.set(
          "user-agent",
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        );
        headers.set("referer", "https://x.com/");
        headers.set("accept", "*/*");
        // Follow redirects by hand, so every hop has to be the webcast host too.
        let res: Response;
        try {
          for (let hop = 0; ; hop++) {
            res = await fetch(target, { headers, redirect: "manual", signal: AbortSignal.timeout(15_000) });
            const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
            if (!to) break;
            target = new URL(to, target);
            if (hop >= 3 || !allowed(target)) return new Response("not allowed", { status: 400 });
          }
        } catch {
          return new Response("webcast unavailable", { status: 502 });
        }
        const type = res.headers.get("content-type") || "";
        const isPlaylist = /mpegurl|m3u8/i.test(type) || target.pathname.endsWith(".m3u8");
        if (isPlaylist) {
          const text = await res.text();
          return new Response(res.ok ? rewrite(text, target.toString()) : text, {
            status: res.status,
            headers: {
              "content-type": "application/vnd.apple.mpegurl",
              "cache-control": "no-store",
            },
          });
        }
        const body = await res.arrayBuffer();
        const out = new Headers();
        out.set("content-type", /^(video|audio)\//i.test(type) ? type : "video/mp2t");
        out.set("x-content-type-options", "nosniff");
        out.set("cache-control", "no-store");
        const len = res.headers.get("content-length");
        if (len) out.set("content-length", len);
        const cr = res.headers.get("content-range");
        if (cr) out.set("content-range", cr);
        const ar = res.headers.get("accept-ranges");
        if (ar) out.set("accept-ranges", ar);
        return new Response(body, { status: res.status, headers: out });
      },
    },
  },
});
