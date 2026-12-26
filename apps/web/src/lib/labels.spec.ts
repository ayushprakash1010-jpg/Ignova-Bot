import { articleStatusLabel, topicLabel, trendName } from "./labels";

it("writes topics, trends and statuses for people", () => {
  expect(topicLabel("SIX_SIGMA")).toBe("Six Sigma");
  expect(trendName("INDUSTRY_4_0")).toBe("Industry 4.0");
  expect(trendName("digital twin")).toBe("Digital twin");
  expect(articleStatusLabel("SEMANTIC_DUPLICATE")).toBe("Same news as another");
});

it("keeps names it doesn't know", () => {
  expect(topicLabel("Robotics")).toBe("Robotics");
  expect(articleStatusLabel("NEW_STATUS")).toBe("NEW_STATUS");
});
