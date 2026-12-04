import { industryNewsV1 } from './industry-news.v1';

export const storyClusterV1 = (vars: any) => `
Synthesize multiple related industrial/manufacturing stories into a cohesive multi-signal LinkedIn briefing for Indian Plant Heads, COOs, and Industrial CXOs.
Highlight the cross-company pattern without ever using generic phrases like "broader trend" or "broader shift".
${industryNewsV1(vars)}
`;
