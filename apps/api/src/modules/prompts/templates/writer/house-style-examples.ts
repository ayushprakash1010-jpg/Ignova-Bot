import { IgnovaTopicKey } from '@ignova/shared-types';

/**
 * Built-in style references for the writer prompt, used until the team has
 * published enough of its own edited posts. They show voice, rhythm and
 * formatting only. They deliberately contain no statistics, company names or
 * client claims, so the model has nothing factual to copy from them.
 */
export interface HouseStyleExample {
  topics: IgnovaTopicKey[];
  content: string;
}

export const HOUSE_STYLE_EXAMPLES: HouseStyleExample[] = [
  {
    topics: ['LEAN_MANUFACTURING'],
    content: `Most changeover time is lost before the machine even stops.

Walk through any press shop during a die change. The operator is hunting for clamps. The forklift isn't there yet. The first-off part is waiting for quality sign-off.

None of that needs capex. It needs a sequence.

1. Video one changeover end to end. Don't fix anything yet.
2. Split every step into internal (machine stopped) and external (machine running).
3. Move everything external out of the stop window: tools, dies, paperwork, first-off checks.
4. Standardise what remains with a one-page checklist the shift supervisor owns.
5. Only then look at quick-release clamps and other hardware.

The common mistake: starting at step 5.

What is the biggest hidden wait in your changeovers?

#LeanManufacturing #SMED #OperationalExcellence`,
  },
  {
    topics: ['BUILDING_LEADERS'],
    content: `Your best operator is not automatically your best supervisor.

We promote people for being excellent at the job. Then we hand them a different job: running a shift, solving problems through other people, and saying no to former teammates.

Most plants hand over the keys with no preparation. Within weeks the new supervisor is either doing the operator's work or firefighting all shift.

Three things make the transition work:

• A short daily Gemba walk with their manager in the first month, focused on the questions they ask, not the fixes they make.
• One problem-solving tool, such as 5 Why, practised on a real issue every week.
• Written clarity on what they can decide alone.

Supervisors are where strategy meets the shop floor. The first 90 days in the role shape every KPI the plant tracks.

How does your plant prepare operators for their first supervisor role?

#BuildingLeaders #ManufacturingLeadership #ShopFloor`,
  },
  {
    topics: ['IOT_IMPLEMENTATION', 'INDUSTRY_4_0'],
    content: `Adding sensors to an unstable process gives you a very accurate picture of the instability.

Plants announce IIoT and predictive maintenance pilots every month. Plenty of them never reach a second line.

The stalled ones tend to share a pattern:

→ The pilot measured a machine, not a decision. Nobody agreed who acts when the alert fires.
→ Downtime reasons were still written on paper, so the data never matched what maintenance saw.
→ The business case was "visibility", which is hard to defend at the next budget review.

Before the next pilot, pick one loss that costs real money, such as breakdowns on the bottleneck. Decide who responds to the alert and how fast. Then connect the machine.

Technology scales what the plant already does. Make sure that is worth scaling.

What decided whether your first IIoT pilot scaled or stalled?

#IIoT #PredictiveMaintenance #Industry40`,
  },
  {
    topics: ['SIX_SIGMA'],
    content: `Many "process problems" turn out to be measurement problems.

A quality team chases a rising defect rate for weeks. New fixtures, operator retraining, tighter settings. Nothing moves.

Then someone checks the gauge. Two inspectors measuring the same part get different answers, and some of the "defects" were never real.

Before any DMAIC project, ask three questions:

1. Can two people measure the same part and get the same result? Run a simple Gauge R&R.
2. Is the defect definition written down, with photos of good and bad parts?
3. Does the data come from the line in real time, or from a shift-end register?

If any answer is no, fix that first. It is the cheapest improvement the plant will make this year.

What is the first thing your team checks when a defect rate suddenly rises?

#SixSigma #QualityManagement #DMAIC`,
  },
  {
    topics: ['MANUFACTURING_IN_INDIA'],
    content: `A plant announcement is a promise. Start of production is where it gets tested.

Every new investment headline starts the same clock: land, building, equipment, people and suppliers, all converging on one start-of-production date.

The equipment is rarely what slips. Everything around it is:

• Local suppliers who have never cleared a global customer's PPAP.
• Operators hired in a few months for processes the plant has never run.
• Tooling, utilities and spares that nobody owned in the project plan.

The plants that ramp up smoothly treat supplier development and frontline training as part of the project from day one, not as tasks for after the ribbon is cut.

If your plant is preparing for a new line or a new customer, what is most likely to delay your SOP?

#MakeInIndia #ManufacturingIndia #SupplyChain`,
  },
];
