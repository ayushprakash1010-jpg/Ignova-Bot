"use client";

import Link from "next/link";
import {
  ActivityPost,
  DailyActivity,
  IGNOVA_TOPICS,
  REJECT_REASONS,
} from "@ignova/shared-types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError } from "@/components/load-error";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { formatWhen } from "@/lib/datetime";

const MAX_QUEUED = 3;

function PostList({ posts }: { posts: ActivityPost[] }) {
  return (
    <ul className="space-y-2">
      {posts.map((post) => (
        <li key={post.at + post.title}>
          <p className="font-medium leading-snug text-slate-900 dark:text-white">
            {post.title}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {formatWhen(post.at)}
            {post.topic && ` · ${IGNOVA_TOPICS[post.topic].label}`}
          </p>
          {!post.isConfirmed && (
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
              Not confirmed yet. Check the LinkedIn page.
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
      <h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>
      {children}
    </section>
  );
}

/** Label and number pairs, one per line. */
function Counts({ rows }: { rows: Array<[label: string, count: number]> }) {
  return (
    <dl className="space-y-1">
      {rows.map(([label, count]) => (
        <div key={label} className="flex justify-between gap-3">
          <dt className="min-w-0 break-words">{label}</dt>
          <dd className="font-medium tabular-nums text-slate-900 dark:text-white">
            {count}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The numbers of the daily summary, as of now. */
export function DailyActivityCard() {
  const { data, error, refetch } = useApiGet<DailyActivity>(
    "/analytics/daily-activity",
  );

  if (error && !data) {
    return (
      <LoadError
        message={getApiErrorMessage(error, "Couldn't load the daily summary.")}
        onRetry={refetch}
      />
    );
  }

  return (
    <Card className="bg-white border-slate-200 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:shadow-none">
      <CardHeader>
        <CardTitle>Daily summary</CardTitle>
        <CardDescription>
          The last 24 hours, and what goes out next
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!data ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-6">
              <Section title="Published">
                {data.published.length > 0 ? (
                  <PostList posts={data.published} />
                ) : (
                  <p>Nothing in the last 24 hours.</p>
                )}
              </Section>
              <Section title="Next in the queue">
                {data.queued.length > 0 ? (
                  <PostList posts={data.queued.slice(0, MAX_QUEUED)} />
                ) : (
                  <p>
                    No post is queued.{" "}
                    <Link
                      href="/dashboard/today"
                      className="font-medium text-orange-700 underline underline-offset-2 dark:text-orange-400"
                    >
                      Pick one
                    </Link>
                  </p>
                )}
                {data.queued.length > MAX_QUEUED && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    and {data.queued.length - MAX_QUEUED} more in the Calendar
                  </p>
                )}
              </Section>
            </div>
            <Section title="New drafts">
              <Counts
                rows={data.newDrafts.map(({ topic, count }) => [
                  IGNOVA_TOPICS[topic].label,
                  count,
                ])}
              />
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {data.waitingDrafts}{" "}
                {data.waitingDrafts === 1 ? "draft waits" : "drafts wait"} for
                review in total.
              </p>
            </Section>
            <Section title="Rejected in the last 7 days">
              {data.rejectReasons.length > 0 ? (
                <Counts
                  rows={data.rejectReasons.map(({ reason, count }) => [
                    REJECT_REASONS[reason],
                    count,
                  ])}
                />
              ) : (
                <p>No reasons were given.</p>
              )}
              {data.weakSources.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Off topic or old news came from{" "}
                  {data.weakSources
                    .map(({ name, count }) => `${name} (${count})`)
                    .join(", ")}
                  .
                </p>
              )}
            </Section>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
