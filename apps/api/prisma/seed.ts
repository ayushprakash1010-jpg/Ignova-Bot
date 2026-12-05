import { ArticleTopic, PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Ignova Bot database...');

  // 1. Feature Flags & Config
  const settings = [
    {
      key: 'feature.story_clustering',
      value: 'true',
      description: 'Enable/disable story clustering',
    },
    {
      key: 'feature.trend_detection',
      value: 'true',
      description: 'Enable/disable trend detection',
    },
    {
      key: 'feature.feedback_learning',
      value: 'true',
      description: 'Enable/disable feedback learning',
    },
    {
      key: 'feature.semantic_dedup',
      value: 'true',
      description: 'Enable/disable Qdrant semantic deduplication',
    },
    {
      key: 'feature.auto_generation',
      value: 'true',
      description: 'Auto-generate posts for high-impact articles',
    },
    {
      key: 'feature.auto_schedule',
      value: 'false',
      description: 'Auto-assign calendar slots',
    },
    {
      key: 'feature.ai_observability',
      value: 'true',
      description: 'Log all LLM calls to agent_runs table',
    },
    {
      key: 'config.analysis_threshold',
      value: '7.5',
      description: 'Min impactScore for standard feeds to trigger generation',
    },
    {
      key: 'config.hunter_threshold',
      value: '6.8',
      description:
        'Min impactScore for AI Hunter articles to trigger generation',
    },
    {
      key: 'config.cluster_similarity',
      value: '0.80',
      description: 'Cosine similarity threshold for clustering',
    },
    {
      key: 'config.cluster_window_hours',
      value: '24',
      description: 'Hours to wait before finalizing a story cluster',
    },
    {
      key: 'config.trend_score_threshold',
      value: '15',
      description: 'Weighted score to classify a trend',
    },
    {
      key: 'config.max_article_tokens',
      value: '8000',
      description: 'Max tokens per article before truncation',
    },
    {
      key: 'config.dedup_ttl_days',
      value: '30',
      description: 'Redis dedup key TTL in days',
    },
    {
      key: 'config.playbook_cooldown_days',
      value: '30',
      description: 'Days before repeating a Lean/Six Sigma/Leadership subtopic',
    },
  ];

  for (const setting of settings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }
  console.log('System settings seeded.');

  // 2. Admin User
  const adminEmail = 'admin@ignovaconsulting.com';
  const existingAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!existingAdmin) {
    const randomPassword = crypto.randomBytes(8).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, 10);
    await prisma.user.create({
      data: {
        email: adminEmail,
        name: 'Ignova Admin',
        role: UserRole.ADMIN,
        passwordHash,
      },
    });
    console.log(
      `Admin user seeded (Email: ${adminEmail} / Password: ${randomPassword}). Save or change immediately.`,
    );
  } else {
    console.log('Admin user already exists.');
  }

  // 3. Curated Industrial, Industry 4.0, IIoT, Lean, Six Sigma & Leadership Sources
  const initialSources = [
    {
      name: 'Economic Times — Industry & Manufacturing',
      url: 'https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 9.2,
      authorityScore: 9.2,
      compositeScore: 9.2,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0'],
    },
    {
      name: 'Business Standard — Industry',
      url: 'https://news.google.com/rss/search?q=site:business-standard.com+India+manufacturing+factory+PLI&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 9.0,
      authorityScore: 9.0,
      compositeScore: 9.0,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA'],
    },
    {
      name: 'Mint (Livemint) — Industry',
      url: 'https://www.livemint.com/rss/industry',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 9.0,
      authorityScore: 9.0,
      compositeScore: 9.0,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0'],
    },
    {
      name: 'The Hindu BusinessLine — Companies',
      url: 'https://www.thehindubusinessline.com/companies/?service=rss',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.8,
      authorityScore: 8.8,
      compositeScore: 8.8,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA'],
    },
    {
      name: 'Make in India & PLI Manufacturing — GNews',
      url: 'https://news.google.com/rss/search?q=%22Make+in+India%22+OR+%22PLI+scheme%22+OR+%22new+manufacturing+plant%22+India&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.5,
      authorityScore: 8.5,
      compositeScore: 8.5,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA'],
    },
    {
      name: 'Industry 4.0 & Smart Factory India — GNews',
      url: 'https://news.google.com/rss/search?q=%22Industry+4.0%22+OR+%22smart+factory%22+OR+%22digital+twin%22+manufacturing+India&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.5,
      authorityScore: 8.5,
      compositeScore: 8.5,
      status: 'ACTIVE',
      tags: ['INDUSTRY_4_0'],
    },
    {
      name: 'WEF Lighthouse & Factory Automation — GNews',
      url: 'https://news.google.com/rss/search?q=%22Global+Lighthouse+Network%22+OR+%22smart+manufacturing%22+robotics+plant&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'RESEARCH',
      crawlFrequency: 'DAILY',
      trustScore: 9.0,
      authorityScore: 9.0,
      compositeScore: 9.0,
      status: 'ACTIVE',
      tags: ['INDUSTRY_4_0'],
    },
    {
      name: 'Industrial IoT & Predictive Maintenance — GNews',
      url: 'https://news.google.com/rss/search?q=%22Industrial+IoT%22+OR+%22IIoT%22+OR+%22predictive+maintenance%22+manufacturing+plant&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.5,
      authorityScore: 8.5,
      compositeScore: 8.5,
      status: 'ACTIVE',
      tags: ['IOT_IMPLEMENTATION'],
    },
    {
      name: 'Plant OEE, PLC & SCADA Telemetry — GNews',
      url: 'https://news.google.com/rss/search?q=%22OEE%22+OR+%22SCADA%22+OR+%22edge+computing%22+manufacturing+factory&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.2,
      authorityScore: 8.2,
      compositeScore: 8.2,
      status: 'ACTIVE',
      tags: ['IOT_IMPLEMENTATION'],
    },
    {
      name: 'Lean Enterprise Institute (LEI)',
      url: 'https://www.lean.org/feed/',
      type: 'RSS',
      category: 'RESEARCH',
      crawlFrequency: 'DAILY',
      trustScore: 9.2,
      authorityScore: 9.2,
      compositeScore: 9.2,
      status: 'ACTIVE',
      tags: ['LEAN_MANUFACTURING', 'BUILDING_LEADERS'],
    },
    {
      name: 'Lean Manufacturing & Kaizen — GNews',
      url: 'https://news.google.com/rss/search?q=%22lean+manufacturing%22+OR+%22kaizen%22+OR+%22value+stream+mapping%22+factory+productivity&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.0,
      authorityScore: 8.0,
      compositeScore: 8.0,
      status: 'ACTIVE',
      tags: ['LEAN_MANUFACTURING'],
    },
    {
      name: 'Six Sigma & Zero Defect Quality — GNews',
      url: 'https://news.google.com/rss/search?q=%22Six+Sigma%22+OR+%22DMAIC%22+OR+%22zero+defect%22+manufacturing+quality&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.0,
      authorityScore: 8.0,
      compositeScore: 8.0,
      status: 'ACTIVE',
      tags: ['SIX_SIGMA'],
    },
    {
      name: 'Industrial Leadership & Skilling India — GNews',
      url: 'https://news.google.com/rss/search?q=manufacturing+leadership+OR+%22shop+floor%22+supervisors+OR+industrial+upskilling+India&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'NEWS',
      crawlFrequency: 'DAILY',
      trustScore: 8.2,
      authorityScore: 8.2,
      compositeScore: 8.2,
      status: 'ACTIVE',
      tags: ['BUILDING_LEADERS'],
    },
    {
      name: 'Consulting Operations Insights — GNews',
      url: 'https://news.google.com/rss/search?q=(McKinsey+OR+BCG+OR+Bain+OR+Deloitte)+manufacturing+operations+India&hl=en-IN&gl=IN&ceid=IN:en',
      type: 'RSS',
      category: 'RESEARCH',
      crawlFrequency: 'DAILY',
      trustScore: 9.2,
      authorityScore: 9.2,
      compositeScore: 9.2,
      status: 'ACTIVE',
      tags: ['MANUFACTURING_IN_INDIA', 'INDUSTRY_4_0', 'BUILDING_LEADERS'],
    },
  ];

  for (const src of initialSources) {
    await prisma.source.upsert({
      where: { url: src.url },
      update: { tags: src.tags },
      create: src as any,
    });
  }
  console.log('Initial Ignova sources seeded.');

  // 4. Default Ignova Brand Voice
  const existingBrandVoice = await prisma.brandVoice.findFirst({
    where: { isDefault: true },
  });
  if (!existingBrandVoice) {
    await prisma.brandVoice.create({
      data: {
        name: 'Ignova Consulting Authority',
        description:
          'Connecting Shop Floor to Boardroom — Enabling execution & impact across Indian manufacturing, Industry 4.0, IIoT, Lean, Six Sigma, and leadership.',
        tone: 'Practical, shop-floor credible, boardroom-clear, metric-driven, and constructively contrarian.',
        guidelines: [
          'Connect machinery/technology choices directly to people capability, standard work, and P&L impact.',
          'Anchor insights in measurable operational metrics (OEE, scrap %, cycle time, MTBF, changeover time, DPMO, capex).',
          'Avoid consultant buzzwords and generic AI phrases; speak like a seasoned plant transformation advisor.',
          'Keep LinkedIn posts crisp and mobile-first: short 1-2 line paragraphs, sharp opening hook under 210 characters, and an actionable closing question.',
        ],
        isDefault: true,
      },
    });
    console.log('Default Ignova brand voice seeded.');
  }

  // 5. Evergreen Playbook Subtopics Matrix (36 structured topics across Lean, Six Sigma & Building Leaders)
  const playbookSubtopics: Array<{
    topic: ArticleTopic;
    title: string;
    angle: string;
    targetAudience: string;
  }> = [
    // LEAN MANUFACTURING (12)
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
      title: 'SMED Playbook: Cutting Die & Line Changeover Time by 50%+',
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
      title:
        'Kanban Pull vs Forecast Push in Tier-1 & Tier-2 Auto Supply Chains',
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
        'Cutting material travel distances by 60%+ by moving from process silos to product-family cells.',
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

    // SIX SIGMA (12)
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
        'Why 40% of quality disputes come from inconsistent inspection gauges and uncalibrated operator checks.',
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
        'Finding multi-variable interactions (temperature, pressure, dwell time) in 16 structured runs instead of 100 failed trials.',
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

    // BUILDING LEADERS FOR TOMORROW (12)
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
      title:
        'From Training Attendance to Measurable Plant Performance (The Ignova Triage Approach)',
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
      title:
        'Leading Digital & Lean Transformation Without Shop-Floor Pushback',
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
      title:
        'Safety Leadership as a Leading Indicator of Operational Discipline',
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
  ];

  for (const sub of playbookSubtopics) {
    await prisma.playbookSubtopic.upsert({
      where: {
        topic_title: {
          topic: sub.topic,
          title: sub.title,
        },
      },
      update: {
        angle: sub.angle,
        targetAudience: sub.targetAudience,
      },
      create: sub,
    });
  }
  console.log(`Seeded ${playbookSubtopics.length} playbook subtopics.`);

  // Also keep ContentTopic synced for backward compatibility
  for (const sub of playbookSubtopics.slice(0, 12)) {
    const existing = await prisma.contentTopic.findFirst({
      where: { name: sub.title },
    });
    if (!existing) {
      await prisma.contentTopic.create({ data: { name: sub.title } });
    }
  }

  console.log('Ignova Bot seeding complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
