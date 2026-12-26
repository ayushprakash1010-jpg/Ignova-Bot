import { AxiosError, AxiosResponse } from "axios";
import { getApiErrorMessage } from "./errors";

const answered = (data: unknown) =>
  new AxiosError("failed", undefined, undefined, undefined, {
    data,
  } as AxiosResponse);

describe("getApiErrorMessage", () => {
  it("gives the reason from the API", () => {
    expect(
      getApiErrorMessage(answered({ error: "Draft not found" }), "Failed."),
    ).toBe("Draft not found");
    expect(
      getApiErrorMessage(answered({ message: ["a", "b"] }), "Failed."),
    ).toBe("a, b");
  });

  it("falls back when the API gave no reason", () => {
    expect(getApiErrorMessage(answered("<html>"), "Failed.")).toBe("Failed.");
    expect(getApiErrorMessage(new Error("bug"), "Failed.")).toBe("Failed.");
  });

  it("says so when the server didn't answer", () => {
    expect(
      getApiErrorMessage(new AxiosError("Network Error"), "Failed."),
    ).toMatch(/^Failed\. The server didn't answer/);
  });
});
