import { industryNewsV1 } from './industry-news.v1';

export const playbookV1 = (vars: {
  topic: string;
  subtopicTitle: string;
  angle: string;
  targetAudience?: string;
  groundedResearch?: string;
  brandVoiceConfig?: string;
  feedbackContext?: string;
}) => `
You are creating an authoritative, high-save LinkedIn thought-leadership & operational playbook series for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom").

PILLAR: ${vars.topic}
PLAYBOOK SUBJECT: ${vars.subtopicTitle}
OPERATIONAL ANGLE: ${vars.angle}
TARGET AUDIENCE: ${vars.targetAudience || 'Plant Heads, COOs, Operational Excellence & HR/L&D Leaders'}

GROUNDED REAL-WORLD BENCHMARKS & PLANT CONTEXT (Use concrete details from here where relevant; never fabricate fake percentages):
${vars.groundedResearch || 'Draw on realistic Indian manufacturing plant dynamics (automotive, electronics, precision engineering, FMCG, and pharma plants).'}

${vars.brandVoiceConfig || ''}
${vars.feedbackContext || ''}

Notice there is NO external news link — so do NOT include a "Source:" line unless citing a real verified report or company benchmark from the grounded context above.
Generate all 3 Ignova archetypes ("Executive Brief", "Framework & Playbook", "Shopfloor Contrarian") tailored specifically to this playbook subject:
${industryNewsV1({
  topic: vars.topic,
  title: vars.subtopicTitle,
  angle: vars.angle,
})}
`;
