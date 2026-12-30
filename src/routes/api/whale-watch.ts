import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/whale-watch")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { watchWhales, watchAir } = await import("@/lib/whale-push");
          const sent = await watchWhales();
          const air = await watchAir();
          return Response.json({ ok: true, sent, air }, { headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json({ error: "watch failed" }, { status: 500 });
        }
      },
    },
  },
});
