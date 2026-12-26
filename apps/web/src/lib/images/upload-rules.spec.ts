import { uploadProblem } from "./upload-rules";

const file = (type: string, megabytes: number) =>
  new File([new Uint8Array(megabytes * 1024 * 1024)], "photo", { type });

describe("uploadProblem", () => {
  it("accepts ordinary images up to 4 MB", () => {
    expect(uploadProblem(file("image/jpeg", 4))).toBeUndefined();
    expect(uploadProblem(file("image/png", 1))).toBeUndefined();
  });

  it("says why a file can't be used", () => {
    expect(uploadProblem(file("image/svg+xml", 1))).toMatch(/JPG, PNG/);
    expect(uploadProblem(file("text/html", 1))).toMatch(/JPG, PNG/);
    expect(uploadProblem(file("image/png", 5))).toMatch(/smaller than 4 MB/);
  });
});
