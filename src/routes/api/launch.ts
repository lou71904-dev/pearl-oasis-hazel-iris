import { createFileRoute } from "@tanstack/react-router";
import { getLaunchFeed, spacexWebcast } from "@/lib/launch-watch";
import { getOnAir } from "@/lib/on-air";

export const Route = createFileRoute("/api/launch")({
  server: {
    handlers: {
      GET: async () => {
        const [body, air] = await Promise.all([
          getLaunchFeed(),
          getOnAir().catch(() => null),
        ]);
        if (!air) {
          return Response.json(body, { headers: { "Cache-Control": "no-store" } });
        }
        const picks = air.picks.filter((pick) => pick.id !== "sfn" && pick.id !== "spacex");
        let spacexUrl: string | null = null;
        const spacexCard = body.active?.provider === "SpaceX" ? body.active : body.next?.provider === "SpaceX" ? body.next : null;
        if (spacexCard) {
          const sx = spacexCard.live ? await spacexWebcast(spacexCard.pageUrl).catch(() => null) : null;
          spacexUrl = sx?.url || spacexCard.pageUrl || null;
        }
        return Response.json(
          { ...body, air: { featured: air.featured, picks, spacexUrl } },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});