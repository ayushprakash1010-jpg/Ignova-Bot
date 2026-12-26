import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../auth";

/**
 * Wraps a route that stores or draws images: only people signed in to IGNOVA
 * may call it, and a failure is answered with a message the studio can show.
 */
export function withLogin(handler: (req: NextRequest) => Promise<Response>) {
  return async (req: NextRequest): Promise<Response> => {
    const session = await auth();
    if (!session?.accessToken) {
      return NextResponse.json(
        { error: "Sign in again to do this." },
        { status: 401 },
      );
    }
    try {
      return await handler(req);
    } catch (error) {
      console.error(`${req.nextUrl.pathname} failed:`, error);
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "It failed." },
        { status: 500 },
      );
    }
  };
}
