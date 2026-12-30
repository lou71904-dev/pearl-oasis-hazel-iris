import { readFileSync } from "node:fs";
import { resolve } from "node:path";

let loaded = false;

function loadWorkspaceEnv() {
  if (loaded) return;
  loaded = true;
  const files = [resolve(process.cwd(), ".env"), "/workspace/.env"];
  for (const file of files) {
    try {
      const raw = readFileSync(file, "utf8");
      for (const line of raw.split("\n")) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 1) continue;
        const k = t.slice(0, i).trim();
        const v = t.slice(i + 1).trim();
        if (k && v && !process.env[k]) process.env[k] = v;
      }
    } catch {
      /* missing is fine */
    }
  }
}

loadWorkspaceEnv();

export function serverEtherscanKey(): string {
  loadWorkspaceEnv();
  return (process.env.ETHERSCAN_KEY || process.env.ETHERSCAN_API_KEY || "").trim();
}

// Set BIRDEYE_API_KEY on the host. The key is left out of this public copy.
const BIRDEYE_SERVER_KEY = "";

export function serverBirdeyeKey(): string {
  loadWorkspaceEnv();
  return (process.env.BIRDEYE_API_KEY || process.env.BIRDEYE_KEY || BIRDEYE_SERVER_KEY).trim();
}

