import { createFileRoute } from "@tanstack/react-router";
import { getSpotTick } from "@/lib/live-feed";

export const Route = createFileRoute("/api/spot")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const body = await getSpotTick();
          if (!body) return Response.json({ error: "no tick" }, { status: 502 });
          return Response.json(body, {
            headers: { "Cache-Control": "public, max-age=1" },
          });
        } catch {
          return Response.json({ error: "spot failed" }, { status: 500 });
        }
      },
    },
  },
});
