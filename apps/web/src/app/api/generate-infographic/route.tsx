import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import {
  InfographicContent,
  MIN_INFOGRAPHIC_STATS,
} from "@ignova/shared-types";
import { withLogin } from "@/lib/auth/with-login";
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
import { readTopic, topicPhotos } from "@/lib/images/cover";
import {
  HEADLINE_LINE_HEIGHT,
  HEADLINE_SPACING_EM,
  cleanHeadline,
  countLines,
  fitHeadline,
  textWidth,
} from "@/lib/images/headline";
import { storeImage } from "@/lib/images/store-image";

export const runtime = "nodejs";

/** 4:5, the tallest shape LinkedIn shows in full on a phone. */
const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 68;
const INNER_WIDTH = WIDTH - 2 * MARGIN;
const BODY_TOP = 200;
const BODY_HEIGHT = HEIGHT - BODY_TOP - 150;

const HEADLINE_BOX = { width: INNER_WIDTH, height: 230, maxSize: 80 };
/** Between the headline, the figures, the points and the takeaway. */
const MIN_GAP = 28;
const CARD_GAP = 20;
const CARD_PADDING = 28;
const POINT_INDENT = 76;
const LINE_HEIGHT = 1.3;
/** Short texts are drawn larger and long ones smaller, so the image is full and nothing is cut. */
const MAX_SCALE = 1.4;
const MIN_SCALE = 0.6;

type Stat = InfographicContent["stats"][number];

/** Two figures side by side; with three, the first gets a row of its own. */
function toRows(stats: Stat[]): Stat[][] {
  const first = stats.length % 2 === 1 ? [stats.slice(0, 1)] : [];
  const rest = stats.slice(first.length);
  return [
    ...first,
    ...Array.from({ length: rest.length / 2 }, (_, i) =>
      rest.slice(2 * i, 2 * i + 2),
    ),
  ];
}

function cardWidth(cardsInRow: number): number {
  return (INNER_WIDTH - (cardsInRow - 1) * CARD_GAP) / cardsInRow;
}

/** Height of everything below the headline when the text is drawn at `scale`. */
function bodyHeight(
  { points, takeaway }: InfographicContent,
  rows: Stat[][],
  scale: number,
): number {
  const text = (value: string, size: number, width: number) =>
    countLines(value, size * scale, width) * size * scale * LINE_HEIGHT;

  const statHeights = rows.map((row) => {
    const width = cardWidth(row.length) - 2 * CARD_PADDING;
    const label = Math.max(...row.map((stat) => text(stat.label, 28, width)));
    return 84 * scale * 1.15 + label + 2 * CARD_PADDING * scale + CARD_GAP;
  });
  const pointHeights = points.map(
    ({ title, detail }) =>
      text(title, 32, INNER_WIDTH - POINT_INDENT) +
      text(detail, 28, INNER_WIDTH - POINT_INDENT) +
      18,
  );
  const takeawayHeight = takeaway
    ? text(takeaway, 32, INNER_WIDTH - 80) + 60 * scale
    : 0;
  return [...statHeights, ...pointHeights, takeawayHeight].reduce(
    (sum, height) => sum + height,
    0,
  );
}

function isContent(value: unknown): value is InfographicContent {
  const content = value as Partial<InfographicContent> | undefined;
  return (
    typeof content?.headline === "string" &&
    Array.isArray(content.stats) &&
    content.stats.length >= MIN_INFOGRAPHIC_STATS &&
    Array.isArray(content.points)
  );
}

/**
 * Draws an infographic and stores it. The words and figures come from the API,
 * which checked them against the draft's source: nothing is added here.
 */
export const POST = withLogin(async (req) => {
  const { topicKey, content } = await req.json();
  if (!isContent(content)) {
    return NextResponse.json(
      { error: "There is no infographic text to draw." },
      { status: 400 },
    );
  }

  const topic = readTopic(topicKey);
  const { stats, points, takeaway, source } = content;
  const rows = toRows(stats);
  const headline = fitHeadline(cleanHeadline(content.headline), HEADLINE_BOX);

  const headlineHeight =
    headline.lines.length * headline.size * HEADLINE_LINE_HEIGHT;
  const room = BODY_HEIGHT - headlineHeight - 3 * MIN_GAP;
  let scale = MAX_SCALE;
  while (scale > MIN_SCALE && bodyHeight(content, rows, scale) > room) {
    scale -= 0.04;
  }

  const [fonts, logo, photo] = await Promise.all([
    brandFonts(),
    logoUri(),
    photoUri(topicPhotos(topic)[0]),
  ]);

  const image = new ImageResponse(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: PALETTE.navy,
        fontFamily: FONT_FAMILY,
        color: "#ffffff",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a PNG */}
      <img
        src={photo}
        alt=""
        style={{
          position: "absolute",
          top: 0,
          left: 360,
          width: 720,
          height: 520,
          objectFit: "cover",
        }}
      />
      {[
        `linear-gradient(90deg, ${navy(1)} 0%, ${navy(0.72)} 50%, ${navy(0.5)} 100%)`,
        `linear-gradient(180deg, ${navy(0.3)} 0%, ${navy(0.5)} 55%, ${navy(1)} 100%)`,
      ].map((background) => (
        <div
          key={background}
          style={{
            position: "absolute",
            top: 0,
            left: 360,
            width: 720,
            height: 521,
            background,
          }}
        />
      ))}
      <BlueprintGrid width={WIDTH} height={HEIGHT} step={56} />
      <BrandHeader width={WIDTH} margin={MARGIN} logo={logo} topic={topic} />

      <div
        style={{
          position: "absolute",
          top: BODY_TOP,
          left: MARGIN,
          width: INNER_WIDTH,
          height: BODY_HEIGHT,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <HeadlineLines {...headline} />

        <div
          style={{ display: "flex", flexDirection: "column", gap: CARD_GAP }}
        >
          {rows.map((row, i) => {
            const inner = cardWidth(row.length) - 2 * CARD_PADDING;
            const valueSize = Math.min(
              84 * scale,
              ...row.map(({ value }) => inner / textWidth(value)),
            );
            return (
              <div key={i} style={{ display: "flex", gap: CARD_GAP }}>
                {row.map(({ value, label }) => (
                  <div
                    key={value + label}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      width: cardWidth(row.length),
                      padding: `${CARD_PADDING * scale}px ${CARD_PADDING}px`,
                      borderRadius: 20,
                      border: "1.5px solid rgba(255, 255, 255, 0.16)",
                      backgroundColor: "rgba(20, 48, 82, 0.92)",
                    }}
                  >
                    <div
                      style={{
                        whiteSpace: "nowrap",
                        fontSize: valueSize,
                        fontWeight: 800,
                        lineHeight: 1.15,
                        letterSpacing: `${HEADLINE_SPACING_EM}em`,
                        color: PALETTE.orangeLight,
                      }}
                    >
                      {value}
                    </div>
                    <div
                      style={{
                        fontSize: 28 * scale,
                        fontWeight: 500,
                        lineHeight: LINE_HEIGHT,
                        color: "#ffffff",
                      }}
                    >
                      {label}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        {points.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {points.map(({ title, detail }, i) => (
              <div key={title} style={{ display: "flex" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 50,
                    height: 50,
                    marginRight: POINT_INDENT - 50,
                    borderRadius: 999,
                    backgroundColor: PALETTE.orange,
                    fontSize: 26,
                    fontWeight: 800,
                  }}
                >
                  {i + 1}
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    width: INNER_WIDTH - POINT_INDENT,
                    lineHeight: LINE_HEIGHT,
                  }}
                >
                  <div style={{ fontSize: 32 * scale, fontWeight: 800 }}>
                    {title}
                  </div>
                  <div
                    style={{
                      fontSize: 28 * scale,
                      fontWeight: 500,
                      color: PALETTE.mist,
                    }}
                  >
                    {detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {takeaway && (
          <div
            style={{
              display: "flex",
              padding: `${30 * scale}px 36px`,
              borderRadius: 20,
              borderLeft: `10px solid ${PALETTE.orange}`,
              backgroundColor: "#ffffff",
              color: PALETTE.navy,
              fontSize: 32 * scale,
              fontWeight: 800,
              lineHeight: LINE_HEIGHT,
            }}
          >
            {takeaway}
          </div>
        )}
      </div>

      <BrandFooter
        width={WIDTH}
        margin={MARGIN}
        text={source ? `Source: ${source}` : "IGNOVA CONSULTING"}
      />
    </div>,
    { width: WIDTH, height: HEIGHT, fonts },
  );

  return NextResponse.json({
    url: await storeImage(
      "infographic.png",
      Buffer.from(await image.arrayBuffer()),
      "image/png",
    ),
  });
});
