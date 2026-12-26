import { reviewActionFor } from "./review-shortcuts";

const quietPage = { querySelector: () => null } as unknown as Document;

/** A key press on an element that is, or is inside, `inside`. */
const press = (key: string, inside = "main", extra = {}) =>
  ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    target: {
      closest: (selector: string) =>
        selector.split(", ").includes(inside) ? {} : null,
    },
    ...extra,
  }) as unknown as KeyboardEvent;

describe("reviewActionFor", () => {
  it.each([
    ["a", "approve"],
    ["R", "reject"],
    ["s", "skip"],
    ["e", "edit"],
    ["x", null],
    ["Enter", null],
  ])("%s means %s", (key, action) => {
    expect(reviewActionFor(press(key), quietPage)).toBe(action);
  });

  it.each([
    "input",
    "textarea",
    "select",
    '[role="combobox"]',
    '[role="dialog"]',
  ])("is off inside %s", (inside) => {
    expect(reviewActionFor(press("a", inside), quietPage)).toBeNull();
  });

  it("is off while a dialog is open, wherever the focus is", () => {
    const page = { querySelector: () => ({}) } as unknown as Document;
    expect(reviewActionFor(press("r"), page)).toBeNull();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])(
    "leaves browser shortcuts alone: %p",
    (keys) => {
      expect(reviewActionFor(press("r", "main", keys), quietPage)).toBeNull();
    },
  );

  it("counts a held key once", () => {
    expect(
      reviewActionFor(press("s", "main", { repeat: true }), quietPage),
    ).toBeNull();
  });
});
