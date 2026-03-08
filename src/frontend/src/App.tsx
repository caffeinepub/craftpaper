import { Suspense } from "react";
import Game from "./Game";

function LoadingScreen() {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background:
          "linear-gradient(135deg, oklch(0.08 0.02 240), oklch(0.12 0.03 200))",
        fontFamily: "JetBrains Mono, monospace",
        color: "#fff",
        gap: 16,
      }}
    >
      <div
        style={{
          fontSize: 36,
          fontWeight: 800,
          letterSpacing: -1,
          background: "linear-gradient(135deg, #4caf70, #2e8b57)",
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
          backgroundClip: "text",
        }}
      >
        CraftPaper
      </div>
      <div
        style={{
          fontSize: 14,
          color: "rgba(255,255,255,0.5)",
          letterSpacing: 2,
        }}
      >
        Generating world...
      </div>
      <div
        style={{
          width: 200,
          height: 4,
          background: "rgba(255,255,255,0.1)",
          borderRadius: 2,
          overflow: "hidden",
          marginTop: 8,
        }}
      >
        <div
          style={{
            height: "100%",
            background: "linear-gradient(90deg, #4caf70, #2e8b57)",
            borderRadius: 2,
            animation: "loading-bar 1.5s ease-in-out infinite",
          }}
        />
      </div>
      <style>{`
        @keyframes loading-bar {
          0% { width: 0%; }
          50% { width: 80%; }
          100% { width: 100%; }
        }
      `}</style>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Game />
    </Suspense>
  );
}
