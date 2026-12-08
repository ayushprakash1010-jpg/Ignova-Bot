import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PLAYBOOK_CATALOG } from '../src/modules/content/domain/playbook-catalog';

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
      key: 'feature.trend_auto_generation',
      value: 'false',
      description:
        'Enable/disable automatic draft generation from detected trends',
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
      value: '8.2',
      description: 'Min impactScore for standard feeds to trigger generation',
    },
    {
      key: 'config.hunter_threshold',
      value: '7.8',
      description:
        'Min impactScore for AI Hunter articles to trigger generation',
    },
    {
      key: 'config.max_daily_article_drafts',
      value: '8',
      description: 'Max active article drafts kept per IST day',
    },
    {
      key: 'config.max_daily_pillar_drafts',
      value: '3',
      description: 'Max active article drafts per pillar per IST day',
    },
    {
      key: 'config.max_daily_cluster_drafts',
      value: '2',
      description: 'Max cluster drafts generated per IST day',
    },
    {
      key: 'config.tier1_override_score',
      value: '9.0',
      description:
        'Score threshold allowed to bypass daily cap via Tier-1 overflow',
    },
    {
      key: 'config.cluster_similarity',
      value: '0.85',
      description: 'Cosine similarity threshold for clustering',
    },
    {
      key: 'config.min_cluster_articles',
      value: '3',
      description:
        'Minimum relevant articles required before finalizing a story cluster',
    },
    {
      key: 'config.cluster_window_hours',
      value: '24',
      description: 'Hours to wait before finalizing a story cluster',
    },
    {
      key: 'config.trend_score_threshold',
      value: '600',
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
      description: 'Days before repeating a playbook subtopic',
    },
    {
      key: 'config.min_source_chars',
      value: '600',
      description:
        'Minimum characters of article text needed to write a post from a single article',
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
      url: 'https://news.google.com/rss/search?q=site:business-standard.com+India+manufacturing+factory+PLI+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22Make+in+India%22+OR+%22PLI+scheme%22+OR+%22new+manufacturing+plant%22+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22Industry+4.0%22+OR+%22smart+factory%22+OR+%22digital+twin%22+manufacturing+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22Global+Lighthouse+Network%22+OR+%22smart+manufacturing%22+robotics+plant+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22Industrial+IoT%22+OR+%22IIoT%22+OR+%22predictive+maintenance%22+manufacturing+plant+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22OEE%22+OR+%22SCADA%22+OR+%22edge+computing%22+manufacturing+factory+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22lean+manufacturing%22+OR+%22kaizen%22+OR+%22value+stream+mapping%22+factory+productivity+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=%22Six+Sigma%22+OR+%22DMAIC%22+OR+%22zero+defect%22+manufacturing+quality+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=manufacturing+leadership+OR+%22shop+floor%22+supervisors+OR+industrial+upskilling+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
      url: 'https://news.google.com/rss/search?q=(McKinsey+OR+BCG+OR+Bain+OR+Deloitte)+manufacturing+operations+India+when:14d&hl=en-IN&gl=IN&ceid=IN:en',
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
    const existing = await prisma.source.findFirst({
      where: { OR: [{ url: src.url }, { name: src.name }] },
    });
    if (existing) {
      await prisma.source.update({
        where: { id: existing.id },
        data: { url: src.url, tags: src.tags },
      });
    } else {
      await prisma.source.create({ data: src as any });
    }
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

  // 5. Evergreen playbook subtopics, 12 per IGNOVA pillar.
  // The list lives in src/modules/content/domain/playbook-catalog.ts.
  for (const entry of PLAYBOOK_CATALOG) {
    const { previousTitles = [], ...subtopic } = entry;

    // A renamed subtopic keeps its row, and so its usage history.
    for (const previousTitle of previousTitles) {
      const [oldRow, currentRow] = await Promise.all([
        prisma.playbookSubtopic.findUnique({
          where: {
            topic_title: { topic: subtopic.topic, title: previousTitle },
          },
        }),
        prisma.playbookSubtopic.findUnique({
          where: {
            topic_title: { topic: subtopic.topic, title: subtopic.title },
          },
        }),
      ]);
      if (oldRow && !currentRow) {
        await prisma.playbookSubtopic.update({
          where: { id: oldRow.id },
          data: { title: subtopic.title },
        });
      } else if (oldRow && oldRow.isActive) {
        // Both titles exist: retire the old row so the subtopic is not used twice.
        await prisma.playbookSubtopic.update({
          where: { id: oldRow.id },
          data: { isActive: false },
        });
      }
    }

    await prisma.playbookSubtopic.upsert({
      where: {
        topic_title: { topic: subtopic.topic, title: subtopic.title },
      },
      update: {
        angle: subtopic.angle,
        targetAudience: subtopic.targetAudience,
      },
      create: subtopic,
    });
  }
  console.log(`Seeded ${PLAYBOOK_CATALOG.length} playbook subtopics.`);

  // Also keep ContentTopic synced for backward compatibility
  for (const sub of PLAYBOOK_CATALOG.slice(0, 12)) {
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
