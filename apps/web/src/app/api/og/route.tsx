import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { IGNOVA_BRAND } from "@ignova/shared-types";

export const runtime = "nodejs";

const IG_TOPIC_VISUALS: Record<string, string[]> = {
  MANUFACTURING_IN_INDIA: [
    "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=1080&q=80",
    "https://images.unsplash.com/photo-1516937941344-00b4e0337589?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?w=1080&q=80",
  ],
  INDUSTRY_4_0: [
    "https://images.unsplash.com/photo-1516937941344-00b4e0337589?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?w=1080&q=80",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1080&q=80",
    "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1080&q=80",
  ],
  IOT_IMPLEMENTATION: [
    "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=1080&q=80",
    "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1080&q=80",
    "https://images.unsplash.com/photo-1573164713988-8665fc963095?w=1080&q=80",
    "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=1080&q=80",
  ],
  LEAN_MANUFACTURING: [
    "https://images.unsplash.com/photo-1616401784845-180882ba9ba8?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=1080&q=80",
    "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?w=1080&q=80",
  ],
  SIX_SIGMA: [
    "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1080&q=80",
    "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?w=1080&q=80",
    "https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1080&q=80",
    "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1080&q=80",
  ],
  BUILDING_LEADERS: [
    "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=1080&q=80",
    "https://images.unsplash.com/photo-1542744173-8e7e53415bb0?w=1080&q=80",
    "https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=1080&q=80",
    "https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=1080&q=80",
  ],
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const title = searchParams.get("title") || IGNOVA_BRAND.subTagline;
    const source = searchParams.get("source") || IGNOVA_BRAND.name;
    const customH1 = searchParams.get("h1");
    const customH2 = searchParams.get("h2");
    const customBg = searchParams.get("bg");
    const topicParam = (searchParams.get("topic") || "").toUpperCase();
    const aspect = searchParams.get("aspect") || "square";

    let part1 = customH1;
    let part2 = customH2;

    if (!part1 || !part2) {
      const words = title.trim().split(/\s+/);
      if (words.length <= 4) {
        const mid = Math.ceil(words.length / 2);
        part1 = words.slice(0, mid).join(" ");
        part2 = words.slice(mid).join(" ");
      } else {
        const mid = Math.min(4, Math.ceil(words.length / 2));
        part1 = words.slice(0, mid).join(" ");
        const rest = words.slice(mid, mid + 5).join(" ");
        part2 = rest + (words.length > mid + 5 ? "..." : "");
      }
    }

    const lowerTitle = title.toLowerCase();
    const seed =
      Math.abs(
        title
          .split("")
          .reduce((acc, char) => (acc << 5) - acc + char.charCodeAt(0), 0),
      ) % 1000000;

    let poolKey = topicParam;
    if (!IG_TOPIC_VISUALS[poolKey]) {
      if (
        lowerTitle.includes("iot") ||
        lowerTitle.includes("sensor") ||
        lowerTitle.includes("oee")
      ) {
        poolKey = "IOT_IMPLEMENTATION";
      } else if (
        lowerTitle.includes("six sigma") ||
        lowerTitle.includes("dmaic") ||
        lowerTitle.includes("quality")
      ) {
        poolKey = "SIX_SIGMA";
      } else if (
        lowerTitle.includes("lean") ||
        lowerTitle.includes("kaizen") ||
        lowerTitle.includes("tpm")
      ) {
        poolKey = "LEAN_MANUFACTURING";
      } else if (
        lowerTitle.includes("leader") ||
        lowerTitle.includes("gemba") ||
        lowerTitle.includes("supervisor")
      ) {
        poolKey = "BUILDING_LEADERS";
      } else if (
        lowerTitle.includes("4.0") ||
        lowerTitle.includes("robot") ||
        lowerTitle.includes("smart factory")
      ) {
        poolKey = "INDUSTRY_4_0";
      } else {
        poolKey = "MANUFACTURING_IN_INDIA";
      }
    }

    const pool =
      IG_TOPIC_VISUALS[poolKey] || IG_TOPIC_VISUALS.MANUFACTURING_IN_INDIA;
    const fallbackUrl = pool[seed % pool.length];

    const fetchImageAsBase64 = async (url: string, timeoutMs: number) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        const imgRes = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "Ignova-OG-Renderer/1.0",
            Accept: "image/*,*/*;q=0.8",
          },
        });
        clearTimeout(timeout);
        if (imgRes.ok) {
          const buffer = await imgRes.arrayBuffer();
          if (buffer.byteLength > 1000) {
            const base64 = Buffer.from(buffer).toString("base64");
            const mime = imgRes.headers.get("content-type") || "image/jpeg";
            return `data:${mime};base64,${base64}`;
          }
        }
      } catch {}
      return null;
    };

    let bgDataUri: string | null = null;
    if (customBg) {
      bgDataUri = await fetchImageAsBase64(customBg, 4000);
    }
    if (!bgDataUri && fallbackUrl) {
      bgDataUri = await fetchImageAsBase64(fallbackUrl, 3000);
    }

    const isSquare = aspect !== "landscape";
    const width = isSquare ? 1080 : 1200;
    const height = isSquare ? 1080 : 630;

    return new ImageResponse(
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          backgroundColor: "#061124",
          overflow: "hidden",
          fontFamily: "sans-serif",
        }}
      >
        {bgDataUri ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={bgDataUri}
            alt=""
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              display: "flex",
              background:
                "radial-gradient(circle at 75% 25%, #1e3a5f 0%, #0c1b33 50%, #061124 100%)",
            }}
          />
        )}

        {/* Deep Navy Blueprint Vignette (explicit bounds required by Satori instead of inset:0) */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            display: "flex",
            background:
              "linear-gradient(135deg, rgba(6, 17, 36, 0.96) 0%, rgba(6, 17, 36, 0.88) 48%, rgba(6, 17, 36, 0.62) 100%)",
          }}
        />

        {/* Top Header: Crisp White Bar matching ignovaconsulting.com */}
        <div
          style={{
            position: "relative",
            zIndex: 10,
            width: "100%",
            height: isSquare ? "88px" : "68px",
            backgroundColor: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: isSquare ? 52 : 44,
            paddingRight: isSquare ? 52 : 44,
            borderBottom: "4px solid #ea580c",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div
              style={{
                width: isSquare ? "42px" : "34px",
                height: isSquare ? "42px" : "34px",
                borderRadius: "8px",
                backgroundColor: "#0c1b33",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg
                width={isSquare ? "24" : "20"}
                height={isSquare ? "24" : "20"}
                viewBox="0 0 24 24"
                fill="none"
              >
                <path
                  d="M5 17L17 5M17 5H9M17 5V13"
                  stroke="#ea580c"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div style={{ display: "flex", alignItems: "baseline" }}>
              <span
                style={{
                  color: "#0c1b33",
                  fontWeight: 900,
                  fontSize: isSquare ? "30px" : "24px",
                  letterSpacing: "-0.04em",
                }}
              >
                ignov
              </span>
              <span
                style={{
                  color: "#ea580c",
                  fontWeight: 900,
                  fontSize: isSquare ? "30px" : "24px",
                  letterSpacing: "-0.04em",
                }}
              >
                a
              </span>
            </div>
          </div>
          <span
            style={{
              color: "#475569",
              fontSize: isSquare ? "15px" : "12px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {IGNOVA_BRAND.tagline}
          </span>
        </div>

        {/* Dual-Tone Headline */}
        <div
          style={{
            position: "relative",
            zIndex: 10,
            marginTop: isSquare ? "84px" : "44px",
            paddingLeft: isSquare ? 52 : 44,
            paddingRight: isSquare ? 52 : 44,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              marginBottom: "18px",
            }}
          >
            <div
              style={{
                display: "flex",
                backgroundColor: "rgba(12, 27, 51, 0.92)",
                border: "1.5px solid #ea580c",
                borderRadius: "999px",
                padding: "7px 18px",
                color: "#fed7aa",
                fontSize: isSquare ? "14px" : "12px",
                fontWeight: 800,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}
            >
              {IGNOVA_BRAND.subTagline}
            </div>
          </div>

          <div
            style={{
              fontSize: isSquare ? 56 : 42,
              fontWeight: 900,
              color: "#ffffff",
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
              textShadow: "0 4px 16px rgba(0, 0, 0, 0.6)",
            }}
          >
            {part1}
          </div>
          <div
            style={{
              fontSize: isSquare ? 56 : 42,
              fontWeight: 900,
              color: "#fb923c",
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
              marginTop: 8,
              textShadow: "0 4px 16px rgba(0, 0, 0, 0.6)",
            }}
          >
            {part2}
          </div>
        </div>

        {/* Bottom Grounding Bar */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: isSquare ? "76px" : "58px",
            backgroundColor: "#061124",
            borderTop: "1px solid rgba(255, 255, 255, 0.14)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: isSquare ? 52 : 44,
            paddingRight: isSquare ? 52 : 44,
            zIndex: 15,
          }}
        >
          <span
            style={{
              color: "#e2e8f0",
              fontSize: isSquare ? 16 : 13,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            {source}
          </span>
          <span
            style={{
              color: "#fb923c",
              fontSize: isSquare ? 17 : 14,
              fontWeight: 700,
            }}
          >
            {IGNOVA_BRAND.domain}
          </span>
        </div>
      </div>,
      {
        width,
        height,
        headers: {
          "Cache-Control":
            "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400",
        },
      },
    );
  } catch (e: unknown) {
    console.error(e);
    return new Response("Failed to generate image", { status: 500 });
  }
}
