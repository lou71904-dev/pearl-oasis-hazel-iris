import { defineTask } from "nitro/task";

export default defineTask({
  meta: {
    name: "whale-watch",
    description: "Push whale buy and big sell alerts",
  },
  async run() {
    const { watchWhales, watchAir } = await import("../../src/lib/whale-push");
    const sent = await watchWhales();
    const air = await watchAir();
    return { result: { sent, air } };
  },
});
