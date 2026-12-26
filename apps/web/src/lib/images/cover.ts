import { IgnovaTopicKey } from "@ignova/shared-types";

/** Photos in `assets/photos`. Each one was looked at: all show factories at work. */
export type PhotoName =
  | "automation-cell"
  | "car-body-line"
  | "drawing-review"
  | "foundry"
  | "lathe"
  | "metrology-bench"
  | "operator-panel"
  | "plant-floor"
  | "plant-hall"
  | "process-line"
  | "process-pipes"
  | "robot-line"
  | "team-at-machine"
  | "technician"
  | "welder"
  | "welding-robot";

/**
 * Four per topic. With three layouts that makes twelve covers, and both the
 * photo and the layout change at every shuffle.
 */
export const TOPIC_PHOTOS: Record<
  IgnovaTopicKey,
  readonly [PhotoName, PhotoName, PhotoName, PhotoName]
> = {
  MANUFACTURING_IN_INDIA: ["plant-hall", "foundry", "car-body-line", "welder"],
  INDUSTRY_4_0: [
    "welding-robot",
    "robot-line",
    "automation-cell",
    "car-body-line",
  ],
  IOT_IMPLEMENTATION: [
    "operator-panel",
    "process-pipes",
    "technician",
    "automation-cell",
  ],
  LEAN_MANUFACTURING: ["process-line", "plant-floor", "lathe", "plant-hall"],
  SIX_SIGMA: ["metrology-bench", "lathe", "automation-cell", "process-line"],
  BUILDING_LEADERS: [
    "drawing-review",
    "team-at-machine",
    "technician",
    "plant-hall",
  ],
};

const COVER_LAYOUTS = ["photo-below", "photo-beside", "photo-behind"] as const;
export type CoverLayout = (typeof COVER_LAYOUTS)[number];

/** The seed of a cover whose address has none, so each title keeps its look. */
function titleSeed(title: string): number {
  let hash = 0;
  for (const letter of title) {
    hash = (hash * 31 + letter.codePointAt(0)!) % 1_000_003;
  }
  return hash;
}

function readSeed(params: URLSearchParams): number {
  const seed = params.get("seed") ?? "";
  return /^\d{1,9}$/.test(seed)
    ? Number(seed)
    : titleSeed(seed || (params.get("title") ?? ""));
}

function isTopic(value: string): value is IgnovaTopicKey {
  return Object.hasOwn(TOPIC_PHOTOS, value);
}

export function readTopic(value?: string | null): IgnovaTopicKey | undefined {
  const topic = (value ?? "").toUpperCase();
  return isTopic(topic) ? topic : undefined;
}

export function topicPhotos(topic?: IgnovaTopicKey) {
  return TOPIC_PHOTOS[topic ?? "MANUFACTURING_IN_INDIA"];
}

/** The photo and layout for a cover address. */
export function coverLook(params: URLSearchParams): {
  photo: PhotoName;
  layout: CoverLayout;
} {
  const seed = readSeed(params);
  const photos = topicPhotos(readTopic(params.get("topic")));
  return {
    photo: photos[seed % photos.length],
    layout: COVER_LAYOUTS[seed % COVER_LAYOUTS.length],
  };
}

/** The same cover with the next photo and layout. */
export function shuffleCover(coverUrl: string): string {
  const url = new URL(coverUrl);
  url.searchParams.set("seed", String(readSeed(url.searchParams) + 1));
  return url.toString();
}

export function isCover(url: string): boolean {
  return url.includes("/api/og?");
}
