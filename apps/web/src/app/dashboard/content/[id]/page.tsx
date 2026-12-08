"use client";

import { useEffect, useState, useRef, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { formatWhen, toLocalInputValue } from "@/lib/datetime";
import { LinkedInPostPreview } from "@/components/linkedin-post-preview";
import {
  IGNOVA_BRAND,
  IGNOVA_TOPICS,
  IgnovaTopicKey,
  QualityScoreBreakdown,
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
  ExternalLink,
  Sparkles,
  Clock,
  User,
  FileText,
  Zap,
  CheckCircle2,
  ImageIcon,
  Upload,
  Link2,
  RotateCcw,
  X,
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
    infographicJson?: unknown;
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
  qualityScore?: number;
  scoreBreakdown?: QualityScoreBreakdown;
}

interface ScheduledPostSummary {
  id: string;
  status: "QUEUED" | "PUBLISHED" | "FAILED" | "CANCELED";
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
  customImageUrl?: string;
  carouselPdfUrl?: string;
  scheduledPost?: ScheduledPostSummary | null;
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
    activeColor: "bg-orange-600 text-white shadow-sm",
  },
  "Framework & Playbook": {
    label: "Framework & Playbook",
    icon: "📘",
    activeColor: "bg-emerald-600 text-white shadow-sm",
  },
  "Shopfloor Contrarian": {
    label: "Shopfloor Contrarian",
    icon: "💡",
    activeColor: "bg-sky-600 text-white shadow-sm",
  },
  // Rotated formats (API: prompts/templates/writer/post-formats.ts).
  "Myth vs Reality": {
    label: "Myth vs Reality",
    icon: "⚖️",
    activeColor: "bg-rose-600 text-white shadow-sm",
  },
  "Mini Case Study": {
    label: "Mini Case Study",
    icon: "🏭",
    activeColor: "bg-amber-600 text-white shadow-sm",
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
      <p className="text-sm text-slate-500 italic">No entities extracted.</p>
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
              <Icon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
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
        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Copy className="w-3.5 h-3.5" />
      )}
      {copied ? "Copied" : "Copy Content"}
    </Button>
  );
}

/** Next weekday at 09:30 local time: used when no suggested slot is available. */
function defaultSlot(now: Date): Date {
  const slot = new Date(now);
  slot.setDate(slot.getDate() + 1);
  slot.setHours(9, 30, 0, 0);
  while (slot.getDay() === 0 || slot.getDay() === 6) {
    slot.setDate(slot.getDate() + 1);
  }
  return slot;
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
}: {
  post: ScheduledPostSummary;
  isPublishing: boolean;
  isRetrying: boolean;
  retryDisabled: boolean;
  onRetry: () => void;
}) {
  const channel = CHANNEL_LABELS[post.publishingChannel ?? ""] ?? "LinkedIn";

  if (post.status === "QUEUED") {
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
              The selected version is the one that publishes, so saving edits or
              picking another version changes the post. To move or cancel it,
              use the Calendar.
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
            className="h-8 gap-1.5 bg-rose-600 hover:bg-rose-500 text-white"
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

  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [editedText, setEditedText] = useState("");
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [baselineText, setBaselineText] = useState("");
  const [activeScore, setActiveScore] = useState<QualityScoreBreakdown | null>(
    null,
  );
  const [scheduleState, setScheduleState] = useState<
    "idle" | "approving" | "recommending" | "ready"
  >("idle");
  const [recommendation, setRecommendation] = useState<{
    slot: string;
    rationale: string;
  } | null>(null);
  const [publishingChannel, setPublishingChannel] = useState<
    "personal" | "buffer"
  >("buffer");
  const [isBufferConfigured, setIsBufferConfigured] = useState(false);
  const [hasLinkedInConnection, setHasLinkedInConnection] = useState(false);
  // Schedule step: datetime-local value, its lower bound, and validation.
  const [scheduleInput, setScheduleInput] = useState("");
  const [scheduleMin, setScheduleMin] = useState("");
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  // True for a few seconds after "Retry now", until the outcome is fetched.
  const [awaitingPublish, setAwaitingPublish] = useState(false);
  // Unsaved edits found in this browser when the page loaded.
  const [restorable, setRestorable] = useState<LocalEdit | null>(null);

  // Media & Carousel state
  const [customImageUrl, setCustomImageUrl] = useState<string>("");
  const [carouselPdfUrl, setCarouselPdfUrl] = useState<string>("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isGeneratingInfographic, setIsGeneratingInfographic] = useState(false);
  const [isGeneratingCarousel, setIsGeneratingCarousel] = useState(false);
  const [isShufflingImage, setIsShufflingImage] = useState(false);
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
          setActiveScore(initial.scoreBreakdown || null);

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
        if (data.customImageUrl) setCustomImageUrl(data.customImageUrl);
        if (data.carouselPdfUrl) setCarouselPdfUrl(data.carouselPdfUrl);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    async function fetchSettings() {
      try {
        const res = await apiClient.get("/auth/me");
        const bufferReady = res.data.isBufferConfigured === true;
        const linkedInReady = res.data.hasLinkedInConnection === true;
        setIsBufferConfigured(bufferReady);
        setHasLinkedInConnection(linkedInReady);
        // Prefer the Company Page (Make.com); fall back to a connected profile.
        setPublishingChannel(
          bufferReady || !linkedInReady ? "buffer" : "personal",
        );
      } catch {}
    }
    fetchDraft();
    fetchSettings();
  }, [id]);

  const scheduledPost = draft?.scheduledPost ?? null;
  const isQueued = scheduledPost?.status === "QUEUED";
  const isPublished =
    scheduledPost?.status === "PUBLISHED" || draft?.status === "PUBLISHED";
  // Scheduling owns the status of a queued or published post.
  const isLocked = isQueued || isPublished;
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

  // After "Retry now", fetch the outcome once the publish run has had time.
  useEffect(() => {
    if (!awaitingPublish) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiClient.get(`/content/drafts/${id}`);
        const data: Draft = res.data || res;
        if (cancelled) return;
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                status: data.status,
                scheduledPost: data.scheduledPost ?? null,
              }
            : prev,
        );
        if (data.scheduledPost?.status === "PUBLISHED") {
          toast.success("Published to LinkedIn.");
        } else if (data.scheduledPost?.status === "FAILED") {
          toast.error(
            data.scheduledPost.errorMessage || "Publishing failed again.",
          );
        }
      } catch {
        // Keep the last known state; the Calendar shows the outcome.
      } finally {
        if (!cancelled) setAwaitingPublish(false);
      }
    }, 8000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [awaitingPublish, id]);

  // Only an image made or uploaded here is shown and posted. Without one the
  // IGNOVA cover is used; the news site's own photo is never posted.
  const resolvedImageUrl = customImageUrl || null;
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
    setActiveScore(v.scoreBreakdown || null);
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
        if (payload.score) setActiveScore(payload.score);
        toast.success("Draft refined!");
      }
    } catch {
      toast.error("Rewrite failed. Please try again.");
    } finally {
      setIsRewriting(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Only image files are allowed");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }

    setIsUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploadRes = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "Upload failed");

      setCustomImageUrl(uploadData.url);
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: uploadData.url,
      });
      toast.success("Image uploaded and saved!");
    } catch {
      toast.error("Failed to upload image");
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handlePasteUrl = async () => {
    const url = urlInputValue.trim();
    if (!url) return;
    try {
      new URL(url);
    } catch {
      toast.error("Invalid URL format");
      return;
    }

    try {
      setCustomImageUrl(url);
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: url,
      });
      toast.success("Image URL saved!");
      setShowUrlInput(false);
      setUrlInputValue("");
    } catch {
      toast.error("Failed to save image URL");
    }
  };

  const handleGenerateAi = async () => {
    if (!draft) return;
    setIsGeneratingAi(true);
    const toastId = toast.loading("Selecting & saving Ignova topic visual...");
    try {
      const res = await fetch("/api/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: resolvedTitle,
          summary: draft.article?.analysis?.summary || editedText.slice(0, 400),
          topicKey: resolvedTopicKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Visual failed");

      setCustomImageUrl(data.url);
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: data.url,
      });
      toast.success("High-res industrial cover saved!", { id: toastId });
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to generate visual",
        {
          id: toastId,
        },
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleShuffleImage = async () => {
    if (!draft) return;
    setIsShufflingImage(true);
    try {
      const newSeed = Math.floor(Math.random() * 1000000);
      const newUrl = `/api/og?title=${encodeURIComponent(resolvedTitle)}&topic=${encodeURIComponent(resolvedTopicKey)}&seed=${newSeed}`;
      setCustomImageUrl(newUrl);
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: newUrl,
      });
      toast.success("Switched to another Ignova branded visual!");
    } catch {
      toast.error("Failed to shuffle image");
    } finally {
      setIsShufflingImage(false);
    }
  };

  const handleGenerateInfographic = async () => {
    if (!draft) return;
    setIsGeneratingInfographic(true);
    const toastId = toast.loading("Rendering Ignova Executive Infographic...");
    try {
      const res = await fetch("/api/generate-infographic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: resolvedTitle,
          summary: draft.article?.analysis?.summary || editedText,
          source: IGNOVA_BRAND.name,
          topicKey: resolvedTopicKey,
          cachedData: draft.article?.analysis?.infographicJson || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Infographic failed");

      setCustomImageUrl(data.url);
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: data.url,
      });
      toast.success("Ignova Executive Infographic saved!", { id: toastId });
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Infographic generation failed",
        { id: toastId },
      );
    } finally {
      setIsGeneratingInfographic(false);
    }
  };

  const handleGenerateCarousel = async () => {
    if (!draft) return;
    setIsGeneratingCarousel(true);
    const toastId = toast.loading(
      "Building multi-slide LinkedIn PDF Carousel...",
    );
    try {
      const res = await fetch("/api/generate-carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: resolvedTitle,
          content: editedText,
          topicKey: resolvedTopicKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Carousel failed");

      setCarouselPdfUrl(data.pdfUrl);
      await apiClient.put(`/content/drafts/${id}/carousel`, {
        carouselPdfUrl: data.pdfUrl,
      });

      if (!customImageUrl && data.coverUrl) {
        setCustomImageUrl(data.coverUrl);
        await apiClient.put(`/content/drafts/${id}/image`, {
          customImageUrl: data.coverUrl,
        });
      }

      toast.success(`Created ${data.slideCount}-slide PDF Carousel!`, {
        id: toastId,
      });
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Carousel generation failed",
        { id: toastId },
      );
    } finally {
      setIsGeneratingCarousel(false);
    }
  };

  const handleResetImage = async () => {
    try {
      setCustomImageUrl("");
      await apiClient.put(`/content/drafts/${id}/image`, {
        customImageUrl: null,
      });
      toast.info("Reverted to default visual");
    } catch {
      toast.error("Failed to reset image");
    }
  };

  const handleOpenChatGptWithPrompt = async () => {
    const promptText = `Create a 16:9 widescreen B2B LinkedIn Infographic Slide for IGNOVA CONSULTING ("Connecting Shop Floor to Boardroom", ${IGNOVA_BRAND.domain}) based on this topic:

TITLE: ${resolvedTitle}
PILLAR: ${IGNOVA_TOPICS[resolvedTopicKey].label}
CONTEXT:
${editedText.slice(0, 800)}

DESIGN REQUIREMENTS:
- Brand: Crisp white header bar with "ignova" logo (navy #0c1b33 + burnt orange #ea580c) and "Enabling execution & impact."
- Body background: Deep blueprint navy (#061124) with faint engineering grid and a photorealistic smart factory / industrial operations scene on the right.
- Left column: Category pill, white+orange bold headline, 2 crisp operational stat callout cards, 4 numbered shop-floor execution steps, and footer "${IGNOVA_BRAND.domain}".`;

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
   * the version that publishes. Throws if the save fails.
   */
  const saveEdits = async () => {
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
    if (saved) {
      setSelectedVersionId(saved.id);
      setActiveScore(saved.scoreBreakdown || null);
    }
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

  const handleApprove = async () => {
    if (!draft || isLocked) return;
    try {
      setScheduleState("approving");
      // What is in the editor becomes the selected version, the one that
      // publishes.
      if (isDirty) {
        await saveEdits();
      } else if (selectedVersionId) {
        await apiClient.put(`/content/drafts/${id}/select-version`, {
          versionId: selectedVersionId,
        });
      }

      if (draft.status !== "APPROVED") {
        await apiClient.put(`/content/drafts/${id}/status`, {
          status: "APPROVED",
        });
        setDraft((prev) => (prev ? { ...prev, status: "APPROVED" } : prev));
      }

      setScheduleState("recommending");
      setScheduleError(null);
      const now = new Date();
      setScheduleMin(toLocalInputValue(now));
      try {
        const recRes = await apiClient.get(`/schedule/recommendation/${id}`);
        const rec = (recRes.data || recRes) as {
          slot: string;
          rationale: string;
        };
        const slot = new Date(rec.slot);
        if (Number.isNaN(slot.getTime()) || slot.getTime() <= now.getTime()) {
          throw new Error("No usable suggested slot");
        }
        setRecommendation(rec);
        setScheduleInput(toLocalInputValue(slot));
      } catch {
        setRecommendation(null);
        setScheduleInput(toLocalInputValue(defaultSlot(now)));
        toast.info("Approved. Couldn't load a suggested time, so pick one.");
      }
      setScheduleState("ready");
    } catch (err) {
      console.error(err);
      setScheduleState("idle");
      toast.error(getApiErrorMessage(err, "Failed to approve draft."));
    }
  };

  const handleConfirmSchedule = async () => {
    const when = new Date(scheduleInput);
    if (!scheduleInput || Number.isNaN(when.getTime())) {
      setScheduleError("Pick a date and time.");
      return;
    }
    if (when.getTime() <= Date.now()) {
      setScheduleError("Pick a time in the future.");
      return;
    }
    setScheduleError(null);
    setIsScheduling(true);
    try {
      // The queued post publishes the selected version, so save edits made
      // after approving first.
      if (isDirty) await saveEdits();
      await apiClient.post(`/schedule`, {
        draftId: id,
        scheduledFor: when.toISOString(),
        publishingChannel,
        // News posts keep a picture: the IGNOVA cover replaces the news photo.
        mediaType: carouselPdfUrl
          ? "CAROUSEL_PDF"
          : resolvedImageUrl || draft?.article?.imageUrl
            ? "IMAGE"
            : "NONE",
      });
      toast.success(`Scheduled for ${formatWhen(when)}.`);
      router.push("/dashboard/calendar");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to schedule post."));
    } finally {
      setIsScheduling(false);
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

  const handleReject = async () => {
    if (isLocked) return;
    try {
      await apiClient.put(`/content/drafts/${id}/status`, {
        status: "REJECTED",
      });
      clearLocalEdit(id);
      toast.info("Draft rejected");
      router.push("/dashboard/content");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to reject draft."));
    }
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
      <div className="p-12 text-center">
        <p className="text-slate-600 dark:text-slate-400 text-lg">
          Draft not found.
        </p>
        <Link
          href="/dashboard/content"
          className="inline-flex items-center gap-2 mt-4 text-orange-600 dark:text-orange-400 hover:underline text-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Return to Review Queue
        </Link>
      </div>
    );
  }

  const charCount = editedText.length;
  const isTooLong = charCount > 3000;
  // Same band the quality score gives full length points for.
  const isOptimal = charCount >= 900 && charCount <= 1950;
  const lockedReason = isPublished
    ? "This post has already been published."
    : isQueued
      ? "This post is scheduled. Cancel it in the Calendar to change it."
      : undefined;
  const isSuggestedTime =
    !!recommendation &&
    scheduleInput === toLocalInputValue(new Date(recommendation.slot));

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
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <Link
            href="/dashboard/content"
            className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Review Queue</span>
          </Link>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <Badge className="bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30 shrink-0">
            {IGNOVA_TOPICS[resolvedTopicKey]?.shortLabel}
          </Badge>
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
            {resolvedTitle}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0" title={lockedReason}>
          <Button
            variant="outline"
            onClick={handleReject}
            disabled={isLocked || scheduleState !== "idle"}
            className="border-rose-200 bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:border-red-500/30 dark:bg-transparent dark:text-red-400 dark:hover:bg-red-500/10 dark:hover:text-red-300"
          >
            Reject
          </Button>
          <Button
            onClick={handleApprove}
            disabled={isLocked || isTooLong || scheduleState !== "idle"}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold gap-2"
          >
            {scheduleState === "approving" ? (
              "Approving..."
            ) : scheduleState === "recommending" ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Finding Best Slot...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {draft.status === "APPROVED" ? (
                    "Schedule Post"
                  ) : (
                    <>Approve &amp; Schedule</>
                  )}
                </span>
              </>
            )}
          </Button>
        </div>
      </div>

      {scheduledPost && scheduledPost.status !== "CANCELED" && (
        <div className="px-4 pt-4 md:px-8">
          <ScheduledPostBanner
            post={scheduledPost}
            isPublishing={awaitingPublish}
            isRetrying={isRetrying}
            retryDisabled={isTooLong}
            onRetry={handleRetry}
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
                  className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
              </CardContent>
            )}
          </Card>

          {/* Visuals & Carousel Studio */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  Ignova Visual &amp; Carousel Studio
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
              {resolvedImageUrl ? (
                <div className="relative group">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolvedImageUrl}
                    alt="Post image preview"
                    className="w-full max-h-80 object-contain bg-slate-100 dark:bg-[#061124]"
                  />
                  {customImageUrl && (
                    <button
                      onClick={handleResetImage}
                      className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Remove custom image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="h-36 flex items-center justify-center bg-slate-50 text-slate-500 dark:bg-slate-900/60 dark:text-slate-400 text-sm">
                  Auto-generated Ignova cover will be used
                </div>
              )}

              <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    onClick={handleGenerateInfographic}
                    disabled={isGeneratingInfographic || isGeneratingCarousel}
                    className="h-9 gap-1.5 text-xs bg-orange-600 hover:bg-orange-500 text-white font-semibold"
                  >
                    {isGeneratingInfographic ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BarChart3 className="w-3.5 h-3.5" />
                    )}
                    {isGeneratingInfographic
                      ? "Rendering Slide..."
                      : "Executive Infographic"}
                  </Button>

                  <Button
                    size="sm"
                    onClick={handleGenerateCarousel}
                    disabled={isGeneratingCarousel || isGeneratingInfographic}
                    className="h-9 gap-1.5 text-xs bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                  >
                    {isGeneratingCarousel ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    {isGeneratingCarousel
                      ? "Building PDF Deck..."
                      : "Multi-Slide PDF Carousel"}
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateAi}
                    disabled={isGeneratingAi}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {isGeneratingAi ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                    )}
                    Topic Stock Visual
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleShuffleImage}
                    disabled={isShufflingImage}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Shuffle Branded Cover
                  </Button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenChatGptWithPrompt}
                  className="w-full h-8 gap-1.5 text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                  {copiedPrompt
                    ? "Copied & Opening ChatGPT..."
                    : "Open in ChatGPT (Ignova Prompt)"}
                </Button>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingImage}
                    className="h-8 gap-1.5 text-xs flex-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isUploadingImage ? "Uploading..." : "Upload Image"}
                  </Button>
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
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetImage}
                      className="h-8 gap-1 text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </Button>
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
                      className="h-8 text-xs bg-orange-600 hover:bg-orange-500 text-white"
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
                <FileText className="w-4 h-4 text-orange-600 dark:text-orange-400" />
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
                <Tag className="w-4 h-4 text-sky-600 dark:text-sky-400" />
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
          {scheduleState === "ready" && (
            <Card className="bg-white border-2 border-orange-400 text-slate-900 shadow-lg dark:bg-[#0c1b33] dark:border-orange-500/60 dark:text-white">
              <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-bold">
                      Schedule this post
                    </CardTitle>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Approved. Pick when and where it goes out.
                    </p>
                  </div>
                  {isSuggestedTime && (
                    <Badge className="bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30">
                      Suggested time
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="bg-slate-50 border border-slate-200 dark:bg-slate-900/70 dark:border-slate-700 rounded-lg p-3.5 space-y-2">
                  <Label
                    htmlFor="schedule-time"
                    className="text-xs font-semibold text-orange-700 dark:text-orange-400 uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Publishing time (your local time)
                  </Label>
                  <input
                    id="schedule-time"
                    type="datetime-local"
                    value={scheduleInput}
                    min={scheduleMin || undefined}
                    onChange={(e) => {
                      setScheduleInput(e.target.value);
                      setScheduleError(null);
                    }}
                    aria-invalid={!!scheduleError}
                    aria-describedby="schedule-time-help"
                    className="w-full h-9 px-3 text-sm rounded-md border border-slate-300 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:[color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                  <div
                    id="schedule-time-help"
                    className="text-xs text-slate-600 dark:text-slate-400"
                  >
                    {recommendation ? (
                      <>
                        Suggested: {formatWhen(recommendation.slot)}.{" "}
                        {recommendation.rationale}
                        {!isSuggestedTime && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduleInput(
                                toLocalInputValue(
                                  new Date(recommendation.slot),
                                ),
                              );
                              setScheduleError(null);
                            }}
                            className="ml-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline"
                          >
                            Use suggested time
                          </button>
                        )}
                      </>
                    ) : (
                      "No suggested time is available. Weekday mornings (IST) usually reach plant and operations leaders best."
                    )}
                  </div>
                  {scheduleError && (
                    <p
                      role="alert"
                      className="text-xs text-rose-600 dark:text-rose-300"
                    >
                      {scheduleError}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                    Publishing Destination
                  </Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        isBufferConfigured && setPublishingChannel("buffer")
                      }
                      disabled={!isBufferConfigured}
                      aria-pressed={publishingChannel === "buffer"}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-semibold transition-all ${
                        publishingChannel === "buffer" && isBufferConfigured
                          ? "bg-orange-600 text-white border-orange-600"
                          : isBufferConfigured
                            ? "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            : "bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-900/40 dark:border-slate-800 dark:text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <Building2 className="w-4 h-4" /> IGNOVA Company Page
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        hasLinkedInConnection &&
                        setPublishingChannel("personal")
                      }
                      disabled={!hasLinkedInConnection}
                      aria-pressed={publishingChannel === "personal"}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-semibold transition-all ${
                        publishingChannel === "personal" &&
                        hasLinkedInConnection
                          ? "bg-[#0a66c2] text-white border-[#0a66c2]"
                          : hasLinkedInConnection
                            ? "bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            : "bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-900/40 dark:border-slate-800 dark:text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <User className="w-4 h-4" /> Personal Profile
                    </button>
                  </div>
                  {!isBufferConfigured && !hasLinkedInConnection ? (
                    <p className="text-xs text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      No publishing destination is set up. Add the Make.com
                      webhook (COMPANY_PAGE_WEBHOOK_URL) or connect LinkedIn in{" "}
                      <Link
                        href="/dashboard/settings"
                        className="underline hover:text-rose-800 dark:hover:text-rose-200"
                      >
                        Settings
                      </Link>
                      .
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {publishingChannel === "buffer"
                        ? "Posts to the IGNOVA CONSULTING Company Page through your Make.com scenario."
                        : "Posts to your connected personal LinkedIn profile."}
                      {!hasLinkedInConnection &&
                        " Personal profile is not connected."}
                    </p>
                  )}
                  {carouselPdfUrl && publishingChannel === "buffer" && (
                    <p className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      Make.com posts only an image to the Company Page, so this
                      post goes out with its cover image, not the PDF carousel.
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <Button
                    onClick={handleConfirmSchedule}
                    disabled={
                      isScheduling ||
                      isTooLong ||
                      (publishingChannel === "buffer"
                        ? !isBufferConfigured
                        : !hasLinkedInConnection)
                    }
                    className="flex-1 gap-2 bg-orange-600 hover:bg-orange-500 text-white font-semibold"
                  >
                    {isScheduling && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    Confirm &amp; Queue Post
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setScheduleState("idle")}
                    disabled={isScheduling}
                  >
                    Not now
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  &quot;Not now&quot; keeps the draft approved. Schedule it
                  later from this page.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Post Editor Card */}
          <Card className="bg-white border-slate-200 text-slate-900 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:shadow-none overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold">
                    Post Content &amp; AI Rewrite Studio
                  </CardTitle>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Select an archetype, refine copy, and review readiness score
                  </p>
                </div>
                <CopyButton text={editedText} />
              </div>

              {draft.versions && draft.versions.length > 0 && (
                <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 flex-wrap">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    Archetypes:
                  </span>
                  <div className="flex gap-2 flex-wrap">
                    {draft.versions.map((v) => {
                      const config = ARCHETYPE_CONFIG[v.generatedBy];
                      const isActive = selectedVersionId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => handleSelectVariant(v)}
                          className={`text-xs px-3 py-1.5 rounded-lg font-semibold transition-all flex items-center gap-1.5 ${
                            isActive
                              ? config?.activeColor ||
                                "bg-orange-600 text-white"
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
                          {typeof v.qualityScore === "number" && (
                            <span className="opacity-80 text-[10px]">
                              ({Math.round(v.qualityScore)})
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
              {/* Quality Score Breakdown */}
              {activeScore && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 dark:bg-slate-900/70 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      LinkedIn Readiness Score
                    </span>
                    <span
                      className={`font-bold ${
                        activeScore.totalScore >= 85
                          ? "text-emerald-600 dark:text-emerald-400"
                          : activeScore.totalScore >= 70
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {Math.round(activeScore.totalScore)} / 100
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <div>Hook: {activeScore.hookScore}/30</div>
                    <div>Mobile: {activeScore.readabilityScore}/25</div>
                    <div>Data: {activeScore.specificityScore}/25</div>
                    <div>CTA: {activeScore.ctaAndFormatScore}/20</div>
                  </div>
                  {activeScore.warnings?.length > 0 && (
                    <div className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{activeScore.warnings.join(" • ")}</span>
                    </div>
                  )}
                </div>
              )}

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
                    <Wand2 className="w-3 h-3 text-orange-600 dark:text-orange-400" />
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
                  className="flex-1 h-8 px-3 text-xs rounded-md border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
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
                      className="h-7 gap-1 text-xs bg-sky-600 hover:bg-sky-500 text-white"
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
                  Best: 900–1,950 characters with 3–5 hashtags
                </span>
                <span
                  className={`font-semibold ${
                    isTooLong
                      ? "text-rose-600 dark:text-rose-400"
                      : isOptimal
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {charCount} / 3000 chars
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span
                  className="text-xs text-slate-500 dark:text-slate-400"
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
                imageUrl={resolvedImageUrl || undefined}
                carouselPdfUrl={carouselPdfUrl || undefined}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
