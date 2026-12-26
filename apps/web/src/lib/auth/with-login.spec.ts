import { readdirSync } from "node:fs";
import { NextRequest } from "next/server";
import { auth } from "../../../auth";
import { withLogin } from "./with-login";

jest.mock("../../../auth", () => ({ auth: jest.fn() }));

const signedIn = (session: unknown) =>
  (auth as jest.Mock).mockResolvedValue(session);
const request = () =>
  new NextRequest("http://localhost/api/x", { method: "POST", body: "{}" });

describe("routes that store or draw images", () => {
  // Read from disk, so a new image route can't be forgotten.
  const routes = readdirSync("src/app/api").filter((name) =>
    /^(upload|generate-)/.test(name),
  );

  it("are the four we know", () => {
    expect(routes).toHaveLength(4);
  });

  it.each(routes)("%s refuses people who are not signed in", async (name) => {
    signedIn(null);
    const { POST } = await import(`../../app/api/${name}/route`);

    expect((await POST(request())).status).toBe(401);
  });
});

describe("withLogin", () => {
  it("refuses a session without an API token", async () => {
    signedIn({ user: { email: "someone@example.com" } });
    const handler = jest.fn();

    expect((await withLogin(handler)(request())).status).toBe(401);
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers a failure with a message the studio can show", async () => {
    jest.spyOn(console, "error").mockImplementation();
    signedIn({ accessToken: "token" });
    const response = await withLogin(async () => {
      throw new Error("Storage is full.");
    })(request());

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Storage is full." });
  });
});
