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
import {
  renderTopicWriterPrompt,
  TopicWriterInput,
} from '../templates/writer/topic-writer.v1';
import { IgnovaTopicKey } from '@ignova/shared-types';

/** One writer prompt per IGNOVA pillar; every generator routes through this map. */
export const TOPIC_WRITER_PROMPT_KEYS: Record<IgnovaTopicKey, string> = {
  MANUFACTURING_IN_INDIA: 'writer-manufacturing-india',
  INDUSTRY_4_0: 'writer-industry-4-0',
  IOT_IMPLEMENTATION: 'writer-iot-implementation',
  LEAN_MANUFACTURING: 'writer-lean-manufacturing',
  SIX_SIGMA: 'writer-six-sigma',
  BUILDING_LEADERS: 'writer-building-leaders',
};

const topicWriter =
  (topicKey: IgnovaTopicKey) => (vars: Omit<TopicWriterInput, 'topicKey'>) =>
    renderTopicWriterPrompt({ ...vars, topicKey });

const topicWriterTemplate = (
  topicKey: IgnovaTopicKey,
  description: string,
): PromptTemplate => ({
  key: TOPIC_WRITER_PROMPT_KEYS[topicKey],
  description,
  versions: [{ version: 'v1', render: topicWriter(topicKey) }],
});

const LEGACY = '(Legacy, no longer used by the generators.)';

export const PROMPT_REGISTRY: Record<string, PromptTemplate> = {
  'article-analysis': {
    key: 'article-analysis',
    description:
      'Analyzes industrial/leadership articles, assigns Ignova pillar & extracts infographic data',
    versions: [{ version: 'v1', render: analysisV1 }],
  },
  'writer-manufacturing-india': topicWriterTemplate(
    'MANUFACTURING_IN_INDIA',
    'LinkedIn posts for Manufacturing in India: plant capex, PLI, localisation, supplier readiness',
  ),
  'writer-industry-4-0': topicWriterTemplate(
    'INDUSTRY_4_0',
    'LinkedIn posts for Industry 4.0: MES, digital twins, robotics, AI in operations, pilot-to-scale',
  ),
  'writer-iot-implementation': topicWriterTemplate(
    'IOT_IMPLEMENTATION',
    'LinkedIn posts for IoT Implementation: retrofits, edge, PLC/SCADA data, predictive maintenance, OEE',
  ),
  'writer-lean-manufacturing': topicWriterTemplate(
    'LEAN_MANUFACTURING',
    'LinkedIn posts for Lean Manufacturing: VSM, SMED, TPM, 5S, kaizen, daily management',
  ),
  'writer-six-sigma': topicWriterTemplate(
    'SIX_SIGMA',
    'LinkedIn posts for Six Sigma: DMAIC, Cp/Cpk, SPC, MSA, root cause, cost of poor quality',
  ),
  'writer-building-leaders': topicWriterTemplate(
    'BUILDING_LEADERS',
    'LinkedIn posts for Building Leaders for Tomorrow: supervisors, Gemba leadership, coaching, succession',
  ),
  'writer-industry-news': {
    key: 'writer-industry-news',
    description: `Writes 3 Ignova LinkedIn archetypes for Industry 4.0, IIoT & Manufacturing news ${LEGACY}`,
    versions: [{ version: 'v1', render: industryNewsV1 }],
  },
  'writer-expansion': {
    key: 'writer-expansion',
    description: `Writes 3 Ignova LinkedIn archetypes for Manufacturing in India plant capex & expansion ${LEGACY}`,
    versions: [{ version: 'v1', render: expansionV1 }],
  },
  'writer-hiring': {
    key: 'writer-hiring',
    description: `Writes 3 Ignova LinkedIn archetypes for Building Leaders for Tomorrow & skilling ${LEGACY}`,
    versions: [{ version: 'v1', render: hiringV1 }],
  },
  'writer-research': {
    key: 'writer-research',
    description: `Writes 3 Ignova LinkedIn archetypes for Lean, Six Sigma & operational excellence research ${LEGACY}`,
    versions: [{ version: 'v1', render: researchV1 }],
  },
  'writer-playbook': {
    key: 'writer-playbook',
    description: `Writes 3 Ignova LinkedIn archetypes for evergreen Lean, Six Sigma & Leadership playbooks ${LEGACY}`,
    versions: [{ version: 'v1', render: playbookV1 }],
  },
  'writer-thought-leadership': {
    key: 'writer-thought-leadership',
    description: `Writes shop-floor-to-boardroom thought leadership posts ${LEGACY}`,
    versions: [
      { version: 'v1', render: thoughtLeadershipV1 },
      { version: 'v2', render: thoughtLeadershipV2 },
    ],
  },
  'writer-story-cluster': {
    key: 'writer-story-cluster',
    description: `Synthesizes multiple related industrial articles into one clustered briefing ${LEGACY}`,
    versions: [{ version: 'v1', render: storyClusterV1 }],
  },
  'trend-report': {
    key: 'trend-report',
    description: 'Synthesizes macro industrial trends across multiple articles',
    versions: [{ version: 'v1', render: trendReportV1 }],
  },
};
