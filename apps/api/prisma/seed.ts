import { PrismaClient, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PLAYBOOK_CATALOG } from '../src/modules/content/domain/playbook-catalog';
import { syncSourceCatalog } from '../src/modules/sources/application/sync-source-catalog';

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
      key: 'config.playbooks_per_day',
      value: '2',
      description: 'Playbook drafts written each morning',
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
  // The list lives in src/modules/sources/domain/source-catalog.ts.
  const { changes: sources } = await syncSourceCatalog(prisma);
  console.log(
    `Sources: ${sources.added.length} added, ${sources.updated.length} updated, ${sources.paused.length} paused.`,
  );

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
          'Keep LinkedIn posts crisp and mobile-first: one or two short sentences per paragraph and a specific opening line.',
        ],
        isDefault: true,
      },
    });
    console.log('Default Ignova brand voice seeded.');
  }

  // 5. Evergreen playbook subtopics, 12 per IGNOVA pillar.
  // The list lives in src/modules/content/domain/playbook-catalog.ts.
  for (const entry of PLAYBOOK_CATALOG) {
    // Only the fields the table has: `search` is read from the catalogue itself.
    const { previousTitles = [], topic, title, angle, targetAudience } = entry;
    const subtopic = { topic, title, angle, targetAudience };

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
      update: { angle, targetAudience },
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
