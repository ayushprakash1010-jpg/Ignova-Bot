import { IgnovaTopicKey } from '@ignova/shared-types';

/**
 * Editorial brief for each IGNOVA content pillar: what the posts are about,
 * which angles work for plant and operations leaders, the vocabulary they use,
 * what to avoid, and the hashtags to pick from.
 */
export interface TopicBrief {
  focus: string;
  angles: string[];
  vocabulary: string[];
  avoid: string[];
  hashtags: string[];
}

export const TOPIC_BRIEFS: Record<IgnovaTopicKey, TopicBrief> = {
  MANUFACTURING_IN_INDIA: {
    focus:
      'Capacity and investment decisions in Indian manufacturing: new plants and expansions, PLI and state incentives, supplier localisation, export opportunities, and whether industrial clusters have the suppliers and skilled people to deliver.',
    angles: [
      'what the investment means for Tier-1/Tier-2 suppliers and MSMEs',
      'the execution risk between the announcement and start of production (ramp-up, hiring, supplier approval, utilities)',
      'localisation and import substitution in the value chain',
      'the capability gaps (quality systems, skills, supervisors) that decide whether capacity turns into output',
    ],
    vocabulary: [
      'capex',
      'greenfield / brownfield',
      'start of production (SOP)',
      'ramp-up',
      'PLI',
      'localisation',
      'Tier-1 / Tier-2 suppliers',
      'PPAP',
      'capacity utilisation',
      '₹ crore',
    ],
    avoid: [
      'GDP cheerleading and macro statistics not in the source',
      'political commentary',
      'repeating the press release without an operational angle',
    ],
    hashtags: [
      '#MakeInIndia',
      '#ManufacturingIndia',
      '#IndianManufacturing',
      '#PLI',
      '#SupplyChain',
      '#OperationalExcellence',
    ],
  },
  INDUSTRY_4_0: {
    focus:
      'How factories adopt digital and automation technology (MES, digital twins, robotics and cobots, machine vision, AI in quality and planning) and what it takes to get value from it at scale.',
    angles: [
      'the business case and payback, stated in operational terms',
      'getting the process stable and standardised before automating it',
      'moving from a successful pilot to every line and plant',
      'skills, change management and the role of supervisors in adoption',
      'integrating new systems with legacy machines, ERP and MES',
    ],
    vocabulary: [
      'MES',
      'digital twin',
      'cobot',
      'machine vision',
      'OEE',
      'use case',
      'scale-up',
      'brownfield integration',
      'OT/IT convergence',
    ],
    avoid: [
      'futurism and "AI will change everything" claims',
      'vendor marketing language',
      'lists of technologies without an operational outcome',
    ],
    hashtags: [
      '#Industry40',
      '#SmartManufacturing',
      '#DigitalTransformation',
      '#Automation',
      '#ManufacturingExcellence',
    ],
  },
  IOT_IMPLEMENTATION: {
    focus:
      'Practical Industrial IoT on the shop floor: sensors and retrofits on legacy machines, edge gateways, PLC/SCADA data, condition monitoring, predictive maintenance, energy monitoring and OEE tracking, and how to scale from one pilot line to the whole plant.',
    angles: [
      'choosing the first use case by the value of the loss it attacks',
      'data quality: downtime reason codes, timestamps and shift records',
      'connecting brownfield machines (retrofit sensors, OPC UA, MQTT, protocol gateways)',
      'deciding who acts on an alert, and how fast',
      'MTBF/MTTR and maintenance planning improvements',
      'basic OT cybersecurity when machines go online',
    ],
    vocabulary: [
      'retrofit',
      'edge gateway',
      'OPC UA',
      'MQTT',
      'PLC',
      'SCADA',
      'condition monitoring',
      'MTBF',
      'MTTR',
      'OEE',
      'downtime reason codes',
    ],
    avoid: [
      '"the IoT market will reach $X billion" style statistics',
      'consumer and smart-home IoT',
      'connectivity for its own sake, without a decision it improves',
    ],
    hashtags: [
      '#IIoT',
      '#IndustrialIoT',
      '#PredictiveMaintenance',
      '#SmartFactory',
      '#Industry40',
      '#OEE',
    ],
  },
  LEAN_MANUFACTURING: {
    focus:
      'Lean as a daily management system on the shop floor: value stream mapping, standard work, SMED, 5S, TPM, kanban and pull, kaizen, visual management and tiered daily meetings that remove waste and improve flow.',
    angles: [
      'why lean programmes stall (tools without daily management, 5S treated as housekeeping)',
      'leader standard work and Gemba walks that sustain the gains',
      'flow, WIP and inventory as the real signal of waste',
      'lean in Indian MSMEs with limited budgets',
      'the right order to apply the tools',
    ],
    vocabulary: [
      'value stream',
      'takt time',
      'cycle time',
      'WIP',
      'flow',
      'pull',
      'SMED',
      'TPM',
      '5S',
      'kaizen',
      'Gemba',
      'standard work',
      'poka-yoke',
    ],
    avoid: [
      'presenting lean as headcount reduction',
      'Japanese terms without a plain-English explanation',
      'training-course or certification promotion',
    ],
    hashtags: [
      '#LeanManufacturing',
      '#Kaizen',
      '#ContinuousImprovement',
      '#OperationalExcellence',
      '#Gemba',
    ],
  },
  SIX_SIGMA: {
    focus:
      'Data-driven quality and variation reduction: DMAIC projects, root cause analysis, process capability (Cp/Cpk), SPC, measurement system analysis, cost of poor quality, and defect and complaint reduction.',
    angles: [
      'choosing projects by cost of poor quality, not by belt targets',
      'checking the measurement system before trusting the data',
      'finding the root cause instead of treating symptoms',
      'control plans that keep the gains after the project closes',
      'making statistics usable for supervisors and operators',
      'combining Six Sigma with lean',
    ],
    vocabulary: [
      'DMAIC',
      'DPMO / PPM',
      'Cp / Cpk',
      'SPC',
      'control chart',
      'Gauge R&R',
      'root cause',
      '5 Why',
      'fishbone',
      'COPQ',
      'control plan',
    ],
    avoid: [
      'belt certification promotion',
      'statistics without a business result',
      'formulas and textbook definitions',
    ],
    hashtags: [
      '#SixSigma',
      '#QualityManagement',
      '#DMAIC',
      '#ContinuousImprovement',
      '#ZeroDefects',
    ],
  },
  BUILDING_LEADERS: {
    focus:
      'Developing manufacturing leaders at every level: first-line supervisors, shift and plant leaders, Gemba leadership, coaching, problem-solving culture, safety culture, change management and the path from the shop floor to the boardroom.',
    angles: [
      'the transition from best operator to first-time supervisor',
      'leader standard work and coaching questions',
      'building problem-solving capability instead of firefighting',
      'retaining and growing skilled technicians',
      'preparing the next plant head',
      'translating shop-floor reality into boardroom decisions',
    ],
    vocabulary: [
      'Gemba',
      'frontline supervisor',
      'shift leader',
      'coaching',
      'leader standard work',
      'problem solving',
      'engagement',
      'succession',
      'capability building',
    ],
    avoid: [
      'generic motivational quotes and leadership clichés',
      'corporate HR jargon',
      'stories that are not set in operations or manufacturing',
    ],
    hashtags: [
      '#Leadership',
      '#ManufacturingLeadership',
      '#BuildingLeaders',
      '#PeopleDevelopment',
      '#ShopFloor',
    ],
  },
};
