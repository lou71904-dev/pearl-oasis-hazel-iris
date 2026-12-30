/** Speed classes. Time trials always run at Rally pace, so every best lap can be compared. */
export type SpeedClass = "cruise" | "rally" | "rocket";
export const SPEED_CLASSES: { id: SpeedClass; name: string; mps: number }[] = [
  { id: "cruise", name: "Cruise", mps: 36 },
  { id: "rally", name: "Rally", mps: 42 },
  { id: "rocket", name: "Rocket", mps: 49 },
];
const KEY = "drr-class";
export function speedClass(): SpeedClass {
  try {
    const v = localStorage.getItem(KEY);
    if (SPEED_CLASSES.some((c) => c.id === v)) return v as SpeedClass;
  } catch { /* private window */ }
  return "cruise";
}
export function setSpeedClass(id: SpeedClass) {
  try { localStorage.setItem(KEY, id); } catch { /* private window */ }
}
export const topSpeedFor = (mode: string | undefined) => (mode === "trial" ? 42 : SPEED_CLASSES.find((c) => c.id === speedClass())!.mps);
