"use client";

import { useEffect, useState, useRef, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { formatWhen } from "@/lib/datetime";
import { queueQuery, readQueueFilters } from "@/lib/queue-filters";
import { isCover, shuffleCover } from "@/lib/images/cover";
import { UPLOAD_EXTENSIONS, uploadProblem } from "@/lib/images/upload-rules";
import {
  isUnconfirmed,
  PostOutcome,
  PUBLISH_POLL_MS,
} from "@/lib/scheduled-post";
import { ConfirmPostOutcome } from "@/components/confirm-post-outcome";
import { LinkedInPostPreview } from "@/components/linkedin-post-preview";
import { ApproveDialog, DraftToApprove } from "@/components/approve-dialog";
import { LoadError } from "@/components/load-error";
import { RejectDialog } from "@/components/reject-dialog";
import { PostQualityPanel } from "@/components/post-quality-panel";
import {
  IGNOVA_BRAND,
  IGNOVA_TOPICS,
  IgnovaTopicKey,
  POST_LENGTH,
  PostQuality,
  readPostQuality,
  REJECT_REASONS,
  RejectReason,
  reviewScore,
} from "@ignova/shared-types";
import { toast } from "sonner";
import {
  Copy,
  Check,
  Building2,
  MapPin,
  Cpu,
  Tag,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Clock,
  FileText,
  Zap,
  CheckCircle2,
  ImageIcon,
  Upload,
  Link2,
  RotateCcw,
  Loader2,
  Shuffle,
  BarChart3,
  BookOpen,
  Wand2,
  AlertTriangle,
  Save,
  Undo2,
} from "lucide-react";

interface Entities {
  companies?: string[];
  locations?: string[];
  technologies?: string[];
  metrics?: string[];
  [key: string]: string[] | undefined;
}

interface Article {
  title: string;
  externalUrl?: string;
  imageUrl?: string;
  topic?: IgnovaTopicKey;
  analysis?: {
    impactScore?: number;
    summary?: string;
    entities?: Entities;
  };
}

interface Cluster {
  theme: string;
  synthesisText: string;
  articles: Array<{ analysis?: { entities?: Entities } }>;
}

interface Version {
  id: string;
  versionNumber: number;
  generatedBy: string;
  content: string;
  /** Read it with `readPostQuality`: old versions hold another format. */
  scoreBreakdown?: unknown;
}

interface ScheduledPostSummary extends PostOutcome {
  id: string;
  scheduledFor: string;
  publishedUrl?: string | null;
  errorMessage?: string | null;
  publishingChannel?: string | null;
}

interface Draft {
  id: string;
  article?: Article;
  cluster?: Cluster;
  topic?: { name: string };
  topicKey?: IgnovaTopicKey;
  sourceType?: string;
  targetPlatform: string;
  status: string;
  selectedVersionId?: string;
  versions: Version[];
  /** The IGNOVA cover, posted when no other image is chosen. */
  coverUrl: string;
  /** Exactly the image that is posted. */
  imageUrl: string;
  /** False when the source has too few figures for an infographic. */
  canMakeInfographic: boolean;
  carouselPdfUrl?: string;
  scheduledPost?: ScheduledPostSummary | null;
  rejectReason?: RejectReason | null;
  rejectNote?: string | null;
}

const ARCHETYPE_CONFIG: Record<
  string,
  { label: string; icon: string; activeColor: string }
> = {
  USER: {
    label: "Your edit",
    icon: "✍️",
    activeColor: "bg-violet-600 text-white shadow-sm",
  },
  "Executive Brief": {
    label: "Executive Brief",
    icon: "⚡",
    activeColor: "bg-orange-700 text-white shadow-sm",
  },
  "Framework & Playbook": {
    label: "Framework & Playbook",
    icon: "📘",
    activeColor: "bg-emerald-700 text-white shadow-sm",
  },
  "Shopfloor Contrarian": {
    label: "Shopfloor Contrarian",
    icon: "💡",
    activeColor: "bg-sky-700 text-white shadow-sm",
  },
  // Rotated formats (API: prompts/templates/writer/post-formats.ts).
  "Myth vs Reality": {
    label: "Myth vs Reality",
    icon: "⚖️",
    activeColor: "bg-rose-700 text-white shadow-sm",
  },
  "Mini Case Study": {
    label: "Mini Case Study",
    icon: "🏭",
    activeColor: "bg-amber-700 text-white shadow-sm",
  },
  "Self-Check Checklist": {
    label: "Self-Check Checklist",
    icon: "☑️",
    activeColor: "bg-teal-600 text-white shadow-sm",
  },
  "Leadership Reflection": {
    label: "Leadership Reflection",
    icon: "🧭",
    activeColor: "bg-indigo-600 text-white shadow-sm",
  },
};

function EntityChips({ entities }: { entities: Entities }) {
  const categoryOrder = ["companies", "locations", "technologies", "metrics"];
  const allKeys = [
    ...categoryOrder.filter((k) => entities[k]?.length),
    ...Object.keys(entities).filter(
      (k) => !categoryOrder.includes(k) && entities[k]?.length,
    ),
  ];

  if (!allKeys.length)
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400 italic">
        No entities extracted.
      </p>
    );

  return (
    <div className="space-y-4">
      {allKeys.map((key) => {
        const items = entities[key];
        if (!items?.length) return null;
        const Icon =
          key === "companies"
            ? Building2
            : key === "locations"
              ? MapPin
              : key === "technologies"
                ? Cpu
                : Tag;

        return (
          <div key={key}>
            <div className="flex items-center gap-1.5 mb-2">
              <Icon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                {key}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {items.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy.");
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleCopy}
      className="h-8 gap-1.5 text-xs"
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
      ) : (
        <Copy className="w-3.5 h-3.5" />
      )}
      {copied ? "Copied" : "Copy Content"}
    </Button>
  );
}

// Unsaved editor text is kept in this browser so a reload, a crash or a
// closed tab doesn't lose it.
const LOCAL_EDIT_PREFIX = "ignova:draft-edit:";

interface LocalEdit {
  text: string;
  savedAt: string;
}

function readLocalEdit(draftId: string): LocalEdit | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_EDIT_PREFIX + draftId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalEdit> | null;
    return typeof parsed?.text === "string" &&
      typeof parsed.savedAt === "string"
      ? { text: parsed.text, savedAt: parsed.savedAt }
      : null;
  } catch {
    return null;
  }
}

function writeLocalEdit(draftId: string, edit: LocalEdit) {
  try {
    window.localStorage.setItem(
      LOCAL_EDIT_PREFIX + draftId,
      JSON.stringify(edit),
    );
  } catch {
    // Storage full or blocked: autosave is best-effort.
  }
}

function clearLocalEdit(draftId: string) {
  try {
    window.localStorage.removeItem(LOCAL_EDIT_PREFIX + draftId);
  } catch {
    // Storage blocked: nothing to clear.
  }
}

type ImageTask =
  "upload" | "url" | "photo" | "shuffle" | "infographic" | "reset";

/** Carries a message from the web app's image routes that people can read. */
class ImageError extends Error {}

/** Has one of the image routes store an image, and returns its address. */
async function requestImage(
  path: string,
  body: FormData | object,
): Promise<string> {
  const res = await fetch(path, {
    method: "POST",
    ...(body instanceof FormData
      ? { body }
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    throw new ImageError(data.error || "The image couldn't be made.");
  }
  return data.url;
}

function ImageTaskButton({
  task,
  running,
  icon: Icon,
  onClick,
  disabled,
  className = "",
  children,
}: {
  task: ImageTask;
  running: ImageTask | null;
  icon: typeof Upload;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onClick}
      disabled={disabled || running !== null}
      className={`h-8 gap-1.5 text-xs ${className}`}
    >
      {running === task ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Icon className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400" />
      )}
      {children}
    </Button>
  );
}

const CHANNEL_LABELS: Record<string, string> = {
  buffer: "IGNOVA Company Page",
  personal: "personal LinkedIn profile",
};

function ScheduledPostBanner({
  post,
  isPublishing,
  isRetrying,
  retryDisabled,
  onRetry,
  onSettled,
}: {
  post: ScheduledPostSummary;
  isPublishing: boolean;
  isRetrying: boolean;
  retryDisabled: boolean;
  onRetry: () => void;
  onSettled: (live: boolean) => void;
}) {
  const channel = CHANNEL_LABELS[post.publishingChannel ?? ""] ?? "LinkedIn";

  if (isUnconfirmed(post)) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 p-4 text-sm dark:text-amber-100 space-y-3"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">
              Sent to the {channel}, but not confirmed.
            </p>
            <p className="text-xs mt-0.5 break-words">
              {post.errorMessage ||
                "Make.com took the post without saying whether LinkedIn published it."}
            </p>
          </div>
        </div>
        <ConfirmPostOutcome postId={post.id} onSettled={onSettled} />
      </div>
    );
  }

  if (post.status === "QUEUED" || post.status === "PUBLISHING") {
    return (
      <div
        role="status"
        className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/10 p-4 text-sm dark:text-sky-100"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          {isPublishing ? (
            <Loader2 className="w-4 h-4 mt-0.5 shrink-0 animate-spin" />
          ) : (
            <Clock className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <div>
            <p className="font-semibold">
              {isPublishing
                ? `Publishing to the ${channel}…`
                : `Scheduled for ${formatWhen(post.scheduledFor)} on the ${channel}.`}
            </p>
            <p className="text-xs text-sky-800/80 dark:text-sky-200/80 mt-0.5">
              {isPublishing
                ? "This can take up to two minutes. The result shows here."
                : "The selected version is the one that publishes, so saving edits or picking another version changes the post. To move or cancel it, use the Calendar."}
            </p>
          </div>
        </div>
        <Link
          href="/dashboard/calendar"
          className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline shrink-0"
        >
          Open Calendar
        </Link>
      </div>
    );
  }

  if (post.status === "PUBLISHED") {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 p-4 text-sm dark:text-emerald-100"
      >
        <p className="flex items-center gap-2.5 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Published on the {channel}. Edits here no longer change the post.
        </p>
        {post.publishedUrl && (
          <a
            href={post.publishedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            View on LinkedIn <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    );
  }

  if (post.status === "FAILED") {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 p-4 text-sm dark:text-rose-100"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold">Publishing to the {channel} failed.</p>
            {post.errorMessage && (
              <p className="text-xs text-rose-700 dark:text-rose-200/90 mt-0.5 break-words">
                {post.errorMessage}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Button
            size="sm"
            onClick={onRetry}
            disabled={isRetrying || retryDisabled}
            className="h-8 gap-1.5 bg-rose-700 hover:bg-rose-800 text-white"
          >
            {isRetrying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            Retry now
          </Button>
          <Link
            href="/dashboard/calendar"
            className="text-xs font-semibold text-rose-700 dark:text-rose-300 hover:underline"
          >
            Reschedule in Calendar
          </Link>
        </div>
      </div>
    );
  }

  return null;
}

export default function DraftReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const unwrappedParams = use(params);
  const { id } = unwrappedParams;

  // Where the editor came from, and which draft follows there.
  const searchParams = useSearchParams();
  const fromToday = searchParams.get("from") === "today";
  const filters = readQueueFilters(searchParams);
  const backHref = fromToday
    ? "/dashboard/today"
    : `/dashboard/content${queueQuery(filters)}`;
  const { data: next } = useApiGet<{ id: string | null }>(
    `/content/drafts/${id}/next?status=${filters.status}${
      filters.topic ? `&topicKey=${filters.topic}` : ""
    }`,
    { enabled: !fromToday },
  );
  const nextHref =
    next?.id && `/dashboard/content/${next.id}${queueQuery(filters)}`;
  /** After a decision: the next draft, or back when there is none. */
  const goOn = () => router.push(nextHref || backHref);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  // Goes up with each "Try again", which loads the draft once more.
  const [attempt, setAttempt] = useState(0);
  const [editedText, setEditedText] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [baselineText, setBaselineText] = useState("");
  const [quality, setQuality] = useState<PostQuality | null>(null);
  // The text that `quality` is about.
  const [checkedText, setCheckedText] = useState("");
  const [isReviewing, setIsReviewing] = useState(false);
  // True while edits are saved, before the approve dialog opens.
  const [isPreparing, setIsPreparing] = useState(false);
  const [approving, setApproving] = useState<DraftToApprove | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  // True after "Retry now", until the post's new status is fetched.
  const [awaitingPublish, setAwaitingPublish] = useState(false);
  // Unsaved edits found in this browser when the page loaded.
  const [restorable, setRestorable] = useState<LocalEdit | null>(null);

  // The image chosen for this post; empty while the IGNOVA cover is used.
  const [customImageUrl, setCustomImageUrl] = useState<string>("");
  const [imageTask, setImageTask] = useState<ImageTask | null>(null);
  const [isRewriting, setIsRewriting] = useState(false);
  const [customInstruction, setCustomInstruction] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInputValue, setUrlInputValue] = useState("");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    async function fetchDraft() {
      try {
        const res = await apiClient.get(`/content/drafts/${id}`);
        const data: Draft = res.data || res;
        if (data.versions && data.versions.length > 0) {
          const initial =
            data.versions.find((v) => v.id === data.selectedVersionId) ||
            data.versions[0];
          setSelectedVersionId(initial.id);
          setEditedText(initial.content);
          setBaselineText(initial.content);
          setQuality(readPostQuality(initial.scoreBreakdown));
          setCheckedText(initial.content);

          // Offer to restore edits left unsaved in this browser, unless they
          // match the saved text or the post is already out.
          const local = readLocalEdit(id);
          const published =
            data.status === "PUBLISHED" ||
            data.scheduledPost?.status === "PUBLISHED";
          if (
            local &&
            !published &&
            local.text.trim() !== initial.content.trim()
          ) {
            setRestorable(local);
          } else if (local) {
            clearLocalEdit(id);
          }
        }
        setDraft(data);
        if (data.imageUrl !== data.coverUrl) setCustomImageUrl(data.imageUrl);
      } catch (err) {
        setLoadError(getApiErrorMessage(err, "Couldn't load this draft."));
      } finally {
        setLoading(false);
      }
    }
    fetchDraft();
  }, [id, attempt]);

  const scheduledPost = draft?.scheduledPost ?? null;
  const carouselPdfUrl = draft?.carouselPdfUrl;
  const isQueued = scheduledPost?.status === "QUEUED";
  const isPublishing =
    awaitingPublish || scheduledPost?.status === "PUBLISHING";
  const isPublished =
    scheduledPost?.status === "PUBLISHED" || draft?.status === "PUBLISHED";
  // Scheduling owns the status of a post that is queued, or may be on LinkedIn.
  const isLocked =
    isQueued ||
    isPublishing ||
    isPublished ||
    (scheduledPost !== null && isUnconfirmed(scheduledPost));
  const isDirty = editedText.trim() !== baselineText.trim();
  const hasDraft = draft !== null;

  // Autosave unsaved edits to this browser (debounced).
  useEffect(() => {
    if (!hasDraft) return;
    // Keep an offered restore in storage until the user restores or
    // discards it, unless they have started a new edit.
    if (!isDirty && restorable) return;
    const timer = window.setTimeout(() => {
      if (isDirty) {
        writeLocalEdit(id, {
          text: editedText,
          savedAt: new Date().toISOString(),
        });
      } else {
        clearLocalEdit(id);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [id, hasDraft, isDirty, restorable, editedText]);

  // Warn before closing or reloading the tab with unsaved edits.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  // While a post is being sent, look every few seconds how it ended.
  useEffect(() => {
    if (!isPublishing) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiClient.get(`/content/drafts/${id}`);
        const data: Draft = res.data || res;
        if (cancelled) return;
        const post = data.scheduledPost ?? null;
        setDraft((prev) =>
          prev ? { ...prev, status: data.status, scheduledPost: post } : prev,
        );
        if (post?.status === "PUBLISHED" && post.publishConfirmed) {
          toast.success("Published to LinkedIn.");
        } else if (post?.status === "FAILED" && !isUnconfirmed(post)) {
          toast.error(post.errorMessage || "Publishing failed again.");
        }
      } catch {
        // Keep the last known state; the Calendar shows the outcome.
      } finally {
        if (!cancelled) setAwaitingPublish(false);
      }
    }, PUBLISH_POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // `scheduledPost` is a new object after each look, which starts the next.
  }, [isPublishing, scheduledPost, id]);

  // Exactly what is posted: the chosen image, else the IGNOVA cover.
  const postImageUrl = customImageUrl || draft?.coverUrl;
  const resolvedTitle =
    draft?.article?.title ||
    draft?.topic?.name ||
    draft?.cluster?.theme ||
    "Ignova Operational Intelligence";
  const resolvedTopicKey: IgnovaTopicKey =
    draft?.topicKey || draft?.article?.topic || "MANUFACTURING_IN_INDIA";

  const handleSelectVariant = async (v: Version) => {
    if (
      isDirty &&
      !confirm("Switch versions? Your unsaved edits will be discarded.")
    ) {
      return;
    }
    setSelectedVersionId(v.id);
    setEditedText(v.content);
    setBaselineText(v.content);
    setQuality(readPostQuality(v.scoreBreakdown));
    setCheckedText(v.content);
    // The selected version of a published post is the record of what went
    // out, so only change it locally.
    if (isPublished) return;
    try {
      await apiClient.put(`/content/drafts/${id}/select-version`, {
        versionId: v.id,
      });
    } catch {}
  };

  const handleRewrite = async (
    mode:
      | "sharpen-hook"
      | "concise-mobile"
      | "add-india-case"
      | "convert-playbook"
      | "custom",
  ) => {
    if (!editedText.trim()) return;
    setIsRewriting(true);
    try {
      const res = await apiClient.post(`/content/drafts/${id}/rewrite`, {
        content: editedText,
        mode,
        customInstruction:
          mode === "custom" ? customInstruction.trim() : undefined,
      });
      const payload = res.data || res;
      if (payload?.content) {
        setEditedText(payload.content);
        setQuality(readPostQuality(payload.quality));
        setCheckedText(payload.content);
        toast.success("Draft refined!");
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Rewrite failed. Please try again."));
    } finally {
      setIsRewriting(false);
    }
  };

  /** Reviews are kept with a version, so edits are saved first. */
  const handleReview = async () => {
    if (!editedText.trim()) return;
    setIsReviewing(true);
    try {
      if (isDirty && !isPublished) await saveEdits();
      const res = await apiClient.post(`/content/drafts/${id}/review`, {
        content: editedText,
      });
      const reviewed = readPostQuality(res.data);
      setQuality(reviewed);
      setCheckedText(editedText);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              versions: prev.versions.map((v) =>
                v.content.trim() === editedText.trim()
                  ? { ...v, scoreBreakdown: reviewed }
                  : v,
              ),
            }
          : prev,
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, "The review failed. Try again."));
    } finally {
      setIsReviewing(false);
    }
  };

  /** Saves the post's image and shows what the API stored. Null means the cover. */
  const saveImage = async (url: string | null) => {
    const res = await apiClient.put(`/content/drafts/${id}/image`, {
      customImageUrl: url,
    });
    setCustomImageUrl(res.data.customImageUrl ?? "");
  };

  /** Runs one image action at a time, and says how it went. */
  const runImageTask = async (
    task: ImageTask,
    work: () => Promise<void>,
    done: string,
  ) => {
    setImageTask(task);
    try {
      await work();
      toast.success(done);
    } catch (err) {
      toast.error(
        err instanceof ImageError
          ? err.message
          : getApiErrorMessage(err, "Couldn't change the image. Try again."),
      );
    } finally {
      setImageTask(null);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      toast.error(problem);
      return;
    }
    const form = new FormData();
    form.append("file", file);
    await runImageTask(
      "upload",
      async () => saveImage(await requestImage("/api/upload", form)),
      "Image uploaded and saved.",
    );
  };

  const handlePasteUrl = () =>
    runImageTask(
      "url",
      async () => {
        await saveImage(urlInputValue.trim());
        setShowUrlInput(false);
        setUrlInputValue("");
      },
      "Image saved.",
    );

  const handleFactoryPhoto = () =>
    runImageTask(
      "photo",
      async () =>
        saveImage(
          await requestImage("/api/generate-image", {
            topicKey: resolvedTopicKey,
            currentUrl: customImageUrl,
          }),
        ),
      "Factory photo saved.",
    );

  const handleShuffleImage = () =>
    runImageTask(
      "shuffle",
      async () => {
        const current = isCover(customImageUrl)
          ? customImageUrl
          : draft?.coverUrl;
        if (current) await saveImage(shuffleCover(current));
      },
      "Cover changed.",
    );

  /** The API picks the figures from the source; the web app only draws them. */
  const handleInfographic = () =>
    runImageTask(
      "infographic",
      async () => {
        const res = await apiClient.post(
          `/content/drafts/${id}/infographic`,
          {},
        );
        await saveImage(
          await requestImage("/api/generate-infographic", {
            topicKey: resolvedTopicKey,
            content: res.data,
          }),
        );
      },
      "Infographic saved. Check its figures against the source.",
    );

  const handleResetImage = () =>
    runImageTask("reset", () => saveImage(null), "Back to the IGNOVA cover.");

  const handleOpenChatGptWithPrompt = async () => {
    const promptText = `Create a 16:9 widescreen B2B LinkedIn Infographic Slide for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom", ${IGNOVA_BRAND.domain}) based on this topic:

TITLE: ${resolvedTitle}
PILLAR: ${IGNOVA_TOPICS[resolvedTopicKey].label}
CONTEXT:
${editedText.slice(0, 800)}

DESIGN REQUIREMENTS:
- Brand: Crisp white header bar with "ignova" logo (navy #0c1b33 + burnt orange #ea580c) and "Enabling execution & impact."
- Body background: Deep blueprint navy (#061124) with faint engineering grid and a photorealistic smart factory / industrial operations scene on the right.
- Left column: Category pill, white+orange bold headline, the 1-3 most important figures from CONTEXT as callout cards, the main points as short numbered lines, and footer "${IGNOVA_BRAND.domain}".
- Use only facts and figures that appear in CONTEXT. If it has no figures, leave the callout cards out. Never invent numbers.`;

    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 3000);
    } catch {}
    window.open(
      `https://chatgpt.com/?q=${encodeURIComponent(promptText)}`,
      "_blank",
    );
    toast.success("Opening ChatGPT with Ignova prompt!");
  };

  /**
   * Saves the editor text as a new version and selects it, which makes it
   * the version that publishes. Returns what the checks found in it. Throws if
   * the save fails.
   */
  const saveEdits = async (): Promise<PostQuality | null> => {
    const originalText = baselineText;
    const content = editedText;
    const res = await apiClient.post(`/content/drafts/${id}/versions`, {
      content,
      generatedBy: "USER",
    });
    const updated = (res.data || res) as Partial<
      Pick<Draft, "versions" | "selectedVersionId">
    >;
    const versions = updated.versions ?? [];
    const saved =
      versions.find((v) => v.id === updated.selectedVersionId) ?? versions[0];
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            versions: versions.length > 0 ? versions : prev.versions,
            selectedVersionId:
              updated.selectedVersionId ?? prev.selectedVersionId,
          }
        : prev,
    );
    const checked = readPostQuality(saved?.scoreBreakdown);
    if (saved) setSelectedVersionId(saved.id);
    setQuality(checked);
    setCheckedText(content);
    setBaselineText(content);
    setRestorable(null);
    clearLocalEdit(id);
    // Learning signal for future drafts. It runs an LLM call, so the editor
    // doesn't wait for it, and a failure doesn't undo the save.
    void apiClient
      .post(`/content/drafts/${id}/feedback`, {
        originalText,
        editedText: content,
      })
      .catch(() => undefined);
    return checked;
  };

  const handleSave = async () => {
    if (!isDirty || isSaving || isPublished) return;
    setIsSaving(true);
    try {
      await saveEdits();
      toast.success(
        isQueued
          ? "Saved. The scheduled post will use this version."
          : "Saved as a new version.",
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save your edits."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreLocalEdit = () => {
    if (!restorable) return;
    setEditedText(restorable.text);
    setRestorable(null);
  };

  const handleDiscardLocalEdit = () => {
    clearLocalEdit(id);
    setRestorable(null);
  };

  /** Saves what is in the editor, then asks when it goes out. */
  const handleApprove = async () => {
    if (!draft || isLocked) return;
    setIsPreparing(true);
    try {
      // The selected version is the one that publishes.
      let checked = quality;
      if (isDirty) {
        checked = await saveEdits();
      } else if (selectedVersionId) {
        await apiClient.put(`/content/drafts/${id}/select-version`, {
          versionId: selectedVersionId,
        });
      }
      setApproving({
        id,
        isApproved: draft.status === "APPROVED",
        fixes: (checked?.issues ?? [])
          .filter((issue) => issue.level === "fix")
          .map((issue) => issue.message),
        hasCarousel: !!carouselPdfUrl,
      });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save your edits."));
    } finally {
      setIsPreparing(false);
    }
  };

  const handleApproved = (_id: string, scheduledFor: Date | null) => {
    setApproving(null);
    if (scheduledFor) {
      toast.success(`Scheduled for ${formatWhen(scheduledFor)}.`);
      goOn();
    } else {
      toast.success("Approved. Schedule it here when you are ready.");
      setDraft((prev) => (prev ? { ...prev, status: "APPROVED" } : prev));
    }
  };

  const handleRetry = async () => {
    const post = draft?.scheduledPost;
    if (!post || post.status !== "FAILED") return;
    setIsRetrying(true);
    try {
      // Retry publishes the selected version, so save edits first.
      if (isDirty) await saveEdits();
      const res = await apiClient.post(`/schedule/${post.id}/retry`, {});
      const updated = (res.data || res) as Partial<ScheduledPostSummary>;
      setDraft((prev) =>
        prev?.scheduledPost
          ? {
              ...prev,
              status: "SCHEDULED",
              scheduledPost: {
                ...prev.scheduledPost,
                status: "QUEUED",
                errorMessage: null,
                scheduledFor:
                  updated.scheduledFor ?? prev.scheduledPost.scheduledFor,
                publishingChannel:
                  updated.publishingChannel ??
                  prev.scheduledPost.publishingChannel,
              },
            }
          : prev,
      );
      setAwaitingPublish(true);
      toast.info("Publishing again now…");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't retry this post."));
    } finally {
      setIsRetrying(false);
    }
  };

  /** After someone looked on LinkedIn: the post is live, or it is sent again. */
  const handleSettled = async (live: boolean) => {
    if (!live) setAwaitingPublish(true);
    try {
      const res = await apiClient.get(`/content/drafts/${id}`);
      const { status, scheduledPost: post }: Draft = res.data;
      setDraft((prev) =>
        prev ? { ...prev, status, scheduledPost: post } : prev,
      );
    } catch {
      toast.info("Reload the page to see the post's new status.");
    }
  };

  const handleRejected = () => {
    setIsRejecting(false);
    clearLocalEdit(id);
    toast.success("Draft rejected.");
    goOn();
  };

  if (loading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="p-4 pt-6 md:p-12 text-center">
        <LoadError
          message={loadError || "Couldn't load this draft."}
          onRetry={() => {
            setLoading(true);
            setAttempt((n) => n + 1);
          }}
        />
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 mt-4 text-orange-700 dark:text-orange-400 hover:underline text-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>
      </div>
    );
  }

  const charCount = editedText.length;
  const isTooLong = charCount > POST_LENGTH.limit;
  const isOptimal =
    charCount >= POST_LENGTH.min && charCount <= POST_LENGTH.max;
  const lockedReason = isPublished
    ? "This post has already been published."
    : isPublishing
      ? "This post is being sent to LinkedIn."
      : isQueued
        ? "This post is scheduled. Cancel it in the Calendar to change it."
        : undefined;

  const entities =
    draft.article?.analysis?.entities ||
    draft.cluster?.articles?.reduce((merged, a) => {
      const e = a.analysis?.entities;
      if (!e) return merged;
      Object.keys(e).forEach((k) => {
        const key = k as keyof Entities;
        merged[key] = [...new Set([...(merged[key] ?? []), ...(e[key] ?? [])])];
      });
      return merged;
    }, {} as Entities) ||
    {};

  return (
    <div className="flex flex-col min-h-full">
      {/* TOP STICKY BAR */}
      <div className="border-b border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-[#061124]/90 backdrop-blur-md px-4 py-3 md:px-8 md:py-4 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0 flex-1 basis-full lg:basis-0">
          <Link
            href={backHref}
            className="-my-2 inline-flex items-center gap-2 py-2 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{fromToday ? "Today" : "Review Queue"}</span>
          </Link>
          <span aria-hidden className="text-slate-300 dark:text-slate-700">
            |
          </span>
          <Badge className="bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30 shrink-0">
            {IGNOVA_TOPICS[resolvedTopicKey]?.shortLabel}
          </Badge>
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
            {resolvedTitle}
          </span>
        </div>

        <div
          className="flex items-center gap-2 shrink-0 sm:gap-3"
          title={lockedReason}
        >
          <Button
            variant="outline"
            onClick={() => setIsRejecting(true)}
            disabled={isLocked || isPreparing}
            className="border-rose-200 bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:border-red-500/30 dark:bg-transparent dark:text-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-300"
          >
            Reject
          </Button>
          <Button
            onClick={handleApprove}
            disabled={isLocked || isTooLong || isPreparing}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold gap-2"
          >
            {isPreparing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            {draft.status === "APPROVED"
              ? "Schedule Post"
              : "Approve & Schedule"}
          </Button>
          {nextHref && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={nextHref} aria-label="Next draft" />}
            >
              <span>
                Next<span className="hidden sm:inline"> draft</span>
              </span>{" "}
              <ArrowRight className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      <ApproveDialog
        draft={approving}
        onClose={() => setApproving(null)}
        onApproved={handleApproved}
      />
      <RejectDialog
        draftId={isRejecting ? id : null}
        onClose={() => setIsRejecting(false)}
        onRejected={handleRejected}
      />

      {draft.status === "REJECTED" && draft.rejectReason && (
        <p
          role="status"
          className="mx-4 mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 md:mx-8 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100"
        >
          Rejected: {REJECT_REASONS[draft.rejectReason]}
          {draft.rejectNote && `. ${draft.rejectNote}`}
        </p>
      )}

      {scheduledPost && scheduledPost.status !== "CANCELED" && (
        <div className="px-4 pt-4 md:px-8">
          <ScheduledPostBanner
            post={scheduledPost}
            isPublishing={isPublishing}
            isRetrying={isRetrying}
            retryDisabled={isTooLong}
            onRetry={handleRetry}
            onSettled={handleSettled}
          />
        </div>
      )}

      {/* 2-COLUMN SPLIT */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* LEFT: Source Intelligence & Visual/Carousel Studio */}
        <div className="lg:w-1/2 p-4 md:p-8 space-y-6 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge className="bg-[#0a66c2] text-white">
                  {draft.targetPlatform}
                </Badge>
                {draft.sourceType && (
                  <Badge variant="outline">{draft.sourceType}</Badge>
                )}
                {draft.article?.analysis?.impactScore && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                    <Zap className="w-3 h-3 mr-1" /> Impact:{" "}
                    {draft.article.analysis.impactScore}
                  </span>
                )}
              </div>
              <CardTitle className="text-xl font-bold leading-snug text-slate-900 dark:text-white">
                {resolvedTitle}
              </CardTitle>
            </CardHeader>
            {draft.article?.externalUrl && (
              <CardContent className="pt-3 pb-3 bg-slate-50 dark:bg-slate-900/50 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span className="truncate max-w-[340px]">
                  {draft.article.externalUrl}
                </span>
                <a
                  href={draft.article.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 py-1 font-semibold text-orange-700 dark:text-orange-400 hover:underline shrink-0"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
              </CardContent>
            )}
          </Card>

          {/* Image of the post */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-orange-700 dark:text-orange-400" />
                  Post image
                </CardTitle>
                {carouselPdfUrl && (
                  <a
                    href={carouselPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline"
                  >
                    <BookOpen className="w-3.5 h-3.5" /> PDF Carousel Ready
                  </a>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={postImageUrl}
                alt="The image that is posted"
                className="w-full max-h-80 object-contain bg-slate-100 dark:bg-[#061124]"
              />

              <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {customImageUrl && !isCover(customImageUrl)
                    ? "This image is posted instead of the IGNOVA cover."
                    : "The IGNOVA cover is posted. Shuffle it for another photo and layout."}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <ImageTaskButton
                    task="shuffle"
                    running={imageTask}
                    icon={Shuffle}
                    onClick={handleShuffleImage}
                  >
                    Shuffle cover
                  </ImageTaskButton>
                  <ImageTaskButton
                    task="infographic"
                    running={imageTask}
                    icon={BarChart3}
                    onClick={handleInfographic}
                    disabled={!draft.canMakeInfographic}
                  >
                    Make infographic
                  </ImageTaskButton>
                  <ImageTaskButton
                    task="photo"
                    running={imageTask}
                    icon={ImageIcon}
                    onClick={handleFactoryPhoto}
                  >
                    Plain factory photo
                  </ImageTaskButton>
                </div>
                {!draft.canMakeInfographic && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    No infographic for this one: its source has fewer than two
                    figures.
                  </p>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenChatGptWithPrompt}
                  className="w-full h-8 gap-1.5 text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400" />
                  {copiedPrompt
                    ? "Copied & Opening ChatGPT..."
                    : "Open in ChatGPT (Ignova Prompt)"}
                </Button>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={Object.keys(UPLOAD_EXTENSIONS).join(",")}
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <ImageTaskButton
                    task="upload"
                    running={imageTask}
                    icon={Upload}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1"
                  >
                    Upload image
                  </ImageTaskButton>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    className="h-8 gap-1.5 text-xs flex-1"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Paste URL
                  </Button>
                  {customImageUrl && (
                    <ImageTaskButton
                      task="reset"
                      running={imageTask}
                      icon={RotateCcw}
                      onClick={handleResetImage}
                    >
                      Original cover
                    </ImageTaskButton>
                  )}
                </div>

                {showUrlInput && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="url"
                      placeholder="https://example.com/image.png"
                      value={urlInputValue}
                      onChange={(e) => setUrlInputValue(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handlePasteUrl()}
                      className="flex-1 h-8 px-3 text-xs border border-slate-300 bg-white rounded-md text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <Button
                      size="sm"
                      onClick={handlePasteUrl}
                      disabled={imageTask !== null || !urlInputValue.trim()}
                      className="h-8 text-xs bg-orange-700 hover:bg-orange-800 text-white"
                    >
                      Save
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Summary & Entities */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-orange-700 dark:text-orange-400" />
                Context &amp; Operational Takeaways
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                {draft.article?.analysis?.summary ||
                  draft.cluster?.synthesisText ||
                  draft.topic?.name ||
                  "Playbook generated from Ignova Consulting framework matrix."}
              </p>
            </CardContent>
          </Card>

          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Tag className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                Extracted Entities &amp; Metrics
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <EntityChips entities={entities} />
            </CardContent>
          </Card>
        </div>

        {/* RIGHT: Quality Scorer, Rewrite Studio, Editor & LinkedIn Preview */}
        <div className="lg:w-1/2 p-4 md:p-8 space-y-6">
          {/* Post Editor Card */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold">
                    Post Content &amp; AI Rewrite Studio
                  </CardTitle>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Pick a version, refine it, and check it before you approve
                  </p>
                </div>
                <CopyButton text={editedText} />
              </div>

              {draft.versions && draft.versions.length > 0 && (
                <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 flex-wrap">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                    Archetypes:
                  </span>
                  <div className="flex gap-2 flex-wrap">
                    {draft.versions.map((v) => {
                      const config = ARCHETYPE_CONFIG[v.generatedBy];
                      const isActive = selectedVersionId === v.id;
                      const review = readPostQuality(v.scoreBreakdown)?.review;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => handleSelectVariant(v)}
                          className={`text-xs px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 ${
                            isActive
                              ? config?.activeColor ||
                                "bg-orange-700 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:border-slate-700"
                          }`}
                        >
                          <span>{config?.icon || "📝"}</span>
                          <span>
                            {!config
                              ? `v${v.versionNumber} (${v.generatedBy})`
                              : v.generatedBy === "USER"
                                ? `${config.label} (v${v.versionNumber})`
                                : config.label}
                          </span>
                          {review && (
                            <span className="text-[10px]">
                              ({reviewScore(review)})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-4 space-y-3">
              <PostQualityPanel
                quality={quality}
                isOutdated={editedText.trim() !== checkedText.trim()}
                isReviewing={isReviewing}
                reviewLabel={
                  isDirty && !isPublished
                    ? "Save and review"
                    : "Review this text"
                }
                onReview={handleReview}
              />

              {/* 1-Click AI Rewrite Toolbar */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "sharpen-hook", label: "Sharpen 210c Hook" },
                    { id: "concise-mobile", label: "Tighten for Mobile" },
                    { id: "add-india-case", label: "Add India Plant Context" },
                    { id: "convert-playbook", label: "Format as Playbook" },
                  ] as const
                ).map((btn) => (
                  <Button
                    key={btn.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isRewriting}
                    onClick={() => handleRewrite(btn.id)}
                    className="h-7 text-[11px] gap-1"
                  >
                    <Wand2 className="w-3 h-3 text-orange-700 dark:text-orange-400" />
                    {btn.label}
                  </Button>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  placeholder="Custom rewrite instruction (e.g., focus on automotive Tier-1 suppliers)..."
                  className="flex-1 h-8 px-3 text-xs rounded-md border border-slate-300 bg-white text-slate-900 placeholder:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isRewriting || !customInstruction.trim()}
                  onClick={() => handleRewrite("custom")}
                  className="h-8 text-xs"
                >
                  {isRewriting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    "Apply"
                  )}
                </Button>
              </div>

              {restorable && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/10 p-3 text-xs dark:text-sky-100"
                >
                  <span>
                    You have unsaved edits from {formatWhen(restorable.savedAt)}{" "}
                    in this browser.
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRestoreLocalEdit}
                      className="h-7 gap-1 text-xs bg-sky-700 hover:bg-sky-800 text-white"
                    >
                      <Undo2 className="w-3.5 h-3.5" /> Restore
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleDiscardLocalEdit}
                      className="h-7 text-xs"
                    >
                      Discard
                    </Button>
                  </div>
                </div>
              )}

              <textarea
                id="editor"
                aria-label="Post text"
                value={editedText}
                onChange={(e) => setEditedText(e.target.value)}
                className="w-full min-h-[340px] p-4 rounded-lg border border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 font-sans text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-orange-500 resize-y"
                placeholder="Compose or edit your LinkedIn post here..."
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                <span className="text-slate-600 dark:text-slate-400">
                  Best: {POST_LENGTH.min}–{POST_LENGTH.max} characters
                </span>
                <span
                  className={`font-semibold ${
                    isTooLong
                      ? "text-rose-600 dark:text-rose-400"
                      : isOptimal
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {charCount} / {POST_LENGTH.limit} characters
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span
                  className="text-xs text-slate-600 dark:text-slate-400"
                  aria-live="polite"
                >
                  {isPublished
                    ? "This post is published, so saving is off."
                    : isDirty
                      ? "Unsaved changes, kept in this browser until you save."
                      : "All changes saved."}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleSave}
                  disabled={!isDirty || isSaving || isPublished}
                  className="h-8 gap-1.5 text-xs"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  Save as new version
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* LinkedIn Live Preview */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-[#0a66c2] text-white flex items-center justify-center text-xs font-bold">
                    in
                  </span>
                  LinkedIn Live Preview
                </CardTitle>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Real-time feed card + 210-char mobile fold indicator
                </p>
              </div>
              <Badge variant="outline" className="text-xs">
                {IGNOVA_BRAND.shortName}
              </Badge>
            </CardHeader>
            <CardContent className="p-6 bg-[#f3f2ef] flex items-center justify-center">
              <LinkedInPostPreview
                content={editedText}
                imageUrl={postImageUrl}
                carouselPdfUrl={carouselPdfUrl}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
