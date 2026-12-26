import { isUnconfirmed } from "./scheduled-post";

describe("isUnconfirmed", () => {
  it("is true when a post was sent but nobody knows if it is live", () => {
    expect(
      isUnconfirmed({ status: "PUBLISHED", publishConfirmed: false }),
    ).toBe(true);
    expect(isUnconfirmed({ status: "FAILED", publishConfirmed: false })).toBe(
      true,
    );
  });

  it("is false for confirmed posts, plain failures and posts from before", () => {
    expect(isUnconfirmed({ status: "PUBLISHED", publishConfirmed: true })).toBe(
      false,
    );
    expect(isUnconfirmed({ status: "FAILED", publishConfirmed: null })).toBe(
      false,
    );
    expect(isUnconfirmed({ status: "PUBLISHED" })).toBe(false);
    expect(isUnconfirmed({ status: "QUEUED", publishConfirmed: false })).toBe(
      false,
    );
  });
});
