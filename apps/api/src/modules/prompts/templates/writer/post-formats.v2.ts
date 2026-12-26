/**
 * v2 instructions for the formats in post-formats.ts. The names and the sources
 * they suit stay the same, because they are stored with every version.
 *
 * v1 closed every format on a question and gave several of them label lines
 * ("The move:", "Takeaway:"), so all posts ended up looking alike.
 */
export const FORMAT_INSTRUCTIONS_V2: Record<string, string> = {
  'Executive Brief': `- Open with the most important fact in plain words (for news: who, what, where, how big).
- Then exactly 3 bullets starting with "•", each a complete sentence or two:
  • what happened, with the source's numbers.
  • what it takes on the shop floor to deliver it: processes, people, quality, systems.
  • what it changes for Indian manufacturers, suppliers or plant leaders.
- End on the decision this puts in front of a plant or operations head.`,

  'Framework & Playbook': `- Open with the loss or failure the steps prevent, described the way it shows up on the floor.
- Then 4 or 5 numbered steps ("1.", "2." ...). Each starts with a verb and is one action a Plant Head or Operations Director can take. Order them: find the cause first, make the gain stick last.
- In one ordinary sentence, name the step people usually skip and what skipping it costs them.
- End with the step to take first, on the next shift or this week.`,

  'Shopfloor Contrarian': `- Open with a clear, defensible opinion that challenges a common assumption about the topic. Not clickbait.
- Then 2 or 3 short paragraphs that set the headline view against plant reality (stability, skills, shift discipline, legacy equipment, data quality, operator buy-in).
- Say what to do instead, in one or two sentences.
- End on the strongest line of the argument, or on a question that experienced readers would answer differently.`,

  'Myth vs Reality': `- Open with one belief about the topic, in the words someone in a plant would use.
- Then 2 or 3 pairs, each written as a line starting "Myth:" followed by a line starting "Reality:". Ground every reality in the source material or in plain operating practice, never in invented numbers.
- End with the one habit or check to change first.`,

  'Mini Case Study': `- Use only the company, plant, policy or initiative described in the source material, with its own facts. Do not add details the source does not give.
- Open with the situation and what is at stake, in one or two lines.
- Then three short paragraphs without labels: what was done; the operating logic behind it (capacity, quality, cost, skills or speed); and one point another plant can apply.
- End with the condition that has to hold for it to work elsewhere.`,

  'Self-Check Checklist': `- Open with what a plant that fails these checks looks like on an ordinary shift.
- Then 4 or 5 yes/no checks, each on its own line starting with "☐". Each check must be concrete enough to verify on the shop floor within a day, for example a standard, a review habit or a measurement.
- Then one line on what a few "no" answers usually point to.
- End with the check to run first.`,

  'Leadership Reflection': `- Open with a tension plant leaders feel but rarely say out loud, tied to the topic (for example speed versus stability, or fixing problems versus developing people).
- Then 2 or 3 short paragraphs on what the source material shows about leadership on the shop floor: decisions, daily habits, and how supervisors and teams grow.
- End on one practical habit a leader can start this week, or on one reflective question.
- Write it as an observation about leadership in plants, not as a personal story or a claim about IGNOVA's clients.`,
};
