import {
  cleanHeadline,
  fitHeadline,
  HEADLINE_LINE_HEIGHT,
  textWidth,
} from "./headline";

const BOX = { width: 952, height: 520, maxSize: 112 };
const textOf = ({ lines }: ReturnType<typeof fitHeadline>) =>
  lines.map((line) => line.text).join(" ");

describe("fitHeadline", () => {
  it.each([
    "Five whys, one gauge",
    "PLI money is not a skills plan",
    "Why seven in ten sensor pilots stop after a single production line in Indian component plants, and what the other three did before they bought the first gateway for the second line of the same plant",
    "Unternehmensführungskräfteentwicklungsprogramm für Produktionsleiter",
  ])("keeps every word inside the box: %s", (headline) => {
    const fitted = fitHeadline(headline, BOX);

    expect(textOf(fitted)).toBe(headline);
    expect(
      fitted.lines.length * fitted.size * HEADLINE_LINE_HEIGHT,
    ).toBeLessThanOrEqual(BOX.height);
    for (const { text } of fitted.lines) {
      expect(textWidth(text) * fitted.size).toBeLessThanOrEqual(BOX.width);
    }
  });

  it("starts the orange part at a pause", () => {
    const { lines } = fitHeadline(
      "₹900 crore plant. Who runs the second shift?",
      BOX,
    );
    const orange = lines.filter((line) => line.accent).map(({ text }) => text);

    expect(orange.join(" ")).toBe("Who runs the second shift?");
  });

  it("uses both colours when there is no pause", () => {
    const { lines } = fitHeadline("PLI money is not a skills plan", BOX);

    expect(new Set(lines.map((line) => line.accent)).size).toBe(2);
  });
});

describe("cleanHeadline", () => {
  it.each([
    ["🚀 Scrap fell  by half", "Scrap fell by half"],
    ["Maruti gets inv..", "Maruti gets"],
    ["What the audit found...", "What the audit found"],
    ["Rs. 500 a day", "₹500 a day"],
    ["₹1,200 crore for Pune", "₹1,200\u00a0crore for Pune"],
    ["Industry 4.0 in Pune", "Industry\u00a04.0 in Pune"],
  ])("tidies %j", (title, expected) => {
    expect(cleanHeadline(title)).toBe(expected);
  });
});
