import { ImageResponse } from "next/og";
import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { IGNOVA_BRAND } from "@ignova/shared-types";

export const runtime = "nodejs";

interface InfographicData {
  categoryTag: string;
  headlinePart1: string;
  headlinePart2: string;
  subtitle: string;
  stat1: { label: string; value: string; note: string };
  stat2: { label: string; value: string; note: string };
  shiftTitle: string;
  pillars: Array<{ title: string; subtitle?: string }>;
  quoteTakeaway: string;
  impactItems: Array<{ title: string; desc: string }>;
  ctaTitle: string;
  ctaQuestion: string;
}

const THEME_ACCENTS: Record<
  string,
  { accent: string; secondary: string; bgImage: string; tag: string }
> = {
  MANUFACTURING_IN_INDIA: {
    accent: "#ea580c",
    secondary: "#f59e0b",
    bgImage:
      "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=1200&q=80",
    tag: "MANUFACTURING IN INDIA",
  },
  INDUSTRY_4_0: {
    accent: "#38bdf8",
    secondary: "#ea580c",
    bgImage:
      "https://images.unsplash.com/photo-1516937941344-00b4e0337589?w=1200&q=80",
    tag: "INDUSTRY 4.0 & SMART FACTORY",
  },
  IOT_IMPLEMENTATION: {
    accent: "#06b6d4",
    secondary: "#38bdf8",
    bgImage:
      "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=1200&q=80",
    tag: "IIOT IMPLEMENTATION",
  },
  LEAN_MANUFACTURING: {
    accent: "#10b981",
    secondary: "#f59e0b",
    bgImage:
      "https://images.unsplash.com/photo-1616401784845-180882ba9ba8?w=1200&q=80",
    tag: "LEAN MANUFACTURING PLAYBOOK",
  },
  SIX_SIGMA: {
    accent: "#a78bfa",
    secondary: "#38bdf8",
    bgImage:
      "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=1200&q=80",
    tag: "SIX SIGMA & ZERO DEFECTS",
  },
  BUILDING_LEADERS: {
    accent: "#f59e0b",
    secondary: "#ea580c",
    bgImage:
      "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=1200&q=80",
    tag: "BUILDING LEADERS FOR TOMORROW",
  },
};

async function fetchBackgroundAsBase64(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return `data:image/jpeg;base64,${Buffer.from(buf).toString("base64")}`;
  } catch {
    return null;
  }
}

async function extractInfographicDataWithGemini(
  title: string,
  summary: string,
  topicTag: string,
): Promise<InfographicData | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite";
  const prompt = `You are a senior manufacturing operations advisor for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom").
Extract structured JSON ONLY for a 16:9 LinkedIn Executive Infographic Slide:
- categoryTag: uppercase 2-4 words (default "${topicTag}")
- headlinePart1: punchy first half in white (3-5 words)
- headlinePart2: punchy second half in accent color (2-4 words)
- subtitle: crisp 1-2 sentence executive context (<=22 words)
- stat1: { "label": "PRIMARY METRIC", "value": "short metric", "note": "(context)" }
- stat2: { "label": "OPERATIONAL TARGET", "value": "short metric", "note": "(context)" }
- shiftTitle: uppercase section line (e.g. "THE SHIFT: CONNECTING SHOP FLOOR EXECUTION TO P&L")
- pillars: exactly 4 objects [{ "title": "2-3 words", "subtitle": "2-3 words" }]
- quoteTakeaway: 1 crisp sentence (<=14 words)
- impactItems: exactly 3 objects [{ "title": "1-2 WORDS", "desc": "<=8 words" }]
- ctaTitle: uppercase short headline
- ctaQuestion: discussion question for Plant Heads & COOs (<=16 words)

Title: ${title}
Context: ${summary.slice(0, 1500)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText) as InfographicData;
    if (parsed.headlinePart1 && parsed.stat1 && parsed.pillars?.length >= 4) {
      return parsed;
    }
  } catch (err) {
    console.warn("Gemini infographic extraction skipped:", err);
  }
  return null;
}

function buildFallbackData(
  title: string,
  summary: string,
  defaultTag: string,
): InfographicData {
  const cleanTitle = title
    .replace(/\s*[-–|]\s*[A-Za-z0-9.]+(?:\.com|\.in|\.org|\.net)?$/i, "")
    .trim();
  const words = cleanTitle.split(/\s+/);
  const mid = Math.ceil(words.length / 2);
  const headlinePart1 = words.slice(0, mid).join(" ");
  const headlinePart2 =
    words.slice(mid).join(" ") || "Shop-Floor Execution Impact";

  const metrics =
    `${cleanTitle} ${summary}`.match(
      /(?:₹|\$|€)?\b\d+(?:,\d+)*(?:\.\d+)?(?:%|Cr|B|M|K|\+)?\b/gi,
    ) || [];
  const validMetrics = metrics.filter(
    (m) => !["2023", "2024", "2025", "2026", "2027", "2030"].includes(m),
  );

  const cleanSummary = summary.replace(/\r?\n/g, " ").trim();
  const firstSentence = cleanSummary.split(/(?<=[.!?])\s+/)[0] || "";

  return {
    categoryTag: defaultTag,
    headlinePart1,
    headlinePart2,
    subtitle:
      firstSentence.length > 20
        ? firstSentence.slice(0, 160)
        : "Connecting shop-floor discipline with boardroom productivity across Indian manufacturing.",
    stat1: {
      label: validMetrics[0] ? "KEY BENCHMARK" : "EXECUTION FOCUS",
      value: validMetrics[0] || "OEE +15%",
      note: "(operational lever)",
    },
    stat2: {
      label: validMetrics[1] ? "SCALE TARGET" : "PLANT CADENCE",
      value: validMetrics[1] || "ZERO DEFECT",
      note: "(shop-floor impact)",
    },
    shiftTitle: "THE SHIFT: FROM ISOLATED TOOLS TO SUSTAINED PLANT EXECUTION",
    pillars: [
      { title: "Standard Work", subtitle: "Baseline Stability" },
      { title: "Visual Telemetry", subtitle: "Real-Time Bottlenecks" },
      { title: "Supervisor Coaching", subtitle: "Frontline Ownership" },
      { title: "P&L Alignment", subtitle: "Measurable Margin" },
    ],
    quoteTakeaway:
      "Machinery and automation only pay off when frontline teams own execution.",
    impactItems: [
      {
        title: "THROUGHPUT",
        desc: "Eliminate unplanned downtime and changeover waste.",
      },
      {
        title: "QUALITY",
        desc: "Catch process drift before defects leave the line.",
      },
      {
        title: "LEADERSHIP",
        desc: "Turn plant supervisors into daily problem solvers.",
      },
    ],
    ctaTitle: "CONNECTING SHOP FLOOR TO BOARDROOM.",
    ctaQuestion:
      "Where is your plant team seeing the biggest gap between technology investment and daily execution?",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      title,
      summary = "",
      source = IGNOVA_BRAND.name,
      topicKey = "MANUFACTURING_IN_INDIA",
      cachedData = null,
    } = body;

    if (!title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    const theme =
      THEME_ACCENTS[(topicKey || "").toUpperCase()] ||
      THEME_ACCENTS.MANUFACTURING_IN_INDIA;

    let data: InfographicData | null =
      cachedData && cachedData.headlinePart1 && cachedData.pillars?.length >= 4
        ? (cachedData as InfographicData)
        : null;

    if (!data) {
      data = await extractInfographicDataWithGemini(title, summary, theme.tag);
    }
    if (!data) {
      data = buildFallbackData(title, summary, theme.tag);
    }

    const bgDataUri = await fetchBackgroundAsBase64(theme.bgImage);

    const imageResponse = new ImageResponse(
      <div
        style={{
          width: "1200px",
          height: "675px",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#061124",
          color: "#ffffff",
          fontFamily: "sans-serif",
          position: "relative",
          overflow: "hidden",
        }}
      >
        {bgDataUri && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={bgDataUri}
            alt=""
            style={{
              position: "absolute",
              right: 0,
              top: 0,
              width: "660px",
              height: "675px",
              objectFit: "cover",
              opacity: 0.34,
            }}
          />
        )}

        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            display: "flex",
            background:
              "linear-gradient(90deg, #061124 0%, #061124 46%, rgba(6, 17, 36, 0.88) 68%, rgba(6, 17, 36, 0.45) 100%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            display: "flex",
            background:
              "linear-gradient(180deg, rgba(6, 17, 36, 0.15) 0%, rgba(6, 17, 36, 0.78) 78%, #061124 100%)",
          }}
        />

        <div
          style={{
            position: "relative",
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            padding: "30px 44px 24px 44px",
            justifyContent: "space-between",
          }}
        >
          {/* TOP SECTION */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              width: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                maxWidth: "670px",
              }}
            >
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  color: theme.accent,
                  letterSpacing: "0.14em",
                  marginBottom: "8px",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    backgroundColor: theme.accent,
                    marginRight: "8px",
                  }}
                />
                {data.categoryTag || theme.tag}
              </div>

              <div
                style={{
                  fontSize: "32px",
                  fontWeight: 900,
                  lineHeight: 1.14,
                  display: "flex",
                  flexDirection: "column",
                  letterSpacing: "-0.02em",
                }}
              >
                <span style={{ color: "#ffffff" }}>{data.headlinePart1}</span>
                <span style={{ color: theme.accent }}>
                  {data.headlinePart2}
                </span>
              </div>

              <div
                style={{
                  fontSize: "13px",
                  color: "#cbd5e1",
                  marginTop: "10px",
                  lineHeight: 1.4,
                  maxWidth: "590px",
                  display: "flex",
                }}
              >
                {data.subtitle}
              </div>
            </div>

            {/* 2 Metric Cards */}
            <div style={{ display: "flex", gap: "14px" }}>
              {[
                { stat: data.stat1, color: theme.accent },
                { stat: data.stat2, color: theme.secondary },
              ].map((box, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    backgroundColor: "rgba(12, 27, 51, 0.85)",
                    border: `1px solid ${box.color}`,
                    borderRadius: "10px",
                    padding: "12px 16px",
                    minWidth: "152px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "9px",
                      fontWeight: 700,
                      color: "#94a3b8",
                      letterSpacing: "0.08em",
                      marginBottom: "4px",
                    }}
                  >
                    {box.stat.label}
                  </span>
                  <span
                    style={{
                      fontSize: "26px",
                      fontWeight: 900,
                      color: box.color,
                      lineHeight: 1.05,
                    }}
                  >
                    {box.stat.value}
                  </span>
                  <span
                    style={{
                      fontSize: "9px",
                      color: "#94a3b8",
                      marginTop: "4px",
                    }}
                  >
                    {box.stat.note}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* MIDDLE SECTION: 4 Pillars */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div
              style={{
                fontSize: "10px",
                fontWeight: 800,
                color: "#94a3b8",
                letterSpacing: "0.12em",
                display: "flex",
              }}
            >
              {data.shiftTitle}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                backgroundColor: "rgba(12, 27, 51, 0.82)",
                border: "1px solid rgba(148, 163, 184, 0.2)",
                borderRadius: "12px",
                padding: "14px 20px",
              }}
            >
              <div style={{ display: "flex", gap: "22px" }}>
                {data.pillars.slice(0, 4).map((pillar, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                    }}
                  >
                    <div
                      style={{
                        width: "28px",
                        height: "28px",
                        borderRadius: "50%",
                        border: `2px solid ${theme.accent}`,
                        backgroundColor: "rgba(234, 88, 12, 0.14)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "11px",
                        fontWeight: 800,
                        color: theme.accent,
                      }}
                    >
                      {idx + 1}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      <span
                        style={{
                          fontSize: "12px",
                          fontWeight: 700,
                          color: "#ffffff",
                        }}
                      >
                        {pillar.title}
                      </span>
                      {pillar.subtitle && (
                        <span style={{ fontSize: "9px", color: "#94a3b8" }}>
                          {pillar.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  maxWidth: "270px",
                  fontSize: "10px",
                  fontStyle: "italic",
                  color: theme.secondary,
                  textAlign: "right",
                  lineHeight: 1.35,
                  borderLeft: `2px solid ${theme.accent}`,
                  paddingLeft: "14px",
                  display: "flex",
                }}
              >
                &quot;{data.quoteTakeaway}&quot;
              </div>
            </div>
          </div>

          {/* LOWER SECTION: 3 Impact Cards + CTA */}
          <div style={{ display: "flex", gap: "14px", alignItems: "stretch" }}>
            {data.impactItems.slice(0, 3).map((item, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "rgba(12, 27, 51, 0.8)",
                  border: "1px solid rgba(148, 163, 184, 0.16)",
                  borderRadius: "8px",
                  padding: "12px 14px",
                }}
              >
                <span
                  style={{
                    fontSize: "9px",
                    fontWeight: 800,
                    color: theme.accent,
                    letterSpacing: "0.08em",
                    marginBottom: "4px",
                  }}
                >
                  {item.title}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    color: "#cbd5e1",
                    lineHeight: 1.35,
                  }}
                >
                  {item.desc}
                </span>
              </div>
            ))}

            <div
              style={{
                flex: 1.45,
                display: "flex",
                flexDirection: "column",
                backgroundColor: "rgba(12, 27, 51, 0.92)",
                border: `1px solid ${theme.accent}`,
                borderRadius: "8px",
                padding: "12px 16px",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontSize: "9px",
                    fontWeight: 800,
                    color: theme.secondary,
                    letterSpacing: "0.06em",
                    marginBottom: "4px",
                  }}
                >
                  {data.ctaTitle}
                </span>
                <span
                  style={{
                    fontSize: "10px",
                    color: "#ffffff",
                    lineHeight: 1.35,
                  }}
                >
                  {data.ctaQuestion}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  backgroundColor: theme.accent,
                  color: "#ffffff",
                  fontWeight: 800,
                  fontSize: "10px",
                  padding: "4px 10px",
                  borderRadius: "5px",
                  marginTop: "6px",
                  width: "fit-content",
                }}
              >
                Share your plant perspective below
              </div>
            </div>
          </div>

          {/* FOOTER: IGNOVA CONSULTING */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderTop: "1px solid rgba(148, 163, 184, 0.2)",
              paddingTop: "10px",
            }}
          >
            <div
              style={{
                fontSize: "10px",
                color: "#94a3b8",
                display: "flex",
                gap: "6px",
              }}
            >
              <span>Source:</span>
              <span style={{ color: "#e2e8f0", fontWeight: 700 }}>
                {source}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <div
                style={{
                  padding: "3px 10px",
                  borderRadius: "6px",
                  backgroundColor: "#ffffff",
                  display: "flex",
                  alignItems: "baseline",
                }}
              >
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 900,
                    color: "#0c1b33",
                  }}
                >
                  ignov
                </span>
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 900,
                    color: "#ea580c",
                  }}
                >
                  a
                </span>
              </div>
              <span
                style={{
                  fontSize: "11px",
                  color: "#cbd5e1",
                  fontWeight: 600,
                }}
              >
                {IGNOVA_BRAND.tagline}
              </span>
            </div>

            <div
              style={{ fontSize: "11px", color: theme.accent, fontWeight: 700 }}
            >
              {IGNOVA_BRAND.domain}
            </div>
          </div>
        </div>
      </div>,
      { width: 1200, height: 675 },
    );

    const imageArrayBuffer = await imageResponse.arrayBuffer();

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const safeSlug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 30);
      const filename = `articles/${Date.now()}-infographic-${safeSlug}.png`;

      const blob = await put(filename, Buffer.from(imageArrayBuffer), {
        access: "public",
        contentType: "image/png",
      });

      return NextResponse.json({ url: blob.url, data });
    }

    const base64Url = `data:image/png;base64,${Buffer.from(imageArrayBuffer).toString("base64")}`;
    return NextResponse.json({ url: base64Url, data });
  } catch (error: unknown) {
    console.error("Infographic generation error:", error);
    const message =
      error instanceof Error ? error.message : "Failed to generate infographic";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
