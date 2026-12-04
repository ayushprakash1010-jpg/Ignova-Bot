import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function buildTopicPrompt(
  title: string,
  summary: string = "",
  topicKey: string = "",
): { unsplashQuery: string; prompt: string } {
  const combined = `${topicKey} ${title} ${summary}`.toLowerCase();

  if (
    topicKey === "IOT_IMPLEMENTATION" ||
    combined.includes("iot") ||
    combined.includes("sensor") ||
    combined.includes("scada") ||
    combined.includes("oee") ||
    combined.includes("predictive maintenance")
  ) {
    return {
      prompt:
        "Industrial IoT smart factory sensors, edge telemetry gateways, deep navy and orange accent lighting, 8k",
      unsplashQuery: "industrial automation factory sensor manufacturing",
    };
  }

  if (
    topicKey === "SIX_SIGMA" ||
    combined.includes("six sigma") ||
    combined.includes("dmaic") ||
    combined.includes("quality") ||
    combined.includes("defect")
  ) {
    return {
      prompt:
        "Precision manufacturing metrology laboratory, quality inspection instrumentation, clean navy and copper aesthetic, 8k",
      unsplashQuery: "precision engineering quality inspection factory",
    };
  }

  if (
    topicKey === "LEAN_MANUFACTURING" ||
    combined.includes("lean") ||
    combined.includes("kaizen") ||
    combined.includes("kanban") ||
    combined.includes("smed") ||
    combined.includes("tpm")
  ) {
    return {
      prompt:
        "Modern organized lean assembly shop floor, visual factory management boards, automated production flow, 8k",
      unsplashQuery: "modern assembly line lean factory warehouse",
    };
  }

  if (
    topicKey === "BUILDING_LEADERS" ||
    combined.includes("leader") ||
    combined.includes("supervisor") ||
    combined.includes("gemba") ||
    combined.includes("training") ||
    combined.includes("skilling")
  ) {
    return {
      prompt:
        "Manufacturing plant head coaching engineers on a clean modern shop floor, industrial leadership walk, 8k",
      unsplashQuery: "industrial engineer manager factory team leadership",
    };
  }

  if (
    topicKey === "INDUSTRY_4_0" ||
    combined.includes("industry 4.0") ||
    combined.includes("digital twin") ||
    combined.includes("robot") ||
    combined.includes("smart factory")
  ) {
    return {
      prompt:
        "Robotic arms in modern Industry 4.0 smart manufacturing facility, blueprint navy and warm amber lighting, 8k",
      unsplashQuery: "industrial robotics smart manufacturing plant",
    };
  }

  return {
    prompt:
      "Modern Indian manufacturing facility floor with overhead crane and precision robotics, deep navy and copper highlights, 8k",
    unsplashQuery: "modern industrial manufacturing plant factory floor",
  };
}

const CURATED_INDUSTRIAL_FALLBACKS = [
  "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1080&q=80",
  "https://images.unsplash.com/photo-1565043589221-1a6fd9ae45c7?w=1080&q=80",
  "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=1080&q=80",
  "https://images.unsplash.com/photo-1516937941344-00b4e0337589?w=1080&q=80",
  "https://images.unsplash.com/photo-1616401784845-180882ba9ba8?w=1080&q=80",
  "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?w=1080&q=80",
  "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=1080&q=80",
  "https://images.unsplash.com/photo-1542744173-8e7e53415bb0?w=1080&q=80",
];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title = "Connecting Shop Floor to Boardroom",
      summary = "",
      topicKey = "",
      h1,
      h2,
    } = body;

    const seed = Math.abs(
      title
        .split("")
        .reduce(
          (acc: number, char: string) => (acc << 5) - acc + char.charCodeAt(0),
          0,
        ),
    );

    const { prompt, unsplashQuery } = buildTopicPrompt(
      title,
      summary,
      topicKey,
    );

    let imageBuffer: ArrayBuffer | null = null;
    let engine = "curated-stock";

    const unsplashKey = process.env.UNSPLASH_ACCESS_KEY;
    if (unsplashKey) {
      try {
        const unsplashSearchUrl = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
          unsplashQuery,
        )}&orientation=squarish&per_page=5&client_id=${unsplashKey}`;
        const uRes = await fetch(unsplashSearchUrl);
        if (uRes.ok) {
          const uData = await uRes.json();
          const photo =
            uData.results?.[seed % Math.max(1, uData.results.length)];
          const photoUrl = photo?.urls?.regular || photo?.urls?.full;
          if (photoUrl) {
            const imgFetch = await fetch(photoUrl);
            if (imgFetch.ok) {
              imageBuffer = await imgFetch.arrayBuffer();
              engine = "unsplash-api";
            }
          }
        }
      } catch (err) {
        console.warn("Unsplash search error:", err);
      }
    }

    if (!imageBuffer) {
      const fallbackUrl =
        CURATED_INDUSTRIAL_FALLBACKS[
          seed % CURATED_INDUSTRIAL_FALLBACKS.length
        ];
      try {
        const fallbackRes = await fetch(fallbackUrl);
        if (fallbackRes.ok) {
          imageBuffer = await fallbackRes.arrayBuffer();
        }
      } catch {}
    }

    if (imageBuffer && process.env.BLOB_READ_WRITE_TOKEN) {
      const safeSlug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 30);
      const filename = `articles/${Date.now()}-${engine}-${safeSlug}.jpg`;

      const blob = await put(filename, Buffer.from(imageBuffer), {
        access: "public",
        contentType: "image/jpeg",
      });

      return NextResponse.json({
        url: blob.url,
        prompt,
        engine,
      });
    }

    const ogUrl = `/api/og?title=${encodeURIComponent(title)}&topic=${encodeURIComponent(topicKey)}&seed=${seed}${
      h1 ? `&h1=${encodeURIComponent(h1)}` : ""
    }${h2 ? `&h2=${encodeURIComponent(h2)}` : ""}`;

    return NextResponse.json({
      url: ogUrl,
      prompt,
      engine: "og-fallback",
    });
  } catch (error: unknown) {
    console.error("Image generation error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to generate visual";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
