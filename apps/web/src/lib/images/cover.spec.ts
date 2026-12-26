import { existsSync } from "node:fs";
import {
  coverLook,
  isCover,
  readTopic,
  shuffleCover,
  TOPIC_PHOTOS,
} from "./cover";

const COVER =
  "https://ignova-bot.vercel.app/api/og?title=Five%20whys&topic=SIX_SIGMA&seed=4b1f";
const look = (url: string) => coverLook(new URL(url).searchParams);

describe("covers", () => {
  it("have a photo on disk for every topic", () => {
    const photos = Object.values(TOPIC_PHOTOS).flat();

    expect(
      photos.filter((photo) => !existsSync(`assets/photos/${photo}.jpg`)),
    ).toEqual([]);
  });

  it("change both photo and layout at every shuffle, twelve times", () => {
    const seen = new Set<string>();
    let url = COVER;
    for (let i = 0; i < 12; i++) {
      const before = look(url);
      seen.add(`${before.photo} ${before.layout}`);
      url = shuffleCover(url);
      expect(look(url).photo).not.toBe(before.photo);
      expect(look(url).layout).not.toBe(before.layout);
    }
    expect(seen.size).toBe(12);
  });

  it("stay full public addresses with the same headline when shuffled", () => {
    const shuffled = new URL(shuffleCover(COVER));

    expect(shuffled.origin).toBe("https://ignova-bot.vercel.app");
    expect(shuffled.searchParams.get("title")).toBe("Five whys");
    expect(shuffled.searchParams.get("topic")).toBe("SIX_SIGMA");
    expect(isCover(shuffled.toString())).toBe(true);
  });

  it("keep one look for a cover without a seed", () => {
    const url = "https://ignova-bot.vercel.app/api/og?title=Five%20whys";

    expect(look(url)).toEqual(look(url));
  });

  it("know the six topics and nothing else", () => {
    expect(readTopic("six_sigma")).toBe("SIX_SIGMA");
    expect(readTopic("toString")).toBeUndefined();
    expect(readTopic(null)).toBeUndefined();
  });
});
