import { ImageResponse } from "next/og";
import { put } from "@vercel/blob";
import { PDFDocument } from "pdf-lib";
import { NextResponse } from "next/server";
import {
  IGNOVA_BRAND,
  IGNOVA_TOPICS,
  IgnovaTopicKey,
} from "@ignova/shared-types";
import { withLogin } from "@/lib/auth/with-login";

export const runtime = "nodejs";

interface CarouselSlide {
  badge: string;
  heading: string;
  body: string;
  isCover?: boolean;
  isClosing?: boolean;
}

function parseSlidesFromContent(
  title: string,
  content: string,
  topicLabel: string,
): CarouselSlide[] {
  const cleanLines = (content || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 0 &&
        !l.startsWith("#") &&
        !l.toLowerCase().startsWith("source:") &&
        !l.toLowerCase().startsWith("follow @ignova"),
    );

  // Extract numbered steps or bullet items if present
  const stepLines = cleanLines.filter((l) =>
    /^(?:\d+[\.\)]|[•\-*])\s+/.test(l),
  );

  const paragraphs = cleanLines.filter(
    (l) => !/^(?:\d+[\.\)]|[•\-*])\s+/.test(l),
  );

  const hookHeading = paragraphs[0]?.slice(0, 110) || title.slice(0, 110);

  const middleItems =
    stepLines.length >= 2 ? stepLines.slice(0, 4) : paragraphs.slice(1, 5);

  const slides: CarouselSlide[] = [
    {
      badge: topicLabel.toUpperCase(),
      heading: title.length <= 95 ? title : hookHeading,
      body: paragraphs[1]?.slice(0, 180) || IGNOVA_BRAND.subTagline,
      isCover: true,
    },
  ];

  middleItems.forEach((raw, idx) => {
    const cleaned = raw.replace(/^(?:\d+[\.\)]|[•\-*])\s+/, "").trim();
    const colonIdx = cleaned.indexOf(":");
    let heading = `Key Pillar ${idx + 1}`;
    let body = cleaned;
    if (colonIdx > 3 && colonIdx < 55) {
      heading = cleaned.slice(0, colonIdx).trim();
      body = cleaned.slice(colonIdx + 1).trim();
    } else {
      const words = cleaned.split(/\s+/);
      heading = words.slice(0, Math.min(6, words.length)).join(" ");
      body = cleaned;
    }
    slides.push({
      badge: `0${idx + 1}`,
      heading,
      body: body.slice(0, 240),
    });
  });

  if (slides.length < 3) {
    slides.push({
      badge: "01",
      heading: "Shop-Floor Execution Mandate",
      body:
        cleanLines.slice(0, 2).join(" ").slice(0, 240) ||
        "Align standard work, frontline supervisors, and real-time metrics before scaling technology.",
    });
  }

  slides.push({
    badge: "PLANT-TO-BOARDROOM",
    heading: "Enabling Execution & Impact.",
    body:
      paragraphs[paragraphs.length - 1]?.slice(0, 190) ||
      "Save this playbook and share how your plant teams translate strategy into daily shop-floor discipline.",
    isClosing: true,
  });

  return slides;
}

async function renderSlidePng(
  slide: CarouselSlide,
  slideIndex: number,
  totalSlides: number,
  accentHex: string,
): Promise<Uint8Array> {
  const res = new ImageResponse(
    <div
      style={{
        width: "1080px",
        height: "1350px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#061124",
        color: "#ffffff",
        fontFamily: "sans-serif",
        padding: "0px",
        position: "relative",
      }}
    >
      {/* Top White Brand Header */}
      <div
        style={{
          width: "100%",
          height: "104px",
          backgroundColor: "#ffffff",
          borderBottom: `5px solid ${accentHex}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: "64px",
          paddingRight: "64px",
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline" }}>
          <span
            style={{
              fontSize: "34px",
              fontWeight: 900,
              color: "#0c1b33",
              letterSpacing: "-0.04em",
            }}
          >
            ignov
          </span>
          <span
            style={{
              fontSize: "34px",
              fontWeight: 900,
              color: "#ea580c",
              letterSpacing: "-0.04em",
            }}
          >
            a
          </span>
        </div>
        <span
          style={{
            fontSize: "16px",
            fontWeight: 700,
            color: "#475569",
            letterSpacing: "0.08em",
            textTransform: "uppercase",
          }}
        >
          {slideIndex + 1} / {totalSlides}
        </span>
      </div>

      {/* Main Slide Body */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px 64px",
          background:
            "radial-gradient(circle at 85% 20%, rgba(234, 88, 12, 0.14) 0%, rgba(12, 27, 51, 0.6) 45%, #061124 100%)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            marginBottom: "36px",
          }}
        >
          <div
            style={{
              backgroundColor: slide.isCover
                ? "rgba(234, 88, 12, 0.2)"
                : accentHex,
              border: `2px solid ${accentHex}`,
              borderRadius: slide.isCover ? "999px" : "14px",
              padding: slide.isCover ? "10px 24px" : "12px 24px",
              color: "#ffffff",
              fontSize: slide.isCover ? "20px" : "30px",
              fontWeight: 900,
              letterSpacing: "0.08em",
            }}
          >
            {slide.badge}
          </div>
        </div>

        <div
          style={{
            fontSize: slide.isCover ? "62px" : "52px",
            fontWeight: 900,
            lineHeight: 1.16,
            color: "#ffffff",
            letterSpacing: "-0.02em",
            marginBottom: "34px",
          }}
        >
          {slide.heading}
        </div>

        <div
          style={{
            fontSize: "30px",
            lineHeight: 1.5,
            color: "#cbd5e1",
            borderLeft: `4px solid ${accentHex}`,
            paddingLeft: "28px",
          }}
        >
          {slide.body}
        </div>

        {slide.isCover && (
          <div
            style={{
              marginTop: "56px",
              display: "flex",
              alignItems: "center",
              gap: "12px",
              color: "#fb923c",
              fontSize: "24px",
              fontWeight: 800,
            }}
          >
            <span>Swipe to read the playbook →</span>
          </div>
        )}
      </div>

      {/* Bottom Footer */}
      <div
        style={{
          width: "100%",
          height: "88px",
          backgroundColor: "#0c1b33",
          borderTop: "1px solid rgba(255, 255, 255, 0.14)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingLeft: "64px",
          paddingRight: "64px",
        }}
      >
        <span style={{ color: "#94a3b8", fontSize: "18px", fontWeight: 700 }}>
          {IGNOVA_BRAND.subTagline}
        </span>
        <span style={{ color: "#fb923c", fontSize: "18px", fontWeight: 800 }}>
          {IGNOVA_BRAND.domain}
        </span>
      </div>
    </div>,
    { width: 1080, height: 1350 },
  );

  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export const POST = withLogin(async (req) => {
  try {
    const body = await req.json();
    const {
      title = "Ignova Operational Playbook",
      content = "",
      topicKey = "LEAN_MANUFACTURING",
    } = body;

    const topicMeta =
      IGNOVA_TOPICS[(topicKey as IgnovaTopicKey) || "LEAN_MANUFACTURING"] ||
      IGNOVA_TOPICS.LEAN_MANUFACTURING;

    const slides = parseSlidesFromContent(title, content, topicMeta.label);
    const pdfDoc = await PDFDocument.create();
    const slidePngs: Uint8Array[] = [];

    for (let i = 0; i < slides.length; i++) {
      const pngBytes = await renderSlidePng(
        slides[i],
        i,
        slides.length,
        topicMeta.accentHex,
      );
      slidePngs.push(pngBytes);
      const embedded = await pdfDoc.embedPng(pngBytes);
      const page = pdfDoc.addPage([1080, 1350]);
      page.drawImage(embedded, {
        x: 0,
        y: 0,
        width: 1080,
        height: 1350,
      });
    }

    const pdfBytes = await pdfDoc.save();
    const safeSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 30);

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const pdfBlob = await put(
        `carousels/${Date.now()}-${safeSlug}.pdf`,
        Buffer.from(pdfBytes),
        {
          access: "public",
          contentType: "application/pdf",
        },
      );

      const coverBlob = await put(
        `carousels/${Date.now()}-${safeSlug}-cover.png`,
        Buffer.from(slidePngs[0]),
        {
          access: "public",
          contentType: "image/png",
        },
      );

      return NextResponse.json({
        pdfUrl: pdfBlob.url,
        coverUrl: coverBlob.url,
        slideCount: slides.length,
        slides,
      });
    }

    const pdfDataUrl = `data:application/pdf;base64,${Buffer.from(pdfBytes).toString("base64")}`;
    const coverDataUrl = `data:image/png;base64,${Buffer.from(slidePngs[0]).toString("base64")}`;
    return NextResponse.json({
      pdfUrl: pdfDataUrl,
      coverUrl: coverDataUrl,
      slideCount: slides.length,
      slides,
    });
  } catch (error: unknown) {
    console.error("Carousel generation error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate PDF carousel";
    return NextResponse.json({ error: message }, { status: 500 });
  }
});
