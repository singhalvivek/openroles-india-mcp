/** Contract stub (docs/PUBLIC-SITE.md): replaced by the core build. */
import type { Db } from "./db.ts";

export interface Limits {
  mcp: { perMinute: number; perDay: number };
  setup: { perMinute: number };
  web: { perMinute: number; perDay: number };
}
export interface Settings {
  maintenance: { on: boolean; notice: string };
  limits: Limits;
  blocked: Record<string, string>;
}
export const DEFAULT_SETTINGS: Settings = {
  maintenance: { on: false, notice: "" },
  limits: { mcp: { perMinute: 10, perDay: 400 }, setup: { perMinute: 300 }, web: { perMinute: 10, perDay: 400 } },
  blocked: {},
};
export function settingsReader(_db: Db, _ttlMs?: number): () => Promise<Settings> {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
}
