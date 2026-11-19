import { ImageResponse } from "next/og";

export const alt = "HoopNerd: the NBA trivia game where you connect teammates";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CHAIN = ["Shaq", "Kobe", "Pau Gasol"];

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
          padding: "80px",
          background: "linear-gradient(135deg, #111827 0%, #1f2937 60%, #7c2d12 100%)",
          color: "#f9fafb",
        }}
      >
        <div
          style={{
            fontSize: 120,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            textTransform: "uppercase",
            color: "#fb923c",
          }}
        >
          HoopNerd
        </div>
        <div style={{ fontSize: 52, fontWeight: 700, marginTop: 16 }}>
          The NBA trivia game where you connect teammates
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 24,
            marginTop: 56,
            fontSize: 40,
            color: "#d1d5db",
          }}
        >
          {CHAIN.map((name, index) => (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 24 }}>
              {index > 0 ? <span style={{ color: "#fb923c" }}>→</span> : null}
              <span
                style={{
                  padding: "12px 28px",
                  borderRadius: 999,
                  border: "3px solid #4b5563",
                  background: "rgba(17, 24, 39, 0.6)",
                }}
              >
                {name}
              </span>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 32, marginTop: 56, color: "#9ca3af" }}>
          Daily puzzle · Solo streak · vs CPU · Play friends online
        </div>
      </div>
    ),
    size,
  );
}
