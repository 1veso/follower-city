import { hashString } from "./building";

const BAR_COLORS = ["#7ee7ff", "#ff5ad1", "#ffd36e", "#9ad7ff", "#fff1c2", "#ffb86b", "#c8f7ff"];

export function skylineBars(seedText: string) {
  const seed = hashString(seedText);
  return Array.from({ length: 7 }, (_, index) => {
    const nibble = (seed >> (index * 3)) & 15;
    return {
      height: 110 + ((nibble * 19) % 250),
      color: BAR_COLORS[index % BAR_COLORS.length]!,
    };
  });
}

export function cityCard(title: string, subtitle: string, seedText: string) {
  const bars = skylineBars(seedText);
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#070b14",
        color: "white",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "680px",
          padding: "64px",
        }}
      >
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 4, color: "#8ecfff", textTransform: "uppercase" }}>
          Follower City
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.05 }}>{title}</div>
          <div style={{ display: "flex", marginTop: 18, fontSize: 28, lineHeight: 1.35, color: "#c5d2ea" }}>{subtitle}</div>
        </div>
        <div style={{ display: "flex", fontSize: 22, color: "#9fb0cc" }}>Every follower gets a house.</div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "flex-end", gap: 14, padding: "0 56px 84px 0" }}>
        {bars.map((bar, index) => (
          <div
            key={index}
            style={{
              width: 46,
              height: bar.height,
              background: bar.color,
              borderRadius: 8,
              display: "flex",
            }}
          />
        ))}
      </div>
    </div>
  );
}
