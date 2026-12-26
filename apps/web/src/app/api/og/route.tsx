import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { IGNOVA_BRAND } from "@ignova/shared-types";
import {
  BlueprintGrid,
  BrandFooter,
  BrandHeader,
  FONT_FAMILY,
  HeadlineLines,
  PALETTE,
  brandFonts,
  logoUri,
  navy,
  photoUri,
} from "@/lib/images/brand-kit";
import { CoverLayout, coverLook, readTopic } from "@/lib/images/cover";
import { cleanHeadline, fitHeadline } from "@/lib/images/headline";

export const runtime = "nodejs";

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface CoverDesign {
  width: number;
  height: number;
  margin: number;
  /** Where the photo is drawn, and the navy fades over it. */
  photo: Box;
  fades: string[];
  /** The headline is set against the bottom of its box when `anchor` says so. */
  headline: Box & {
    maxSize: number;
    anchor: "flex-start" | "flex-end" | "center";
  };
}

const SQUARE = 1080;
const MARGIN = 68;
const TEXT_WIDTH = SQUARE - 2 * MARGIN;

const SQUARE_DESIGNS: Record<CoverLayout, CoverDesign> = {
  "photo-below": {
    width: SQUARE,
    height: SQUARE,
    margin: MARGIN,
    photo: { top: 430, left: 0, width: SQUARE, height: 650 },
    fades: [
      `linear-gradient(180deg, ${navy(1)} 0%, ${navy(0.35)} 34%, ${navy(0.12)} 62%, ${navy(0.92)} 100%)`,
    ],
    headline: {
      top: 196,
      left: MARGIN,
      width: TEXT_WIDTH,
      height: 372,
      maxSize: 100,
      anchor: "flex-start",
    },
  },
  "photo-beside": {
    width: SQUARE,
    height: SQUARE,
    margin: MARGIN,
    photo: { top: 0, left: 300, width: 780, height: SQUARE },
    fades: [
      `linear-gradient(90deg, ${navy(1)} 0%, ${navy(0.72)} 42%, ${navy(0.3)} 100%)`,
      `linear-gradient(180deg, ${navy(0.55)} 0%, ${navy(0)} 26%, ${navy(0)} 70%, ${navy(0.9)} 100%)`,
    ],
    headline: {
      top: 220,
      left: MARGIN,
      width: 800,
      height: 660,
      maxSize: 104,
      anchor: "center",
    },
  },
  "photo-behind": {
    width: SQUARE,
    height: SQUARE,
    margin: MARGIN,
    photo: { top: 0, left: 0, width: SQUARE, height: SQUARE },
    fades: [
      `linear-gradient(180deg, ${navy(0.6)} 0%, ${navy(0.12)} 24%, ${navy(0.5)} 48%, ${navy(0.94)} 74%, ${navy(1)} 100%)`,
    ],
    headline: {
      top: 420,
      left: MARGIN,
      width: TEXT_WIDTH,
      height: 500,
      maxSize: 100,
      anchor: "flex-end",
    },
  },
};

/** For link previews: laid out like the share image of ignovaconsulting.com. */
const LANDSCAPE_DESIGN: CoverDesign = {
  width: 1200,
  height: 630,
  margin: 64,
  photo: { top: 0, left: 480, width: 720, height: 630 },
  fades: [
    `linear-gradient(90deg, ${navy(1)} 0%, ${navy(0.6)} 45%, ${navy(0.25)} 100%)`,
    `linear-gradient(180deg, ${navy(0.5)} 0%, ${navy(0)} 30%, ${navy(0)} 65%, ${navy(0.85)} 100%)`,
  ],
  headline: {
    top: 164,
    left: 64,
    width: 820,
    height: 330,
    maxSize: 76,
    anchor: "center",
  },
};

/**
 * The branded cover of a post. It is public, because Make.com and LinkedIn
 * download it.
 *
 * `title` is always shown in full. `topic` picks the photos, `seed` the photo
 * and layout, and `aspect=landscape` gives 1200 × 630. Links saved by older
 * versions, with the headline in `h1` and `h2`, still work.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const topic = readTopic(params.get("topic"));
  const { photo, layout } = coverLook(params);
  const design =
    params.get("aspect") === "landscape"
      ? LANDSCAPE_DESIGN
      : SQUARE_DESIGNS[layout];

  const headline =
    cleanHeadline(
      params.get("title") ||
        [params.get("h1"), params.get("h2")].filter(Boolean).join(" "),
    ) || IGNOVA_BRAND.subTagline;
  const fitted = fitHeadline(headline, design.headline);

  const [fonts, logo, photoSrc] = await Promise.all([
    brandFonts(),
    logoUri(),
    photoUri(photo),
  ]);

  const { width, height, margin } = design;
  const frame = { width, margin, unit: width === SQUARE ? 1 : 0.8 };

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        position: "relative",
        width,
        height,
        backgroundColor: PALETTE.navy,
        fontFamily: FONT_FAMILY,
        color: "#ffffff",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a PNG */}
      <img
        src={photoSrc}
        alt=""
        style={{ position: "absolute", ...design.photo, objectFit: "cover" }}
      />
      {design.fades.map((background) => (
        <div
          key={background}
          style={{ position: "absolute", ...design.photo, background }}
        />
      ))}
      <BlueprintGrid width={width} height={height} step={56} />
      <BrandHeader {...frame} logo={logo} topic={topic} />
      <div
        style={{
          position: "absolute",
          top: design.headline.top,
          left: design.headline.left,
          height: design.headline.height,
          display: "flex",
          flexDirection: "column",
          justifyContent: design.headline.anchor,
        }}
      >
        <HeadlineLines {...fitted} />
      </div>
      <BrandFooter {...frame} text={IGNOVA_BRAND.subTagline} />
    </div>,
    {
      width,
      height,
      fonts,
      headers: {
        "Cache-Control":
          "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400",
      },
    },
  );
}
