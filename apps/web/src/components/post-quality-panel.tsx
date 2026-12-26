import { AlertTriangle, Lightbulb, Loader2, Sparkles } from "lucide-react";
import {
  PostQuality,
  REVIEW_CRITERIA,
  ReviewCriterion,
  reviewScore,
} from "@ignova/shared-types";
import { Button } from "@/components/ui/button";

const CRITERIA = Object.entries(REVIEW_CRITERIA) as Array<
  [ReviewCriterion, string]
>;

/** Text colour for a review score from 20 to 100. */
export function scoreColor(score: number): string {
  if (score >= 80) return "text-emerald-700 dark:text-emerald-400";
  if (score >= 60) return "text-amber-700 dark:text-amber-400";
  return "text-rose-700 dark:text-rose-400";
}

function IssueList({
  title,
  messages,
  className,
  icon: Icon,
}: {
  title: string;
  messages: string[];
  className: string;
  icon: typeof AlertTriangle;
}) {
  if (messages.length === 0) return null;
  return (
    <div className={className}>
      <p className="flex items-center gap-1.5 font-semibold">
        <Icon className="w-3.5 h-3.5 shrink-0" /> {title}
      </p>
      <ul className="list-disc pl-8 mt-1 space-y-0.5">
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    </div>
  );
}

/** What the fixed rules found in a post, and what the AI reviewer thinks of it. */
export function PostQualityPanel({
  quality,
  isOutdated = false,
  isReviewing = false,
  reviewLabel,
  onReview,
}: {
  quality: PostQuality | null;
  /** The text was edited after these checks. */
  isOutdated?: boolean;
  isReviewing?: boolean;
  reviewLabel?: string;
  /** Left out where a review can't be asked for. */
  onReview?: () => void;
}) {
  const review = quality?.review;
  const messages = (level: "fix" | "suggest") =>
    (quality?.issues ?? [])
      .filter((issue) => issue.level === level)
      .map((issue) => issue.message);

  return (
    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 dark:bg-slate-900/70 dark:border-slate-800 space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          AI review{" "}
          {review ? (
            <span className={`font-bold ${scoreColor(reviewScore(review))}`}>
              {reviewScore(review)} / 100
            </span>
          ) : (
            <span className="font-normal text-slate-500 dark:text-slate-400">
              not done for this text
            </span>
          )}
        </p>
        {onReview && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onReview}
            disabled={isReviewing}
            className="h-7 gap-1 text-[11px]"
          >
            {isReviewing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3 text-orange-600 dark:text-orange-400" />
            )}
            {isReviewing ? "Reviewing…" : reviewLabel}
          </Button>
        )}
      </div>

      {isOutdated && quality && (
        <p className="text-slate-500 dark:text-slate-400">
          You have edited the text since these checks.
        </p>
      )}

      {review && (
        <>
          <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {CRITERIA.map(([key, label]) => (
              <div key={key} className="flex gap-1">
                <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                <dd className="font-semibold">{review[key]}/5</dd>
              </div>
            ))}
          </dl>
          {review.comment && <p>{review.comment}</p>}
        </>
      )}

      <IssueList
        title="Fix before publishing"
        messages={messages("fix")}
        icon={AlertTriangle}
        className="text-rose-700 dark:text-rose-300"
      />
      <IssueList
        title="Suggestions"
        messages={messages("suggest")}
        icon={Lightbulb}
        className="text-amber-800 dark:text-amber-300"
      />
    </div>
  );
}
