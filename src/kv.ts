/** Contract stub (docs/PUBLIC-SITE.md): replaced by the core build. */
export interface Kv {
  get(k: string): Promise<string | null>;
  set(k: string, v: string, opts?: { ex?: number; nx?: boolean }): Promise<boolean>;
  del(k: string): Promise<void>;
  incr(k: string, ex?: number): Promise<number>;
  zincrby(k: string, by: number, member: string, ex?: number): Promise<void>;
  ztop(k: string, n: number): Promise<{ member: string; score: number }[]>;
}
export function openKv(_env?: Record<string, string | undefined>): Kv {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
}
