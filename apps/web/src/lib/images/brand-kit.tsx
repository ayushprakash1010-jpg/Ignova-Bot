import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  IGNOVA_BRAND,
  IGNOVA_TOPICS,
  IgnovaTopicKey,
} from "@ignova/shared-types";
import { PhotoName } from "./cover";
import {
  FittedHeadline,
  HEADLINE_LINE_HEIGHT,
  HEADLINE_SPACING_EM,
  textWidth,
} from "./headline";

/** Fonts, logo and photos for generated images. Everything is read from `assets`. */

/** Taken from ignovaconsulting.com. */
export const PALETTE = {
  navy: "#0B2038",
  orange: "#DF7C36",
  orangeLight: "#F59E56",
  mist: "#C9D3E0",
} as const;

/** The brand's navy, see-through, for fades over photos. */
export const navy = (opacity: number) => `rgba(11, 32, 56, ${opacity})`;

/** Inter, with a second file for letters the first one lacks, such as ₹. */
export const FONT_FAMILY = "Inter, Inter Extended";

const files = new Map<string, Promise<Buffer>>();

/** Kept in memory while the server runs. A failed read is tried again next time. */
function asset(path: string): Promise<Buffer> {
  let file = files.get(path);
  if (!file) {
    file = readFile(
      join(/* turbopackIgnore: true */ process.cwd(), "assets", path),
    );
    file.catch(() => files.delete(path));
    files.set(path, file);
  }
  return file;
}

async function dataUri(path: string, type: string): Promise<string> {
  return `data:${type};base64,${(await asset(path)).toString("base64")}`;
}

export function readPhoto(name: PhotoName): Promise<Buffer> {
  return asset(`photos/${name}.jpg`);
}

export function photoUri(name: PhotoName): Promise<string> {
  return dataUri(`photos/${name}.jpg`, "image/jpeg");
}

export function logoUri(): Promise<string> {
  return dataUri("logo.png", "image/png");
}

export function brandFonts() {
  return Promise.all(
    (
      [
        ["Inter", "latin", 500],
        ["Inter", "latin", 800],
        ["Inter Extended", "latin-ext", 500],
        ["Inter Extended", "latin-ext", 800],
      ] as const
    ).map(async ([name, subset, weight]) => ({
      name,
      weight,
      style: "normal" as const,
      data: await asset(`fonts/inter-${subset}-${weight}-normal.woff`),
    })),
  );
}

/** The logo is navy, so it always sits on a white tile. */
function LogoTile({ src, height }: { src: string; height: number }) {
  const logoHeight = height * 0.5;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height,
        padding: `0 ${height * 0.32}px`,
        borderRadius: height * 0.2,
        backgroundColor: "#ffffff",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a PNG */}
      <img
        src={src}
        alt=""
        height={logoHeight}
        width={(logoHeight * 640) / 196}
      />
    </div>
  );
}

interface FrameProps {
  width: number;
  margin: number;
  /** 1 on images 1080 px wide; smaller where the small print should shrink. */
  unit?: number;
}

/** Orange bar, logo, and the topic in a pill. */
export function BrandHeader({
  width,
  margin,
  unit = 1,
  logo,
  topic,
}: FrameProps & { logo: string; topic?: IgnovaTopicKey }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        style={{
          height: 10 * unit,
          background: `linear-gradient(90deg, ${PALETTE.orange}, ${PALETTE.orangeLight})`,
        }}
      />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: `${52 * unit}px ${margin}px 0`,
        }}
      >
        <LogoTile src={logo} height={92 * unit} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14 * unit,
            padding: `${14 * unit}px ${26 * unit}px`,
            borderRadius: 999,
            border: "1.5px solid rgba(255, 255, 255, 0.22)",
            backgroundColor: navy(0.82),
            color: PALETTE.orangeLight,
            fontSize: 24 * unit,
            fontWeight: 800,
            letterSpacing: "0.06em",
            textTransform: "uppercase",
          }}
        >
          <div
            style={{
              width: 11 * unit,
              height: 11 * unit,
              borderRadius: 999,
              backgroundColor: PALETTE.orange,
            }}
          />
          {topic ? IGNOVA_TOPICS[topic].label : IGNOVA_BRAND.subTagline}
        </div>
      </div>
    </div>
  );
}

/** A line of small print, and the website. */
export function BrandFooter({
  width,
  margin,
  unit = 1,
  text,
}: FrameProps & { text: string }) {
  // Several publishers can be credited, and each name is shown in full.
  const room = width - 2 * margin - 300 * unit;
  const size = Math.min(25 * unit, room / textWidth(text));
  return (
    <div
      style={{
        position: "absolute",
        bottom: 44 * unit,
        left: margin,
        width: width - 2 * margin,
        display: "flex",
        justifyContent: "space-between",
        paddingTop: 24 * unit,
        borderTop: "1.5px solid rgba(255, 255, 255, 0.24)",
        fontSize: 25 * unit,
        fontWeight: 500,
        color: PALETTE.mist,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          whiteSpace: "nowrap",
          fontSize: size,
        }}
      >
        {text}
      </div>
      <div style={{ display: "flex", color: "#ffffff" }}>
        {IGNOVA_BRAND.domain}
      </div>
    </div>
  );
}

/** The headline, one line at a time, the way `fitHeadline` broke it. */
export function HeadlineLines({ size, lines }: FittedHeadline) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        fontSize: size,
        fontWeight: 800,
        lineHeight: HEADLINE_LINE_HEIGHT,
        letterSpacing: `${HEADLINE_SPACING_EM}em`,
      }}
    >
      {lines.map(({ text, accent }, i) => (
        <div
          key={i}
          style={{
            whiteSpace: "nowrap",
            color: accent ? PALETTE.orangeLight : "#ffffff",
          }}
        >
          {text}
        </div>
      ))}
    </div>
  );
}

/** The faint grid behind the headlines on ignovaconsulting.com. */
export function BlueprintGrid({
  width,
  height,
  step,
}: {
  width: number;
  height: number;
  step: number;
}) {
  const lines = (length: number) =>
    Array.from({ length: Math.floor(length / step) }, (_, i) => (i + 1) * step);
  return (
    <svg
      width={width}
      height={height}
      style={{ position: "absolute", top: 0, left: 0 }}
    >
      <path
        d={[
          ...lines(width).map((x) => `M${x} 0V${height}`),
          ...lines(height).map((y) => `M0 ${y}H${width}`),
        ].join("")}
        stroke="#ffffff"
        strokeOpacity={0.045}
        strokeWidth={1}
      />
    </svg>
  );
}
