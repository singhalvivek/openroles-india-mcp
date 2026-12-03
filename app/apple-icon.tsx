import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** The site's mark as a home-screen icon: one amber flap tile on charcoal. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#17181a", position: "relative" }}>
        <div style={{ width: 100, height: 100, borderRadius: 50, border: "22px solid #ffb627", display: "flex" }} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 86, height: 8, background: "#0c0c0d" }} />
      </div>
    ),
    size,
  );
}
