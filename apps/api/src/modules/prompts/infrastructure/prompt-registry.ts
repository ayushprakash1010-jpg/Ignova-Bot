import { PromptTemplate } from './prompt.types';
import { analysisV1 } from '../templates/analyzer/analysis.v1';
import { industryNewsV1 } from '../templates/writer/industry-news.v1';
import { expansionV1 } from '../templates/writer/expansion.v1';
import { hiringV1 } from '../templates/writer/hiring.v1';
import { thoughtLeadershipV1 } from '../templates/writer/thought-leadership.v1';
import { thoughtLeadershipV2 } from '../templates/writer/thought-leadership.v2';
import { researchV1 } from '../templates/writer/research.v1';
import { storyClusterV1 } from '../templates/writer/story-cluster.v1';
import { playbookV1 } from '../templates/writer/playbook.v1';
import { trendReportV1 } from '../templates/trend-detection/trend-report.v1';

export const PROMPT_REGISTRY: Record<string, PromptTemplate> = {
  'article-analysis': {
    key: 'article-analysis',
    description:
      'Analyzes industrial/leadership articles, assigns Ignova pillar & extracts infographic data',
    versions: [{ version: 'v1', render: analysisV1 }],
  },
  'writer-industry-news': {
    key: 'writer-industry-news',
    description:
      'Writes 3 Ignova LinkedIn archetypes for Industry 4.0, IIoT & Manufacturing news',
    versions: [{ version: 'v1', render: industryNewsV1 }],
  },
  'writer-expansion': {
    key: 'writer-expansion',
    description:
      'Writes 3 Ignova LinkedIn archetypes for Manufacturing in India plant capex & expansion',
    versions: [{ version: 'v1', render: expansionV1 }],
  },
  'writer-hiring': {
    key: 'writer-hiring',
    description:
      'Writes 3 Ignova LinkedIn archetypes for Building Leaders for Tomorrow & skilling',
    versions: [{ version: 'v1', render: hiringV1 }],
  },
  'writer-research': {
    key: 'writer-research',
    description:
      'Writes 3 Ignova LinkedIn archetypes for Lean, Six Sigma & operational excellence research',
    versions: [{ version: 'v1', render: researchV1 }],
  },
  'writer-playbook': {
    key: 'writer-playbook',
    description:
      'Writes 3 Ignova LinkedIn archetypes for evergreen Lean, Six Sigma & Leadership playbooks',
    versions: [{ version: 'v1', render: playbookV1 }],
  },
  'writer-thought-leadership': {
    key: 'writer-thought-leadership',
    description: 'Writes shop-floor-to-boardroom thought leadership posts',
    versions: [
      { version: 'v1', render: thoughtLeadershipV1 },
      { version: 'v2', render: thoughtLeadershipV2 },
    ],
  },
  'writer-story-cluster': {
    key: 'writer-story-cluster',
    description:
      'Synthesizes multiple related industrial articles into one clustered briefing',
    versions: [{ version: 'v1', render: storyClusterV1 }],
  },
  'trend-report': {
    key: 'trend-report',
    description: 'Synthesizes macro industrial trends across multiple articles',
    versions: [{ version: 'v1', render: trendReportV1 }],
  },
};
