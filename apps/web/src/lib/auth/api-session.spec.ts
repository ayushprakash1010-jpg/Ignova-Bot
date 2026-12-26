import { connectLinkedIn, logIn, renewIfDue } from "./api-session";

const NOW = Date.UTC(2026, 0, 1);
const MINUTE = 60_000;

function token(minutesLeft: number, role = "EDITOR"): string {
  const payload = { exp: (NOW + minutesLeft * MINUTE) / 1000, role };
  return `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
}

/** Answers each API call in turn. `null` means the API can't be reached. */
function apiAnswers(...answers: Array<[status: number, body: object] | null>) {
  const fetchMock = jest.spyOn(global, "fetch");
  for (const answer of answers) {
    if (answer) {
      const [status, body] = answer;
      fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
    } else {
      fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    }
  }
  return fetchMock;
}

afterEach(() => jest.restoreAllMocks());

describe("logIn", () => {
  it("returns the person with both tokens", async () => {
    apiAnswers(
      [201, { data: { accessToken: "a", refreshToken: "r" } }],
      [200, { data: { id: "1", name: "Asha", role: "ADMIN" } }],
    );

    expect(await logIn("asha@example.com", "pw")).toEqual({
      user: {
        id: "1",
        name: "Asha",
        email: "asha@example.com",
        role: "ADMIN",
        accessToken: "a",
        refreshToken: "r",
      },
    });
  });

  it.each([
    ["invalid", [401, { error: "Invalid credentials" }]],
    ["disabled", [401, { error: "Account disabled" }]],
    ["too_many_attempts", [429, { error: "Too many requests" }]],
    ["unreachable", [502, {}]],
    ["unreachable", null],
  ] as const)("says that a login failed: %s", async (failure, answer) => {
    apiAnswers(answer as [number, object] | null);

    expect(await logIn("asha@example.com", "pw")).toEqual({ failure });
  });
});

describe("renewIfDue", () => {
  it("leaves a token alone that is good for a while", async () => {
    const fetchMock = apiAnswers();
    const session = { accessToken: token(10), refreshToken: "r" };

    expect(await renewIfDue(session, NOW)).toBe(session);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([1, -60])("renews a token with %i minutes left", async (minutes) => {
    const fresh = token(15, "ADMIN");
    apiAnswers([201, { data: { accessToken: fresh, refreshToken: "r2" } }]);

    expect(
      await renewIfDue({ accessToken: token(minutes), refreshToken: "r" }, NOW),
    ).toEqual({ accessToken: fresh, refreshToken: "r2", role: "ADMIN" });
  });

  it("ends the session when the API refuses to renew it", async () => {
    apiAnswers([401, { error: "Unauthorized" }]);

    expect(
      await renewIfDue({ accessToken: token(-1), refreshToken: "r" }, NOW),
    ).toBeNull();
  });

  it("keeps the session while the API is down", async () => {
    const session = { accessToken: token(-1), refreshToken: "r" };
    apiAnswers(null, [503, {}]);

    expect(await renewIfDue(session, NOW)).toBe(session);
    expect(await renewIfDue(session, NOW)).toBe(session);
  });

  it("ends an old session without a refresh token once it expires", async () => {
    const session = { accessToken: token(1) };

    expect(await renewIfDue(session, NOW)).toBe(session);
    expect(await renewIfDue(session, NOW + 2 * MINUTE)).toBeNull();
    expect(await renewIfDue({}, NOW)).toBeNull();
  });
});

describe("connectLinkedIn", () => {
  it("sends the connection in the signed-in person's name", async () => {
    const fetchMock = apiAnswers([201, {}], [500, {}]);
    const account = { providerAccountId: "li-1", access_token: "li-token" };

    expect(await connectLinkedIn({ accessToken: "a" }, account)).toBe(true);
    expect(await connectLinkedIn({ accessToken: "a" }, account)).toBe(false);
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "Bearer a",
    });
  });
});
