import { handlers } from "../../../../../auth";

/** Seconds. A sign-in may have to wait for the API to wake up. */
export const maxDuration = 60;

export const { GET, POST } = handlers;
