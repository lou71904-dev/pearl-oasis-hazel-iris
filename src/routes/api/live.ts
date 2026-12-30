import { createFileRoute } from "@tanstack/react-router";
import { getLiveFeed } from "@/lib/live-feed";

export const Route = createFileRoute("/api/live")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const body = await getLiveFeed();
          return Response.json(body, {
            headers: { "Cache-Control": "public, max-age=8" },
          });
        } catch {
          return Response.json({ error: "feed failed" }, { status: 500 });
        }
      },
    },
  },
});
