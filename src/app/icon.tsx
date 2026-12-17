import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 32,
          height: 32,
          background: "#102033",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
          gap: 2,
          padding: 4,
        }}
      >
        <div style={{ width: 6, height: 14, background: "#7ee7ff", display: "flex" }} />
        <div style={{ width: 6, height: 22, background: "#ff5ad1", display: "flex" }} />
        <div style={{ width: 6, height: 12, background: "#ffd36e", display: "flex" }} />
      </div>
    ),
    size,
  );
}
