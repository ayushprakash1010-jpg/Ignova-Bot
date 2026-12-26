"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Pencil,
  SkipForward,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  IGNOVA_TOPICS,
  IgnovaTopicKey,
  readPostQuality,
  TodayAnswer,
  TodayDraft,
  TodayTopic,
} from "@ignova/shared-types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApproveDialog, DraftToApprove } from "@/components/approve-dialog";
import { LoadError } from "@/components/load-error";
import { PostQualityPanel } from "@/components/post-quality-panel";
import { RejectDialog } from "@/components/reject-dialog";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { formatWhen } from "@/lib/datetime";
import { lastPostLabel } from "@/lib/labels";
import { ReviewAction, reviewActionFor } from "@/lib/review-shortcuts";

/** Kept while the tab is open, so a visit to the studio doesn't bring them back. */
const skippedBefore = new Set<string>();

function KeyHint({ children }: { children: string }) {
  return (
    <kbd className="ml-1 hidden rounded border border-current/40 px-1 font-sans text-[10px] leading-4 lg:inline">
      {children}
    </kbd>
  );
}

function TopicButton({
  topic,
  state,
  isCurrent,
  onClick,
}: {
  topic: TodayTopic;
  state: "done" | "waiting" | "empty";
  isCurrent: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state !== "waiting"}
      aria-current={isCurrent || undefined}
      className={`h-full w-full rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
        isCurrent
          ? "border-orange-600 bg-orange-50 dark:border-orange-500 dark:bg-orange-500/10"
          : state === "waiting"
            ? "border-slate-200 bg-white hover:border-slate-400 dark:border-slate-800 dark:bg-[#0c1b33] dark:hover:border-slate-600"
            : "border-dashed border-slate-300 dark:border-slate-700"
      }`}
    >
      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
        {state === "done" && (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
        )}
        {IGNOVA_TOPICS[topic.topic].shortLabel}
      </span>
      <span className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-400">
        {state === "done"
          ? "Done for today"
          : state === "empty"
            ? "No draft left"
            : topic.nextQueuedAt
              ? "Has a post in the queue"
              : lastPostLabel(topic.daysSincePublished)}
      </span>
    </button>
  );
}

function SourceLine({ draft }: { draft: TodayDraft }) {
  if (draft.sources.length === 0) {
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {draft.sourceType === "PLAYBOOK" ? "IGNOVA playbook" : "Custom post"}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
      {draft.sources.map((source) => (
        <a
          key={source.url}
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-orange-700 hover:underline dark:text-orange-400"
        >
          {source.name} <ExternalLink className="h-3 w-3" />
        </a>
      ))}
      {draft.newsDate && (
        <span>News from {new Date(draft.newsDate).toLocaleDateString()}</span>
      )}
    </p>
  );
}

export default function TodayPage() {
  const router = useRouter();
  const { data, isLoading, isFetchedAfterMount, error, refetch } =
    useApiGet<TodayAnswer>("/content/today");
  const [skipped, setSkipped] = useState(() => new Set(skippedBefore));
  const [rejected, setRejected] = useState(new Set<string>());
  // Topics with an approved post. Their other drafts are left for another day.
  const [doneTopics, setDoneTopics] = useState(new Set<IgnovaTopicKey>());
  // Picked with a topic button. Without one, the first open draft shows.
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [approving, setApproving] = useState<DraftToApprove | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastShownId = useRef<string | undefined>(undefined);

  const open = (data?.drafts ?? []).filter(
    ({ id, topic }) =>
      !skipped.has(id) && !rejected.has(id) && !doneTopics.has(topic),
  );
  const current = open.find(({ id }) => id === pickedId) ?? open[0];
  const quality = current ? readPostQuality(current.scoreBreakdown) : null;

  const act = (action: ReviewAction) => {
    if (!current) return;
    if (action === "approve") {
      setApproving({
        id: current.id,
        isApproved: false,
        fixes: (quality?.issues ?? [])
          .filter((issue) => issue.level === "fix")
          .map((issue) => issue.message),
        hasCarousel: current.hasCarousel,
      });
    } else if (action === "reject") {
      setRejectingId(current.id);
    } else if (action === "skip") {
      skippedBefore.add(current.id);
      setSkipped(new Set(skippedBefore));
    } else {
      router.push(`/dashboard/content/${current.id}?from=today`);
    }
  };

  // Set again after every render, so it always acts on the draft on screen.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = reviewActionFor(event, document);
      if (!action) return;
      event.preventDefault();
      act(action);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // The next draft starts at its top, also for screen readers.
  useEffect(() => {
    if (lastShownId.current && lastShownId.current !== current?.id) {
      headingRef.current?.focus();
    }
    lastShownId.current = current?.id;
  }, [current?.id]);

  const handleApproved = (id: string, scheduledFor: Date | null) => {
    const topic = data?.drafts.find((draft) => draft.id === id)?.topic;
    setApproving(null);
    if (topic) setDoneTopics((topics) => new Set(topics).add(topic));
    toast.success(
      scheduledFor
        ? `Scheduled for ${formatWhen(scheduledFor)}.`
        : "Approved. Schedule it later under Content Review.",
    );
  };

  const handleRejected = (id: string) => {
    setRejectingId(null);
    setRejected((ids) => new Set(ids).add(id));
    toast.success("Draft rejected.");
  };

  const showSkipped = () => {
    skippedBefore.clear();
    setSkipped(new Set());
  };
  const skippedCount = (data?.drafts ?? []).filter(
    ({ id, topic }) =>
      skipped.has(id) && !rejected.has(id) && !doneTopics.has(topic),
  ).length;

  // A list from an earlier visit may hold drafts that are decided by now.
  const isReady = data && isFetchedAfterMount;

  return (
    <div className="flex min-h-full flex-col">
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 pt-6 md:p-8 md:pt-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Today</h1>
          <p className="mt-1 text-slate-600 dark:text-slate-400">
            The best waiting draft of each topic. Topics that have gone longest
            without a post come first.
          </p>
        </div>

        {isLoading || (!isReady && !error) ? (
          <div className="space-y-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        ) : !isReady ? (
          <LoadError
            message={getApiErrorMessage(error, "Couldn't load today's drafts.")}
            onRetry={refetch}
          />
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {data.topics.map((topic) => {
                const next = open.find((draft) => draft.topic === topic.topic);
                return (
                  <li key={topic.topic}>
                    <TopicButton
                      topic={topic}
                      state={
                        doneTopics.has(topic.topic)
                          ? "done"
                          : next
                            ? "waiting"
                            : "empty"
                      }
                      isCurrent={current?.topic === topic.topic}
                      onClick={() => next && setPickedId(next.id)}
                    />
                  </li>
                );
              })}
            </ul>

            {current ? (
              <article className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-400">
                      {IGNOVA_TOPICS[current.topic].label}
                    </p>
                    <h2
                      ref={headingRef}
                      tabIndex={-1}
                      className="scroll-mt-6 text-xl font-semibold leading-snug outline-none"
                    >
                      {current.title}
                    </h2>
                    <SourceLine draft={current} />
                  </div>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0c1b33]">
                    <p className="whitespace-pre-wrap break-words p-4 text-[15px] leading-relaxed md:p-6">
                      {current.text}
                    </p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      key={current.imageUrl}
                      src={current.imageUrl}
                      alt="The image that is posted"
                      className="aspect-[1200/627] w-full border-t border-slate-200 bg-slate-100 object-contain dark:border-slate-800 dark:bg-[#061124]"
                    />
                  </div>
                </div>
                <PostQualityPanel quality={quality} />
              </article>
            ) : (
              <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-slate-300 px-4 py-16 text-center dark:border-slate-700">
                {data.drafts.length === 0 ? (
                  <FileText className="h-10 w-10 text-slate-400" />
                ) : (
                  <CheckCircle2 className="h-10 w-10 text-emerald-700 dark:text-emerald-400" />
                )}
                <p className="text-lg font-medium">
                  {data.drafts.length === 0
                    ? "No drafts are waiting"
                    : "You have been through today's drafts"}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {data.drafts.length === 0
                    ? "New ones are written every morning."
                    : `${doneTopics.size} approved, ${rejected.size} rejected, ${skippedCount} skipped.`}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {skippedCount > 0 && (
                    <Button onClick={showSkipped}>Show the skipped ones</Button>
                  )}
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={<Link href="/dashboard/calendar" />}
                  >
                    Calendar
                  </Button>
                  <Button
                    variant="outline"
                    nativeButton={false}
                    render={<Link href="/dashboard/content" />}
                  >
                    All drafts <ArrowRight />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {isReady && current && (
        <div className="sticky bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#061124]/95">
          <div className="mx-auto grid max-w-6xl grid-cols-4 gap-2 px-4 py-3 max-sm:[&_svg]:hidden md:flex md:items-center md:px-8">
            <Button
              onClick={() => act("approve")}
              aria-keyshortcuts="a"
              className="h-11 bg-emerald-700 px-2 text-white hover:bg-emerald-800 md:h-10 md:px-5"
            >
              <Check /> Approve <KeyHint>A</KeyHint>
            </Button>
            <Button
              variant="outline"
              onClick={() => act("reject")}
              aria-keyshortcuts="r"
              className="h-11 border-rose-300 px-2 text-rose-700 hover:bg-rose-50 hover:text-rose-800 md:h-10 md:px-5 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/10 dark:hover:text-rose-200"
            >
              <X /> Reject <KeyHint>R</KeyHint>
            </Button>
            <Button
              variant="outline"
              onClick={() => act("skip")}
              aria-keyshortcuts="s"
              className="h-11 px-2 md:h-10 md:px-5"
            >
              <SkipForward /> Skip <KeyHint>S</KeyHint>
            </Button>
            <Button
              variant="outline"
              onClick={() => act("edit")}
              aria-keyshortcuts="e"
              className="h-11 px-2 md:h-10 md:px-5"
            >
              <Pencil /> Edit <KeyHint>E</KeyHint>
            </Button>
            <p className="ml-auto hidden text-xs text-slate-600 lg:block dark:text-slate-400">
              {open.length} {open.length === 1 ? "draft" : "drafts"} left
            </p>
          </div>
        </div>
      )}

      <ApproveDialog
        draft={approving}
        onClose={() => setApproving(null)}
        onApproved={handleApproved}
      />
      <RejectDialog
        draftId={rejectingId}
        onClose={() => setRejectingId(null)}
        onRejected={handleRejected}
      />
    </div>
  );
}
