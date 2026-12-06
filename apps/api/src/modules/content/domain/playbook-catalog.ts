import { ArticleTopic } from '@prisma/client';

/**
 * Evergreen playbook subtopics, 12 per IGNOVA pillar. prisma/seed.ts upserts
 * them, and OriginalContentCron adds a pillar's entries itself if the
 * database has none for it yet.
 *
 * The title and angle are given to the writer as source material, so they
 * must not contain statistics. The writer would repeat them as facts.
 *
 * (topic, title) is the database key. To rename a subtopic, change its title
 * and list the old one in previousTitles; the seed renames the existing row
 * so its usage history is kept.
 */
export interface PlaybookCatalogEntry {
  topic: ArticleTopic;
  title: string;
  angle: string;
  targetAudience: string;
  previousTitles?: string[];
}

export const PLAYBOOK_CATALOG: readonly PlaybookCatalogEntry[] = [
  // LEAN MANUFACTURING
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'OEE Loss Waterfall: Finding Hidden Capacity Without Buying New Machines',
    angle:
      'Break down Availability, Performance, and Quality losses in Indian discrete manufacturing plants before approving capex.',
    targetAudience: 'Plant Heads, Production Managers, COOs',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'SMED Playbook: Cutting Die & Line Changeover Time Without New Capex',
    previousTitles: [
      'SMED Playbook: Cutting Die & Line Changeover Time by 50%+',
    ],
    angle:
      'Separate internal vs external setup steps on press shops and packaging lines to unlock small-batch agility.',
    targetAudience: 'Plant Managers, Industrial Engineers',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Value Stream Mapping: Exposing Where Inventory Quietly Kills Cash Flow',
    angle:
      'Why optimizing single machines creates WIP mountains, and how end-to-end lead time mapping fixes throughput.',
    targetAudience: 'COOs, Supply Chain & Operations Heads',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Poka-Yoke: Engineering Zero-Defect Workstations Instead of Relying on Memory',
    angle:
      'Low-cost mechanical and sensor mistake-proofing examples that beat verbal warnings and end-of-line inspection.',
    targetAudience: 'Quality Heads, Line Supervisors',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Total Productive Maintenance (TPM): Shifting Operators from Run-to-Fail to Autonomous Care',
    angle:
      'How autonomous maintenance step 1-3 reduces unplanned downtime more sustainably than reactive maintenance firefighting.',
    targetAudience: 'Maintenance Heads, Plant Directors',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Why 5S Fails After Customer Audits (And How to Make It Operational Muscle)',
    angle:
      'Moving from Friday-afternoon cleaning theatre to visual abnormality detection in under 10 seconds.',
    targetAudience: 'Operations Leaders, Shift Supervisors',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title: 'Kanban Pull vs Forecast Push in Tier-1 & Tier-2 Auto Supply Chains',
    angle:
      'Replacing bloated safety stocks and expediting chaos with simple supermarket signals and leveled flow.',
    targetAudience: 'Materials & Supply Chain Directors',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'The 8th Waste (Unused Talent): What Shop-Floor Operators Know That Dashboards Miss',
    angle:
      'Capturing frontline improvement ideas through fast-feedback Kaizen loops instead of top-down consultants.',
    targetAudience: 'Plant Heads, HR & L&D Leaders',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title: 'Heijunka Level Scheduling: Smoothing Daily Production Spikes',
    angle:
      'Stopping end-of-month dispatch hockey sticks that destroy quality, overtime budgets, and supplier reliability.',
    targetAudience: 'PPC Heads, COOs',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Standard Work Is the Prerequisite for Automation (Not the Enemy of Flexibility)',
    angle:
      'Why automating an unstable manual process only creates faster defects and frustrated engineers.',
    targetAudience: 'Industry 4.0 & Plant Transformation Leads',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Cellular Flow vs Functional Batch Layouts on Growing Indian Shop Floors',
    angle:
      'Cutting material travel, handling and waiting time by moving from process silos to product-family cells.',
    targetAudience: 'Manufacturing Engineering Heads',
  },
  {
    topic: ArticleTopic.LEAN_MANUFACTURING,
    title:
      'Takt Time & Line Balancing: Matching Factory Rhythm to True Customer Demand',
    angle:
      'Balancing operator cycle times to eliminate hidden waiting bottlenecks across multi-shift assembly lines.',
    targetAudience: 'Production & IE Leads',
  },

  // SIX SIGMA
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'DMAIC Without Spreadsheet Theatre: Choosing Projects Tied Directly to P&L',
    angle:
      'Why 6-month academic Green Belt decks sit unread, while focused 8-week scrap-reduction sprints transform margins.',
    targetAudience: 'Operational Excellence Heads, CFOs, COOs',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'The Hidden Factory: Measuring Cost of Poor Quality (COPQ) Beyond Scrap Bins',
    angle:
      'Quantifying rework hours, sorting labor, warranty claims, expediting freight, and lost machine capacity.',
    targetAudience: 'CXOs, Quality Directors, Plant Controllers',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Measurement System Analysis (Gauge R&R): When Your Data Lies Before Analysis Begins',
    angle:
      'Why many quality disputes start with inconsistent inspection gauges and uncalibrated operator checks rather than with the process itself.',
    targetAudience: 'Quality Assurance & Lab Leads',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title: 'Cp vs Cpk: Why a Capable Machine Still Ships Off-Spec Parts',
    angle:
      'Understanding process centering vs spread so engineering specs survive real-world shift-to-shift drift.',
    targetAudience: 'Process Engineers, Quality Managers',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      '5 Whys vs Fishbone Rigor: Avoiding the "Operator Error" Trap in Root Cause Analysis',
    angle:
      'Why blaming "human negligence" guarantees repeat defects, and how process-focused RCAs fix systemic causes.',
    targetAudience: 'Plant Heads, Quality & Safety Leaders',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Statistical Process Control (SPC): Catching Drift Before Rejects Hit Packing',
    angle:
      'Turning control charts from static compliance binders into real-time intervention triggers on the line.',
    targetAudience: 'Production Supervisors, Quality Engineers',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Design of Experiments (DOE) vs One-Factor-at-a-Time Guesswork on Heat/Molding Lines',
    angle:
      'Finding multi-variable interactions (temperature, pressure, dwell time) in a small set of structured runs instead of months of trial and error.',
    targetAudience: 'R&D, Process Engineering, Tooling Heads',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title: 'PFMEA as a Living Shop-Floor Playbook, Not a PPAP Checkbox',
    angle:
      'Keeping failure mode priorities dynamically updated with field returns and line defect pareto data.',
    targetAudience: 'Automotive & Precision Mfg Quality Teams',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Reducing First-Pass Yield Losses in Indian Tier-1/Tier-2 Component Suppliers',
    angle:
      'Practical 4-step DMAIC stabilization sequence for high-mix, high-precision export suppliers.',
    targetAudience: 'MSME & Mid-Market Factory Owners, COOs',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'DPMO Reality Check: Translating Defect Metrics Into Customer Trust & Export Readiness',
    angle:
      'How global OEMs evaluate supplier sigma maturity beyond ISO certificates.',
    targetAudience: 'Export-Oriented Mfg Directors',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Why Six Sigma Improvements Decay After 90 Days (Fixing the Control Phase)',
    angle:
      'Embedding reaction plans, visual triggers, and shift-handover audits so gains stick after the Black Belt leaves.',
    targetAudience: 'CI / OpEx Leaders, Plant Heads',
  },
  {
    topic: ArticleTopic.SIX_SIGMA,
    title:
      'Pareto 80/20 on Customer Complaints: Solving the Vital Few Defects First',
    angle:
      'Stratifying defect modes by shift, machine, cavity, and raw material lot to unlock immediate quality wins.',
    targetAudience: 'Quality & Customer Engineering Leads',
  },

  // BUILDING LEADERS FOR TOMORROW
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Connecting Shop Floor to Boardroom: Bridging Strategy and Shift Reality',
    angle:
      'Why boardroom KPIs fail on the shop floor unless translated into clear visual daily triggers for team leads.',
    targetAudience: 'CXOs, COOs, Plant Heads',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'From Best Technician to Effective Supervisor: Fixing Industry’s Broken Promotion Step',
    angle:
      'Equipping newly promoted line supervisors with coaching, conflict resolution, and problem-solving habits.',
    targetAudience: 'HR/L&D Heads, Manufacturing Directors',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title: 'Running Gemba Walks That Build Ownership Instead of Fear',
    angle:
      'Replacing fault-finding plant inspections with 3 coaching questions that develop frontline problem solvers.',
    targetAudience: 'Plant Heads, VPs of Operations',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title: 'From Training Attendance to Measurable Plant Performance',
    previousTitles: [
      'From Training Attendance to Measurable Plant Performance (The Ignova Triage Approach)',
    ],
    angle:
      'Why classroom workshops fail without 30-60-90 day shop-floor application projects tied to productivity metrics.',
    targetAudience: 'CHROs, L&D Directors, Business Heads',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Psychological Safety on the Factory Floor: Why Operators Hide Near-Misses',
    angle:
      'Building a blame-free escalation rhythm where pulling the Andon cord is rewarded rather than punished.',
    targetAudience: 'EHS Leaders, Plant Directors',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Succession Planning for Plant Heads Before Multi-Site Expansion Stalls',
    angle:
      'Preparing high-potential unit heads for P&L, Capex, IR, and digital transformation mandates across new Indian plants.',
    targetAudience: 'MDs, Promoters, Chief People Officers',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title: 'Leading Digital & Lean Transformation Without Shop-Floor Pushback',
    angle:
      'Co-designing workflow changes with veteran operators so IoT and Lean tools feel like relief, not surveillance.',
    targetAudience: 'Transformation Directors, Plant Leaders',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Breaking the Sales vs Production Tug-of-War Through S&OP Leadership',
    angle:
      'Aligning commercial promises and plant constraints around shared margin and OTIF accountability.',
    targetAudience: 'CEOs, COOs, Commercial & Ops Heads',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Building Daily Kaizen Habits Across 3 Shifts Without Heroic Management',
    angle:
      'Creating 15-minute tiered shift huddles that resolve bottlenecks across Night, A, and B shifts consistently.',
    targetAudience: 'Shift Managers, Operations Excellence Leads',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Attracting & Retaining Gen-Z Engineers in Indian Manufacturing Plants',
    angle:
      'Blending modern digital tools, clear career pathways, and mentoring so young talent stays beyond 18 months.',
    targetAudience: 'Talent Acquisition & HR Leaders',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title: 'Safety Leadership as a Leading Indicator of Operational Discipline',
    angle:
      'How plants that take housekeeping, PPE, and lockout-tagout seriously consistently outperform on OEE and quality.',
    targetAudience: 'COOs, Plant Heads, EHS Directors',
  },
  {
    topic: ArticleTopic.BUILDING_LEADERS,
    title:
      'Scaling Capability Across Greenfield & Brownfield Plants Simultaneously',
    angle:
      'Standardizing onboarding playbooks and master-trainer cohorts when India capex doubles headcount.',
    targetAudience: 'VP HR, Operations Transformation Leaders',
  },

  // MANUFACTURING IN INDIA
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Supplier Readiness: The Hidden Critical Path in Every New Indian Plant',
    angle:
      'Why start of production slips on local supplier PPAP, tooling and capacity rather than on the main equipment, and how to run supplier development as part of the project plan.',
    targetAudience: 'Plant Heads, Project Directors, Supply Chain Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Localisation Beyond Assembly: Building Depth in the Indian Supplier Base',
    angle:
      'Moving from imported sub-assemblies to capable local tier-2 suppliers for castings, forgings, electronics and tooling, and which capability gaps to close first.',
    targetAudience: 'COOs, Sourcing & Supplier Quality Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'From PLI Approval to Stable Output: Running the Ramp-Up, Not Just the Capex',
    angle:
      'Incentive-linked capacity only pays when output and quality stabilise. How to plan ramp-up curves, operator readiness and quality gates for a new line.',
    targetAudience: 'MDs, Plant Heads, Finance Controllers',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Greenfield vs Brownfield Expansion: What Indian Manufacturers Underestimate',
    angle:
      'Comparing the hidden costs of land, utilities, approvals, workforce and supplier distance with debottlenecking an existing plant.',
    targetAudience: 'Promoters, CEOs, Strategy & Projects Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Exporting to Global OEMs: What Changes on the Shop Floor When the Customer Is Overseas',
    angle:
      'The traceability, PPAP discipline, audit readiness and delivery reliability that Indian suppliers must build before the first export order.',
    targetAudience: 'Export-Oriented Manufacturing Directors, Quality Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Hiring and Training a Frontline Workforce Before Start of Production',
    angle:
      'Sequencing hiring, ITI and diploma partnerships, buddy systems and skill matrices so operators are certified before the new line starts.',
    targetAudience: 'HR Heads, Plant Heads, Training Managers',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Working Capital on the Shop Floor: How Inventory Discipline Frees Cash for MSMEs',
    angle:
      'Practical inventory, scheduling and dispatch levers that small and mid-sized Indian manufacturers can use to connect daily operations to cash flow.',
    targetAudience: 'MSME Owners, CFOs, Operations Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title: 'China Plus One Is an Operations Test, Not a Sales Pitch',
    angle:
      'What global buyers check when they move sourcing to India: cost, consistent quality, lead time, ability to scale up and responsiveness.',
    targetAudience: 'CEOs, Business Development & Operations Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title: 'Quality Systems That Scale From One Plant to Many',
    angle:
      'Standardising control plans, inspection methods, document control and escalation across multi-site Indian manufacturers without slowing local teams.',
    targetAudience: 'Group Quality Heads, COOs',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title: 'Energy and Utilities as an Operations Metric in Indian Plants',
    angle:
      'Treating power, compressed air, water and fuel as measurable shop-floor losses, and how plant teams find and fix the biggest leaks.',
    targetAudience: 'Plant Heads, Maintenance & Utilities Heads',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      "Contract Manufacturing in India: Protecting Quality When You Don't Own the Plant",
    angle:
      'How brand owners and manufacturing partners set up quality agreements, process audits, first-article checks and joint problem solving.',
    targetAudience: 'Sourcing Heads, Quality Directors, Brand Owners',
  },
  {
    topic: ArticleTopic.MANUFACTURING_IN_INDIA,
    title:
      'Industrial Clusters and Corridors: Choosing Where to Build the Next Plant',
    angle:
      'Weighing supplier ecosystems, talent pools, logistics, utilities and state support when selecting a manufacturing location in India.',
    targetAudience: 'Promoters, Strategy Heads, Project Directors',
  },

  // INDUSTRY 4.0
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'Pilot Purgatory: Why Industry 4.0 Projects Stall After the First Line',
    angle:
      'The organisational reasons pilots never scale: nobody owns the decision the data supports, standard work is missing, and the business case rests on "visibility".',
    targetAudience: 'CXOs, Digital Transformation Heads, Plant Heads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'MES Before AI: Getting Shop-Floor Data Right Before Buying Analytics',
    angle:
      'Why production, downtime and quality data must be captured consistently at the source before advanced analytics or AI can help.',
    targetAudience: 'CIOs, Plant IT/OT Heads, Operations Heads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      "Digital Twins in Brownfield Plants: Where They Pay Back and Where They Don't",
    angle:
      'Separating useful line simulation and layout planning from expensive 3D showpieces in older Indian plants.',
    targetAudience: 'Manufacturing Engineering Heads, Digital Leads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'Collaborative Robots on Indian Assembly Lines: Choosing the First Task',
    angle:
      'Selecting ergonomic, repetitive or quality-critical tasks for cobots, and planning operator roles, safety and changeovers around them.',
    targetAudience: 'Plant Heads, Automation & IE Leads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title: 'Machine Vision for Quality Inspection: From Demo to Dependable',
    angle:
      'What it takes to move vision inspection from a vendor demo to a stable line: lighting, part presentation, defect libraries and escalation rules.',
    targetAudience: 'Quality Heads, Automation Engineers',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title: "IT–OT Convergence: Who Owns the Plant's Data?",
    angle:
      'Clarifying ownership between IT, OT, maintenance and production so data projects do not stall in handoffs and security disputes.',
    targetAudience: 'CIOs, Plant Heads, OT Security Leads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title: 'Building the Industry 4.0 Business Case Around One Measurable Loss',
    angle:
      'Anchoring digital investment to one specific loss such as downtime, scrap or changeover time, with a baseline and an owner, instead of broad transformation goals.',
    targetAudience: 'CFOs, COOs, Digital Transformation Heads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title: 'Upskilling Maintenance Teams for Connected Machines',
    angle:
      'Moving technicians from breakdown repair to data-informed maintenance with practical training on sensors, PLC data and basic analysis.',
    targetAudience: 'Maintenance Heads, L&D Leaders',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'Cybersecurity on the Shop Floor: Basic Hygiene for Connected Plants',
    angle:
      'Practical steps for network segmentation, remote access control, patching and USB discipline when legacy machines go online.',
    targetAudience: 'Plant IT/OT Heads, CISOs, Plant Heads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title: 'AI on the Shop Floor: Start With the Decision, Not the Algorithm',
    angle:
      'Choosing AI use cases by the operational decision they improve, such as scheduling, quality release or maintenance planning, while keeping people accountable.',
    targetAudience: 'COOs, Digital Leads, Operations Excellence Heads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'The Paperless Shop Floor: Digital Work Instructions Operators Actually Use',
    angle:
      'Designing digital SOPs, checklists and shift logs together with operators so adoption sticks and data quality improves.',
    targetAudience: 'Production Managers, Quality & IE Leads',
  },
  {
    topic: ArticleTopic.INDUSTRY_4_0,
    title:
      'Lean First, Then Digital: Sequencing Industry 4.0 in Mid-Sized Plants',
    angle:
      'Why stabilising flow, standard work and 5S before digitising saves money and makes digital tools useful from day one.',
    targetAudience: 'MSME Owners, Plant Heads, Transformation Leads',
  },

  // IOT IMPLEMENTATION
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Retrofitting Legacy Machines With IoT Sensors: Where to Start',
    angle:
      'Connecting older CNCs, presses and injection moulding machines with add-on sensors and gateways, without replacing their controllers.',
    targetAudience: 'Maintenance Heads, Plant Engineers',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Predictive Maintenance: Choosing the First Assets to Monitor',
    angle:
      'Using criticality, failure history and spares lead time to pick the assets where vibration, temperature or current monitoring pays back first.',
    targetAudience: 'Maintenance & Reliability Heads, Plant Heads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Automating OEE Data Capture Without Losing the Downtime Reasons',
    angle:
      'Combining machine signals with simple operator inputs so OEE dashboards show why a machine stopped, not just that it stopped.',
    targetAudience: 'Production Managers, OpEx Leads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Edge or Cloud for Factory IoT: Where Should the Data Be Processed?',
    angle:
      'Trade-offs in latency, connectivity, cost and security for Indian plants with patchy networks and small IT teams.',
    targetAudience: 'Plant IT/OT Heads, CIOs',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Alarm Fatigue: Designing IoT Alerts That People Act On',
    angle:
      'Setting thresholds, escalation paths and response ownership so alerts lead to action instead of being muted.',
    targetAudience: 'Maintenance Heads, Shift Supervisors',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: "Energy Monitoring With IoT: Finding a Plant's Biggest Hidden Costs",
    angle:
      'Using sub-metering on compressors, furnaces, chillers and idling machines to expose energy waste and give each loss an owner.',
    targetAudience: 'Plant Heads, Utilities & Sustainability Leads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title:
      'Condition Monitoring for Rotating Equipment: Vibration Basics for Plant Leaders',
    angle:
      'What vibration and temperature trends can and cannot tell you about motors, pumps, fans and gearboxes, and how to act on them.',
    targetAudience: 'Maintenance Heads, Reliability Engineers',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title:
      'IoT for Quality: Monitoring the Process Parameters That Drive Defects',
    angle:
      'Linking temperature, pressure, torque and cycle time data to defect patterns so problems are caught at the process, not at final inspection.',
    targetAudience: 'Quality Heads, Process Engineers',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'From Pilot Sensor to Plant-Wide Rollout: Scaling IoT Across Lines',
    angle:
      'Standardising hardware, naming conventions, data models and support processes so the second and third lines go faster than the first.',
    targetAudience: 'Digital Leads, Plant Engineering Heads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Choosing an Industrial IoT Platform Without Getting Locked In',
    angle:
      'Questions to ask vendors about data ownership, open protocols such as OPC UA and MQTT, integration effort and total cost.',
    targetAudience: 'CIOs, Procurement Heads, Digital Leads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Connected Workers: Mobile and Wearable Tools on the Shop Floor',
    angle:
      'Practical uses of tablets, scanners and wearables for work instructions, inspections and safety, and the adoption pitfalls to avoid.',
    targetAudience: 'Production Managers, EHS Leads, HR Heads',
  },
  {
    topic: ArticleTopic.IOT_IMPLEMENTATION,
    title: 'Measuring IoT ROI: Connecting Sensor Data to the Plant P&L',
    angle:
      'Defining baselines and tracking benefits for downtime, energy, scrap and labour so IoT projects survive the next budget review.',
    targetAudience: 'CFOs, Plant Heads, Digital Transformation Heads',
  },
];
