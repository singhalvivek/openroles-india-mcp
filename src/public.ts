/** Contract stub (docs/PUBLIC-SITE.md): replaced by the core build. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Limiter } from "./gate.ts";
import type { Kv } from "./kv.ts";
import type { Settings } from "./settings.ts";
import type { Store } from "./store.ts";

export interface PublicDeps {
  store: Store;
  kv: Kv;
  settings: () => Promise<Settings>;
  limiter: Limiter;
  salt: string;
}
const todo = (): never => {
  throw new Error("not built yet: see docs/PUBLIC-SITE.md");
};
export function buildPublicServer(_deps: PublicDeps): McpServer {
  return todo();
}
export function handleMcp(_req: Request, _deps: PublicDeps): Promise<Response> {
  return todo();
}
export function handleSearch(_req: Request, _deps: PublicDeps): Promise<Response> {
  return todo();
}
export function publicDeps(): Promise<PublicDeps> {
  return todo();
}
