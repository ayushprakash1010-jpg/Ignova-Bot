import { queueQuery, readQueueFilters } from "./queue-filters";

it("reads back what it wrote", () => {
  const filters = { status: "REJECTED", topic: "SIX_SIGMA" } as const;
  expect(readQueueFilters(new URLSearchParams(queueQuery(filters)))).toEqual(
    filters,
  );
  expect(queueQuery({ status: "DRAFT", topic: null })).toBe("");
});

it("ignores filters that don't exist", () => {
  expect(
    readQueueFilters(new URLSearchParams("status=toString&topic=GOLF")),
  ).toEqual({ status: "DRAFT", topic: null });
});
