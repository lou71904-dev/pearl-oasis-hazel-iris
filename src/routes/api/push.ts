import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/push")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { pushPublicKey } = await import("@/lib/whale-push");
          const key = await pushPublicKey();
          return Response.json({ key }, { headers: { "Cache-Control": "no-store" } });
        } catch {
          return Response.json({ error: "push unavailable" }, { status: 500 });
        }
      },
      POST: async ({ request }) => {
        try {
          const { savePushSub } = await import("@/lib/whale-push");
          const body = (await request.json()) as {
            endpoint?: string;
            keys?: { p256dh?: string; auth?: string };
            prefs?: unknown;
          };
          const prefs = body.prefs ? JSON.stringify(body.prefs) : undefined;
          await savePushSub(body.endpoint || "", body.keys?.p256dh || "", body.keys?.auth || "", prefs);
          return Response.json({ ok: true });
        } catch {
          return Response.json({ error: "bad subscription" }, { status: 400 });
        }
      },
      DELETE: async ({ request }) => {
        try {
          const { dropPushSub } = await import("@/lib/whale-push");
          const body = (await request.json()) as { endpoint?: string };
          await dropPushSub(body.endpoint || "");
          return Response.json({ ok: true });
        } catch {
          return Response.json({ ok: true });
        }
      },
    },
  },
});
