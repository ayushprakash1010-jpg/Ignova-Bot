export type IgnovaTopicKey =
  | "MANUFACTURING_IN_INDIA"
  | "INDUSTRY_4_0"
  | "BUILDING_LEADERS"
  | "LEAN_MANUFACTURING"
  | "SIX_SIGMA"
  | "IOT_IMPLEMENTATION";

export type IgnovaPillarType = "NEWS_CASE" | "PLAYBOOK";

export type IgnovaArchetype =
  "Executive Brief" | "Framework & Playbook" | "Shopfloor Contrarian";

export interface IgnovaTopicMeta {
  key: IgnovaTopicKey;
  label: string;
  shortLabel: string;
  pillarType: IgnovaPillarType;
  description: string;
  dailyQuota: number;
  analyticsTargetPct: number;
  accentHex: string;
  themeName: string;
}

export const IGNOVA_BRAND = {
  name: "IGNOVA CONSULTING",
  shortName: "ignova",
  displayName: "Ignova Consulting",
  tagline: "Enabling execution & impact.",
  subTagline: "Connecting Shop Floor to Boardroom",
  websiteUrl: "https://ignovaconsulting.com",
  domain: "ignovaconsulting.com",
  linkedinOrgId: "145446950",
  linkedinCompanyUrl: "https://www.linkedin.com/company/145446950/",
  adminEmail: "admin@ignovaconsulting.com",
  ctaLine:
    "Follow @IGNOVA CONSULTING for shop-floor-to-boardroom insights on Indian manufacturing, Industry 4.0, Lean, Six Sigma & leadership.",
  colors: {
    navyDeep: "#061124",
    navy: "#0c1b33",
    slate: "#1e293b",
    orange: "#ea580c",
    copper: "#c25e18",
    gold: "#f59e0b",
    cyan: "#38bdf8",
    white: "#ffffff",
  },
} as const;

export const IGNOVA_TOPICS: Record<IgnovaTopicKey, IgnovaTopicMeta> = {
  MANUFACTURING_IN_INDIA: {
    key: "MANUFACTURING_IN_INDIA",
    label: "Manufacturing in India",
    shortLabel: "Mfg in India",
    pillarType: "NEWS_CASE",
    description:
      "PLI schemes, factory capex, EV/electronics/auto plants, export corridors, and Make in India industrial policy.",
    dailyQuota: 3,
    analyticsTargetPct: 20,
    accentHex: "#ea580c",
    themeName: "make-in-india",
  },
  INDUSTRY_4_0: {
    key: "INDUSTRY_4_0",
    label: "Industry 4.0",
    shortLabel: "Industry 4.0",
    pillarType: "NEWS_CASE",
    description:
      "Smart factories, digital twins, robotics, predictive maintenance, WEF Lighthouse plants, and MES/ERP convergence.",
    dailyQuota: 3,
    analyticsTargetPct: 18,
    accentHex: "#38bdf8",
    themeName: "industry-4-0",
  },
  IOT_IMPLEMENTATION: {
    key: "IOT_IMPLEMENTATION",
    label: "IoT Implementation",
    shortLabel: "IoT Impl.",
    pillarType: "NEWS_CASE",
    description:
      "IIoT sensors, edge gateways, PLC/SCADA telemetry, OEE tracking, and pilot-to-plant scaling lessons.",
    dailyQuota: 2,
    analyticsTargetPct: 15,
    accentHex: "#06b6d4",
    themeName: "iot-edge",
  },
  LEAN_MANUFACTURING: {
    key: "LEAN_MANUFACTURING",
    label: "Lean Manufacturing",
    shortLabel: "Lean Mfg",
    pillarType: "PLAYBOOK",
    description:
      "Kaizen, Kanban, Value Stream Mapping, TPM, 5S, SMED, Poka-Yoke, and eliminating the 8 shop-floor wastes.",
    dailyQuota: 2,
    analyticsTargetPct: 16,
    accentHex: "#10b981",
    themeName: "lean-six-sigma",
  },
  SIX_SIGMA: {
    key: "SIX_SIGMA",
    label: "Six Sigma",
    shortLabel: "Six Sigma",
    pillarType: "PLAYBOOK",
    description:
      "DMAIC, DPMO, Cp/Cpk capability, root cause analysis, MSA, SPC control charts, and scrap/defect ROI.",
    dailyQuota: 2,
    analyticsTargetPct: 15,
    accentHex: "#8b5cf6",
    themeName: "lean-six-sigma",
  },
  BUILDING_LEADERS: {
    key: "BUILDING_LEADERS",
    label: "Building Leaders for Tomorrow",
    shortLabel: "Leadership",
    pillarType: "PLAYBOOK",
    description:
      "Gemba leadership, frontline supervisor coaching, plant-to-boardroom succession, change management, and safety culture.",
    dailyQuota: 2,
    analyticsTargetPct: 16,
    accentHex: "#f59e0b",
    themeName: "leadership",
  },
};

export const IGNOVA_TOPIC_KEYS: IgnovaTopicKey[] = [
  "MANUFACTURING_IN_INDIA",
  "INDUSTRY_4_0",
  "IOT_IMPLEMENTATION",
  "LEAN_MANUFACTURING",
  "SIX_SIGMA",
  "BUILDING_LEADERS",
];

export const IGNOVA_ARCHETYPES: readonly IgnovaArchetype[] = [
  "Executive Brief",
  "Framework & Playbook",
  "Shopfloor Contrarian",
] as const;
