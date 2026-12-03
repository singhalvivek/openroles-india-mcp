/**
 * Social cards in the departure board's look: amber flap tiles on charcoal. One function for every
 * page type; each opengraph-image file passes its own words.
 */
import { ImageResponse } from "next/og";
import { SITE_URL } from "./env.ts";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

const AMBER = "#ffb627";
const AMBER_2 = "#d9a03a";
const BG = "#17181a";
const TILE = "#2a2b2f";

/** Greedy word wrap into at most `lines` lines of `width` characters, the last cut with "…". */
function wrap(text: string, width: number, lines: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of text.toUpperCase().split(/\s+/).filter(Boolean)) {
    const w = word.length > width ? `${word.slice(0, width - 1)}…` : word;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= width) cur += ` ${w}`;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    const kept = out.slice(0, lines);
    const last = kept[lines - 1]!;
    kept[lines - 1] = last.length >= width ? `${last.slice(0, width - 1)}…` : `${last}…`;
    return kept;
  }
  return out;
}

function Tiles({ line, size }: { line: string; size: number }) {
  const w = Math.round(size * 0.92);
  const h = Math.round(size * 1.32);
  return (
    <div style={{ display: "flex", marginBottom: 10 }}>
      {Array.from(line).map((c, i) =>
        c === " " ? (
          <div key={i} style={{ width: Math.round(w * 0.55), height: h }} />
        ) : (
          <div
            key={i}
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: w,
              height: h,
              marginRight: 4,
              background: TILE,
              borderRadius: 4,
              color: AMBER,
              fontSize: size,
              lineHeight: 1,
            }}
          >
            {c}
            <div style={{ position: "absolute", left: 0, right: 0, top: Math.round(h / 2), height: 2, background: "#0b0b0c" }} />
          </div>
        ),
      )}
    </div>
  );
}

export function ogCard({ kicker, title, foot }: { kicker: string; title: string; foot?: string }) {
  const lines = wrap(title, 16, 3);
  const size = lines.length >= 3 ? 52 : 60;
  const host = SITE_URL.replace(/^https?:\/\//, "");
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: BG,
          padding: "52px 64px",
          color: AMBER,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, letterSpacing: 4, color: AMBER_2, borderBottom: `2px solid #34353a`, paddingBottom: 18 }}>
          <div style={{ display: "flex" }}>OPENROLES INDIA</div>
          <div style={{ display: "flex" }}>{kicker.toUpperCase()}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {lines.map((l, i) => (
            <Tiles key={i} line={l} size={size} />
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", fontSize: 25, color: AMBER_2 }}>
          <div style={{ display: "flex", flex: 1, marginRight: 32 }}>{foot ?? "Jobs straight from employers’ own careers pages"}</div>
          <div style={{ display: "flex", flexShrink: 0 }}>{host}</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
