/** Public CEX trade websockets. Heartbeat + backoff + stale-socket watchdog. */

function parseJson(raw) {
  if (typeof raw !== "string") return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function readPayload(data) {
  if (typeof data === "string") return data;
  if (data instanceof Blob) return data.text();
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
  return null;
}

export function startCexSockets(onTrade, onStatus) {
  const stops = [];
  const connected = new Set();
  const lastTick = new Map();
  const status = new Map();
  const venues = ["MEXC", "Gate", "KuCoin", "LBank", "CoinEx", "CRO"];

  function notify(name) {
    const dropped = venues.filter((v) => !connected.has(v));
    const row = status.get(name) || { state: "connecting" };
    try {
      onStatus?.({
        name,
        state: row.state,
        attempts: row.attempts || 0,
        lastError: row.lastError || "",
        connected: [...connected],
        dropped,
      });
    } catch { /* ui optional */ }
  }

  function setStatus(name, patch) {
    const cur = {
      state: "connecting",
      attempts: 0,
      lastError: "",
      nextMs: 0,
      ...(status.get(name) || {}),
      ...patch,
    };
    status.set(name, cur);
    notify(name);
  }

  function emit(source, id, amount, kind, time, price) {
    const n = Number(amount);
    if (!n || n < 1e6) return;
    const px = Number(price);
    const key = String(id || `${time}-${n}`);
    lastTick.set(source, Date.now());
    onTrade({
      id: `${source.toLowerCase()}-${key}`,
      amount: Math.round(n),
      kind: kind === "sell" ? "sell" : "buy",
      source,
      hash: `${source} #${key.slice(-8)}`,
      time: new Date(Number(time) || Date.now()).toISOString(),
      price: Number.isFinite(px) && px > 0 ? px : undefined,
      usd: Number.isFinite(px) && px > 0 ? n * px : undefined,
    });
  }

  function persist(name, makeUrl, { onOpen, onMessage, pingMs, ping, pong }) {
    let ws = null;
    let timer = null;
    let pingTimer = null;
    let watchTimer = null;
    let closed = false;
    let delay = 1000;
    let lastRx = 0;
    let lastPing = 0;
    let lastPong = 0;
    let connecting = false;
    let attempts = 0;

    function touch() { lastRx = Date.now(); }
    function beat() { lastPong = Date.now(); lastPing = 0; }

    function clearTimers() {
      if (timer) { clearTimeout(timer); timer = null; }
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
    }

    function drop() {
      connected.delete(name);
      try { ws?.close(); } catch {}
      ws = null;
    }

    async function connect() {
      if (closed || connecting) return;
      connecting = true;
      setStatus(name, { state: attempts ? "retrying" : "connecting", attempts });
      let url;
      try {
        url = await makeUrl();
      } catch (err) {
        connecting = false;
        attempts += 1;
        setStatus(name, {
          state: "dropped",
          attempts,
          lastError: err instanceof Error ? err.message : "handshake failed",
        });
        schedule();
        return;
      }
      let sock;
      try {
        sock = new WebSocket(url);
      } catch (err) {
        connecting = false;
        attempts += 1;
        setStatus(name, {
          state: "dropped",
          attempts,
          lastError: err instanceof Error ? err.message : "open failed",
        });
        schedule();
        return;
      }
      ws = sock;
      sock.onopen = () => {
        connecting = false;
        delay = 1000;
        attempts = 0;
        lastPong = Date.now();
        lastPing = 0;
        touch();
        connected.add(name);
        lastTick.set(name, Date.now());
        setStatus(name, { state: "live", attempts: 0, lastError: "" });
        try { onOpen?.(sock); } catch {}
        if (pingMs && ping) {
          pingTimer = setInterval(() => {
            if (sock.readyState !== 1) return;
            if (lastPing && Date.now() - lastPing > 12000) {
              setStatus(name, { state: "dropped", lastError: "heartbeat timeout" });
              try { sock.close(4000, "heartbeat"); } catch {}
              return;
            }
            try {
              ping(sock);
              lastPing = Date.now();
            } catch {}
          }, pingMs);
        }
        watchTimer = setInterval(() => {
          if (closed || sock.readyState !== 1) return;
          const silent = Date.now() - lastRx > 45000;
          const deadBeat = lastPong && Date.now() - lastPong > (pingMs || 20000) * 3;
          if (silent || deadBeat) {
            setStatus(name, {
              state: "dropped",
              lastError: silent ? "stale — no data 45s" : "heartbeat lost",
            });
            try { sock.close(4000, silent ? "stale" : "heartbeat"); } catch {}
          }
        }, 8000);
      };
      sock.onmessage = async (ev) => {
        touch();
        const raw = await readPayload(ev.data);
        if (!raw) return;
        try {
          if (pong?.(sock, raw)) {
            beat();
            return;
          }
        } catch {}
        try { onMessage(sock, raw); } catch {}
      };
      sock.onclose = (ev) => {
        connecting = false;
        const wasLive = connected.has(name);
        connected.delete(name);
        if (ws === sock) ws = null;
        clearTimers();
        if (closed) return;
        attempts += 1;
        setStatus(name, {
          state: "retrying",
          attempts,
          lastError: wasLive
            ? (ev.reason || `dropped (${ev.code || 0})`)
            : (ev.reason || `closed (${ev.code || 0})`),
        });
        schedule();
      };
      sock.onerror = () => {
        setStatus(name, { state: "dropped", lastError: "socket error" });
        try {
          if (sock.readyState === WebSocket.CONNECTING || sock.readyState === WebSocket.OPEN) {
            sock.close();
          }
        } catch {}
      };
    }

    function schedule() {
      if (closed || timer) return;
      const wait = Math.round(delay * (0.85 + Math.random() * 0.3));
      setStatus(name, { state: "retrying", attempts, nextMs: Date.now() + wait });
      timer = setTimeout(() => {
        timer = null;
        void connect();
      }, wait);
      delay = Math.min(Math.round(delay * 1.7), 20000);
    }

    function onOnline() {
      if (closed) return;
      delay = 1000;
      if (!ws || ws.readyState !== 1) {
        drop();
        clearTimers();
        void connect();
      }
    }

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") onOnline();
    });

    void connect();
    stops.push(() => {
      closed = true;
      window.removeEventListener("online", onOnline);
      clearTimers();
      drop();
    });
  }

  persist("MEXC", () => "wss://wbs.mexc.com/ws", {
    pingMs: 15000,
    ping: (ws) => ws.send(JSON.stringify({ method: "PING" })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({
        method: "SUBSCRIPTION",
        params: ["spot@public.deals.v3.api@ELONUSDT"],
      }));
    },
    onMessage: (_ws, raw) => {
      const msg = parseJson(raw);
      const deals = msg?.d?.deals || msg?.d?.dealsList;
      if (!Array.isArray(deals)) return;
      for (const t of deals) {
        const side = t.S === 2 || t.S === "2" || t.S === "SELL" ? "sell" : "buy";
        emit("MEXC", t.id || t.t, t.v, side, t.t, t.p);
      }
    },
    pong: (_ws, raw) => {
      const msg = parseJson(raw);
      return msg?.msg === "PONG" || msg?.method === "PONG" || raw === "PONG";
    },
  });

  persist("Gate", () => "wss://api.gateio.ws/ws/v4/", {
    pingMs: 20000,
    ping: (ws) => ws.send(JSON.stringify({
      time: Math.floor(Date.now() / 1000),
      channel: "spot.ping",
    })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({
        time: Math.floor(Date.now() / 1000),
        channel: "spot.trades",
        event: "subscribe",
        payload: ["DOGELONMARS_USDT"],
      }));
    },
    onMessage: (_ws, raw) => {
      const msg = parseJson(raw);
      if (msg?.event !== "update" || msg?.channel !== "spot.trades") return;
      const t = msg.result;
      if (!t) return;
      emit("Gate", t.id, t.amount, t.side, t.create_time_ms, t.price);
    },
    pong: (_ws, raw) => {
      const msg = parseJson(raw);
      return msg?.channel === "spot.pong" || msg?.event === "pong";
    },
  });

  persist("KuCoin", async () => {
    const res = await fetch("https://api.kucoin.com/api/v1/bullet-public", { method: "POST" });
    if (!res.ok) throw new Error("kucoin token");
    const body = await res.json();
    const tok = body?.data?.token;
    const srv = body?.data?.instanceServers?.[0]?.endpoint;
    if (!tok || !srv) throw new Error("kucoin endpoint");
    return `${srv}?token=${tok}&connectId=dogelon`;
  }, {
    pingMs: 18000,
    ping: (ws) => ws.send(JSON.stringify({ id: Date.now(), type: "ping" })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({
        id: Date.now(),
        type: "subscribe",
        topic: "/market/match:ELON-USDT",
        privateChannel: false,
        response: true,
      }));
    },
    onMessage: (_ws, raw) => {
      const msg = parseJson(raw);
      if (msg?.type !== "message" || !msg.data) return;
      const t = msg.data;
      const ms = Number(t.time) > 1e15 ? Number(t.time) / 1e6 : Number(t.time);
      emit("KuCoin", t.tradeId || t.sequence, t.size, t.side, ms, t.price);
    },
    pong: (_ws, raw) => {
      const msg = parseJson(raw);
      return msg?.type === "pong" || msg?.type === "welcome" || msg?.type === "ack";
    },
  });

  persist("LBank", () => "wss://www.lbkex.net/ws/V2/", {
    pingMs: 20000,
    ping: (ws) => ws.send(JSON.stringify({ action: "ping", ping: String(Date.now()) })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({ action: "subscribe", subscribe: "trade", pair: "elon_usdt" }));
    },
    onMessage: (_ws, raw) => {
      const msg = parseJson(raw);
      if (msg?.type !== "trade" || !msg.trade) return;
      const t = msg.trade;
      const amt = t.amount || t.qty || t.volume;
      const side = t.direction || t.type || (t.isBuyerMaker ? "sell" : "buy");
      emit("LBank", t.tid || t.id || t.ts, amt, side, t.ts || t.time || t.date_ms, t.price);
    },
    pong: (_ws, raw) => {
      const msg = parseJson(raw);
      return msg?.action === "pong" || msg?.type === "pong";
    },
  });

  persist("CoinEx", () => "wss://socket.coinex.com/", {
    pingMs: 20000,
    ping: (ws) => ws.send(JSON.stringify({ method: "server.ping", params: {}, id: 1 })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({
        method: "deals.subscribe",
        params: { market_list: ["ELONUSDT"] },
        id: 2,
      }));
    },
    onMessage: (_ws, raw) => {
      const msg = parseJson(raw);
      if (msg?.method !== "deals.update") return;
      const list = msg.data?.deal_list || msg.params?.[1] || [];
      for (const t of list) {
        const side = (t.side || t[1] || "").toString().toLowerCase() === "sell" ? "sell" : "buy";
        emit("CoinEx", t.deal_id || t.id || t[0], t.amount || t[2], side, t.created_at || t[4], t.price || t[3]);
      }
    },
    pong: (_ws, raw) => {
      const msg = parseJson(raw);
      return msg?.method === "server.pong" || msg?.result === "pong";
    },
  });

  persist("CRO", () => "wss://stream.crypto.com/exchange/v1/market", {
    pingMs: 20000,
    ping: (ws) => ws.send(JSON.stringify({ id: Date.now(), method: "public/respond-heartbeat" })),
    onOpen: (ws) => {
      ws.send(JSON.stringify({
        id: 1,
        method: "subscribe",
        params: { channels: ["trade.ELON_USD"] },
      }));
    },
    onMessage: (ws, raw) => {
      const msg = parseJson(raw);
      const rows = msg?.result?.data;
      if (!Array.isArray(rows)) return;
      for (const t of rows) {
        emit("CRO", t.d || t.t, t.q, t.s, t.t, t.p);
      }
    },
    pong: (ws, raw) => {
      const msg = parseJson(raw);
      if (msg?.method === "public/heartbeat") {
        try {
          ws.send(JSON.stringify({ id: msg.id, method: "public/respond-heartbeat" }));
        } catch {}
        return true;
      }
      return msg?.method === "public/heartbeat-response" || msg?.method === "public/pong";
    },
  });

  return {
    stop() { for (const f of stops) f(); },
    connected,
    lastTick,
    venues,
    status,
  };
}
