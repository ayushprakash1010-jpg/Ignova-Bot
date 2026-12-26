import {
  ActivityPost,
  DailyActivity,
  IGNOVA_TOPICS,
  REJECT_REASONS,
} from '@ignova/shared-types';
import { formatIst } from '../../../common/utils/ist-time';

const MAX_QUEUED = 3;

export interface SummaryInput {
  activity: DailyActivity;
  /** What the background jobs could not do, as on the dashboard. */
  problems: string[];
  webUrl: string;
}

const postLine = ({ topic, title, at, isConfirmed }: ActivityPost) =>
  `- ${formatIst(new Date(at))}: ${title}${
    topic ? ` (${IGNOVA_TOPICS[topic].label})` : ''
  }${isConfirmed ? '' : '. Not confirmed yet, please check the LinkedIn page'}`;

/** One line that says whether anything needs doing. */
export function summarySubject({ activity, problems }: SummaryInput): string {
  const count = problems.length + (activity.failedPosts > 0 ? 1 : 0);
  if (count > 0) {
    return `Ignova Bot: ${count} ${count === 1 ? 'thing needs' : 'things need'} attention`;
  }
  return activity.queued.length === 0
    ? 'Ignova Bot: no post is queued'
    : 'Ignova Bot: all is well';
}

/** The summary as plain text, for an email or a chat message. */
export function summaryText({
  activity,
  problems,
  webUrl,
}: SummaryInput): string {
  const { published, queued, newDrafts } = activity;
  const written = newDrafts.reduce((sum, { count }) => sum + count, 0);
  const labels = (rows: DailyActivity['newDrafts']) =>
    rows.map(({ topic }) => IGNOVA_TOPICS[topic].label).join(', ');
  const withDrafts = newDrafts.filter(({ count }) => count > 0);
  const withoutDrafts = newDrafts.filter(({ count }) => count === 0);

  const attention = [
    ...(activity.failedPosts > 0
      ? [
          `${activity.failedPosts} ${
            activity.failedPosts === 1 ? 'post' : 'posts'
          } failed to publish. See ${webUrl}/dashboard/calendar`,
        ]
      : []),
    ...problems,
  ];

  const sections = [
    [
      'NEEDS ATTENTION',
      ...(attention.length > 0
        ? attention.map((line) => `- ${line}`)
        : ['Nothing. All background jobs ran.']),
    ],
    [
      'POSTS',
      ...(published.length > 0
        ? ['Published in the last 24 hours:', ...published.map(postLine)]
        : ['Nothing was published in the last 24 hours.']),
      ...(queued.length > 0
        ? [
            queued.length > MAX_QUEUED
              ? `Next in the queue (${MAX_QUEUED} of ${queued.length}):`
              : 'Next in the queue:',
            ...queued.slice(0, MAX_QUEUED).map(postLine),
          ]
        : [`No post is queued. Pick one: ${webUrl}/dashboard/today`]),
    ],
    [
      'DRAFTS',
      `${written} written in the last 24 hours, ${activity.waitingDrafts} waiting for review.`,
      ...(withDrafts.length > 0
        ? [
            withDrafts
              .map(
                ({ topic, count }) => `${IGNOVA_TOPICS[topic].label} ${count}`,
              )
              .join(', '),
          ]
        : []),
      ...(withDrafts.length > 0 && withoutDrafts.length > 0
        ? [`None for ${labels(withoutDrafts)}.`]
        : []),
    ],
  ];

  if (activity.topicsWithoutPost.length > 0) {
    sections.push([
      'TOPICS WITHOUT A POST LAST WEEK OR NEXT WEEK',
      activity.topicsWithoutPost
        .map((topic) => IGNOVA_TOPICS[topic].label)
        .join(', '),
    ]);
  }
  if (activity.rejectReasons.length > 0) {
    sections.push([
      'REJECTED IN THE LAST 7 DAYS',
      activity.rejectReasons
        .map(({ reason, count }) => `${REJECT_REASONS[reason]} ${count}`)
        .join(', '),
      ...(activity.weakSources.length > 0
        ? [
            `Off topic or old news came from: ${activity.weakSources
              .map(({ name, count }) => `${name} ${count}`)
              .join(', ')}`,
          ]
        : []),
    ]);
  }

  return sections.map((lines) => lines.join('\n')).join('\n\n');
}
