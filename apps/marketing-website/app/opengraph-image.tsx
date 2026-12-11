import { ImageResponse } from "next/og";
import { siteConfig } from "@/lib/site";

export const alt = siteConfig.title;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background: "linear-gradient(135deg, #ffffff 0%, #eef4fe 55%, #dbe7fd 100%)",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 36, fontWeight: 800, color: "#1d1c28" }}>
          <div style={{ width: 64, height: 64, borderRadius: 18, background: "linear-gradient(135deg,#5bb8e6,#2f6fe4)" }} />
          WaveNexa AI
        </div>
        <div style={{ marginTop: 48, fontSize: 72, fontWeight: 800, lineHeight: 1.05, color: "#1d1c28", maxWidth: 950 }}>
          AI agents that talk, chat and get work done.
        </div>
        <div style={{ marginTop: 28, fontSize: 30, color: "#2f6fe4" }}>Voice AI · WhatsApp AI · Knowledge AI · Workflows</div>
      </div>
    ),
    size,
  );
}
