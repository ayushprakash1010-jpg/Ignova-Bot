/**
 * LinkedIn post formats the writer produces. The name is shown to the model,
 * stored on each ContentVersion (generatedBy, max 50 chars) and shown in the
 * editor, so keep names short and stable.
 */
export type WriterSourceKind =
  'news' | 'cluster' | 'trend' | 'playbook' | 'custom';

export interface PostFormat {
  name: string;
  /** Source kinds the format works for. */
  suits: readonly WriterSourceKind[];
  /** Structure the model must follow. */
  instructions: string;
}

const ALL_SOURCES: readonly WriterSourceKind[] = [
  'news',
  'cluster',
  'trend',
  'playbook',
  'custom',
];

export const POST_FORMATS: Record<string, PostFormat> = {
  'Executive Brief': {
    name: 'Executive Brief',
    suits: ALL_SOURCES,
    instructions: `- Hook: the most important fact in plain words (for news: who, what, where, how big).
- Then exactly 3 bullets starting with "•" written as direct sentences (NEVER copy labels like "What happened or what is at stake:" into the output):
  • First bullet: what happened and why it matters, with the source's numbers.
  • Second bullet: what it takes on the shop floor to deliver it (processes, people, quality, systems).
  • Third bullet: what it means for Indian manufacturers, suppliers or plant leaders.
- Close with one short insight statement starting "Takeaway: " (must be a statement, not a question), followed on the next line by one specific question for plant and operations leaders.`,
  },
  'Framework & Playbook': {
    name: 'Framework & Playbook',
    suits: ALL_SOURCES,
    instructions: `- Hook: name the operational problem leaders face, so the post is worth saving.
- Then 4 or 5 numbered steps ("1.", "2." ...). Each step starts with a verb and is one concrete action a Plant Head or Operations Director can take.
- Then one line on the most common mistake ("The common mistake: ...").
- Close with one specific question about how readers handle this in their plant.`,
  },
  'Shopfloor Contrarian': {
    name: 'Shopfloor Contrarian',
    suits: ALL_SOURCES,
    instructions: `- Hook: a clear, defensible opinion that challenges a common assumption about the topic. Not clickbait.
- Then 2 or 3 short paragraphs that contrast the headline view with plant reality (stability, skills, shift discipline, legacy equipment, data quality, operator buy-in).
- Then what leaders should do instead, in one or two sentences.
- Close with a question that invites experienced readers to agree or disagree.`,
  },
  // A single news article rarely supports two or three honest myths.
  'Myth vs Reality': {
    name: 'Myth vs Reality',
    suits: ['cluster', 'trend', 'playbook', 'custom'],
    instructions: `- Hook: a belief many plant leaders hold about the topic, and a signal that the shop floor tells a different story.
- Then 2 or 3 pairs, each written as a line starting "Myth:" followed by a line starting "Reality:". Ground every reality in the source material or in plain operating practice, never in invented numbers.
- Then one line on what to do differently next week.
- Close with one specific question asking which myth readers still meet in their plants.`,
  },
  // Needs a real case from the source, so only for news and story clusters.
  'Mini Case Study': {
    name: 'Mini Case Study',
    suits: ['news', 'cluster'],
    instructions: `- Use only the company, plant, policy or initiative described in the source material, with its own facts. Do not add details the source does not give.
- Hook: the situation and what is at stake, in one or two lines.
- Then three short labelled parts, each starting on its own line: "The move:" (what was done), "Why it matters:" (the operating logic: capacity, quality, cost, skills or speed) and "The lesson:" (one point other plants can apply).
- Close with one specific question for plant and operations leaders.`,
  },
  'Self-Check Checklist': {
    name: 'Self-Check Checklist',
    suits: ALL_SOURCES,
    instructions: `- Hook: why this matters now, then an invitation to check your own plant.
- Then 4 or 5 yes/no checks, each on its own line starting with "☐". Each check must be concrete enough to verify on the shop floor within a day, for example a standard, a review habit or a measurement.
- Then one line on how to read the result: what a few "no" answers usually point to.
- Close with one question asking which check readers find hardest to pass.`,
  },
  'Leadership Reflection': {
    name: 'Leadership Reflection',
    suits: ALL_SOURCES,
    instructions: `- Hook: a tension plant leaders feel but rarely say out loud, tied to the topic (for example speed versus stability, or fixing problems versus developing people).
- Then 2 or 3 short paragraphs on what the source material shows about leadership on the shop floor: decisions, daily habits, and how supervisors and teams grow.
- Then one practical habit a leader can start this week, in one sentence.
- Close with one reflective question for leaders. Write it as an observation about leadership in Indian plants, not as a personal story or a claim about IGNOVA's clients.`,
  },
};

export const DEFAULT_POST_FORMATS = [
  'Executive Brief',
  'Framework & Playbook',
  'Shopfloor Contrarian',
] as const;
