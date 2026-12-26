"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { trendName } from "@/lib/labels";
import {
  QUEUE_STATUSES,
  QueueFilters,
  queueQuery,
  readQueueFilters,
} from "@/lib/queue-filters";
import { LoadError } from "@/components/load-error";
import { RejectDialog } from "@/components/reject-dialog";
import {
  IGNOVA_TOPICS,
  IGNOVA_TOPIC_KEYS,
  IgnovaTopicKey,
  readPostQuality,
  REJECT_REASONS,
  RejectReason,
  reviewScore,
} from "@ignova/shared-types";
import { scoreColor } from "@/components/post-quality-panel";
import {
  AlertTriangle,
  FileText,
  Clock,
  ArrowRight,
  Trash2,
  X,
  Zap,
  Building,
  Sparkles,
  Plus,
  Loader2,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";

function PostContentPreview({
  content,
  maxChars = 160,
}: {
  content: string;
  maxChars?: number;
}) {
  const truncated =
    content.length > maxChars ? content.slice(0, maxChars) + "…" : content;
  const parts = truncated.split(/(#\w+)/g);
  return (
    <span>
      {parts.map((part, i) =>
        part.startsWith("#") ? (
          <span
            key={i}
            className="text-[#0a66c2] dark:text-[#38bdf8] font-medium"
          >
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </span>
  );
}

interface DraftPreview {
  id: string;
  status: string;
  targetPlatform: string;
  sourceType?: string;
  topicKey?: IgnovaTopicKey;
  selectedVersionId?: string;
  carouselPdfUrl?: string;
  rejectReason?: RejectReason | null;
  rejectNote?: string | null;
  createdAt: string;
  article?: {
    title: string;
    imageUrl?: string;
    topic?: IgnovaTopicKey;
    source?: { name: string };
    analysis?: { impactScore?: number };
  };
  cluster?: {
    theme: string;
    articles?: Array<{ id: string; source?: { name: string } }>;
  };
  trend?: { name: string };
  topic?: { name: string };
  versions: Array<{
    id: string;
    content: string;
    generatedBy: string;
    /** Read it with `readPostQuality`: old versions hold another format. */
    scoreBreakdown?: unknown;
  }>;
}

/** The most the API returns at once. */
const MAX_DRAFTS = 200;

export default function ContentQueuePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isRejectingAll, setIsRejectingAll] = useState(false);
  const filters = readQueueFilters(useSearchParams());
  const setFilters = (change: Partial<QueueFilters>) =>
    window.history.replaceState(
      null,
      "",
      `/dashboard/content${queueQuery({ ...filters, ...change })}`,
    );
  const [rejectingId, setRejectingId] = useState<string | null>(null);

  // Custom Post Studio dialog state
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customTopic, setCustomTopic] =
    useState<IgnovaTopicKey>("LEAN_MANUFACTURING");
  const [customUrl, setCustomUrl] = useState("");
  const [customNotes, setCustomNotes] = useState("");
  const [isGeneratingCustom, setIsGeneratingCustom] = useState(false);

  let url = `/content/drafts?status=${filters.status}&take=${MAX_DRAFTS}`;
  if (filters.topic) url += `&topicKey=${filters.topic}`;
  const { data, isLoading, error, refetch } = useApiGet<DraftPreview[]>(url);
  const drafts = data ?? [];

  const removeFromList = (ids: Set<string>) =>
    queryClient.setQueryData<DraftPreview[]>([url], (old) =>
      old?.filter((draft) => !ids.has(draft.id)),
    );

  const shownDrafts = `${drafts.length} ${
    filters.topic ? `${IGNOVA_TOPICS[filters.topic].shortLabel} ` : ""
  }${drafts.length === 1 ? "draft" : "drafts"}`;

  const handleRejectAll = async () => {
    if (
      !confirm(
        `Reject the ${shownDrafts} shown here? You can still find them under Rejected.`,
      )
    )
      return;

    setIsRejectingAll(true);
    // Keep going past a draft the API refuses (e.g. one that is scheduled),
    // so one bad draft doesn't leave the rest unrejected.
    const rejected = new Set<string>();
    let firstError = "";
    for (const draft of drafts) {
      try {
        await apiClient.put(`/content/drafts/${draft.id}/status`, {
          status: "REJECTED",
        });
        rejected.add(draft.id);
      } catch (err) {
        if (!firstError) firstError = getApiErrorMessage(err, "Unknown error.");
      }
    }
    removeFromList(rejected);
    setIsRejectingAll(false);

    const failed = drafts.length - rejected.size;
    if (failed === 0) {
      toast.success(`Rejected ${rejected.size} drafts.`);
    } else {
      toast.error(
        `Rejected ${rejected.size} of ${drafts.length} drafts. ${failed} could not be rejected: ${firstError}`,
      );
    }
  };

  const handleGenerateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() && !customUrl.trim() && !customNotes.trim()) {
      toast.error("Enter a topic title, URL, or shop-floor notes.");
      return;
    }

    setIsGeneratingCustom(true);
    try {
      const res = await apiClient.post("/content/generate-custom", {
        title: customTitle.trim(),
        topicKey: customTopic,
        url: customUrl.trim() || undefined,
        notes: customNotes.trim() || undefined,
      });
      const created = res.data || res;
      toast.success("Your drafts are ready.");
      setIsCustomOpen(false);
      router.push(`/dashboard/content/${created.id}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to generate custom post."));
    } finally {
      setIsGeneratingCustom(false);
    }
  };

  return (
    <div className="flex-1 space-y-5 p-4 pt-6 md:p-8 md:pt-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Content Review Queue
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mt-1">
            Review, score, rewrite, and schedule IGNOVA CONSULTING LinkedIn
            posts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Dialog open={isCustomOpen} onOpenChange={setIsCustomOpen}>
            <DialogTrigger
              render={
                <Button className="bg-orange-700 hover:bg-orange-800 text-white font-semibold gap-2" />
              }
            >
              <Plus className="h-4 w-4" /> Custom Post Studio
            </DialogTrigger>
            <DialogContent className="sm:max-w-[540px] bg-white border-slate-200 text-slate-900 dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white">
              <form onSubmit={handleGenerateCustom} className="space-y-4">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-orange-700 dark:text-orange-400" />
                    Generate Custom Ignova LinkedIn Post
                  </DialogTitle>
                  <DialogDescription className="text-slate-600 dark:text-slate-400">
                    Paste a link, a case or an idea. You get up to three posts
                    in different formats, written from what you give here and
                    reviewed by AI.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                  <div>
                    <Label className="text-xs text-slate-700 dark:text-slate-300">
                      Topic / Headline
                    </Label>
                    <Input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="e.g. What a tool-change board does for changeover time"
                      className="mt-1 bg-white border-slate-300 text-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-white"
                    />
                  </div>

                  <div>
                    <Label className="text-xs text-slate-700 dark:text-slate-300">
                      Ignova Pillar
                    </Label>
                    <Select
                      value={customTopic}
                      onValueChange={(v) => setCustomTopic(v as IgnovaTopicKey)}
                    >
                      <SelectTrigger className="mt-1 bg-white border-slate-300 text-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-white">
                        <SelectValue>
                          {IGNOVA_TOPICS[customTopic].label}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="bg-white border-slate-200 text-slate-900 dark:bg-[#0c1b33] dark:border-slate-700 dark:text-white">
                        {IGNOVA_TOPIC_KEYS.map((key) => (
                          <SelectItem key={key} value={key}>
                            {IGNOVA_TOPICS[key].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs text-slate-700 dark:text-slate-300">
                      Reference Article URL (Optional)
                    </Label>
                    <Input
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder="https://..."
                      className="mt-1 bg-white border-slate-300 text-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-white"
                    />
                  </div>

                  <div>
                    <Label className="text-xs text-slate-700 dark:text-slate-300">
                      Shop-Floor Context / Plant Numbers (Optional)
                    </Label>
                    <textarea
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      rows={4}
                      placeholder="Add real figures and what happened. The posts use only numbers found here or in the article."
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsCustomOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isGeneratingCustom}
                    className="bg-orange-700 hover:bg-orange-800 text-white gap-2"
                  >
                    {isGeneratingCustom && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    {isGeneratingCustom ? "Writing..." : "Generate Drafts"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>

          {drafts.length > 0 && filters.status === "DRAFT" && (
            <>
              <div className="flex items-center gap-2 bg-orange-50 border border-orange-200 dark:bg-orange-500/10 dark:border-orange-500/30 rounded-lg px-4 py-2">
                <Clock className="h-4 w-4 text-orange-700 dark:text-orange-400" />
                <span className="text-sm font-semibold text-orange-700 dark:text-orange-300">
                  {drafts.length}
                  {drafts.length === MAX_DRAFTS && "+"} pending
                </span>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleRejectAll}
                disabled={isRejectingAll}
                className="flex items-center gap-2"
              >
                {isRejectingAll ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                Reject these {drafts.length}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 6-Topic Filter Bar */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setFilters({ topic: null })}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
            filters.topic === null
              ? "bg-orange-700 text-white border-transparent shadow-xs"
              : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-transparent dark:text-slate-400 dark:border-slate-700 dark:hover:text-white"
          }`}
        >
          All Pillars
        </button>
        {IGNOVA_TOPIC_KEYS.map((key) => (
          <button
            key={key}
            onClick={() => setFilters({ topic: key })}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
              filters.topic === key
                ? "bg-orange-50 text-orange-700 border-orange-300 dark:bg-slate-800 dark:text-orange-400 dark:border-orange-500/40"
                : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-transparent dark:text-slate-400 dark:border-slate-700 dark:hover:text-white"
            }`}
          >
            {IGNOVA_TOPICS[key].shortLabel}
          </button>
        ))}
      </div>

      <Tabs
        value={filters.status}
        onValueChange={(status) => setFilters({ status })}
        className="space-y-4"
      >
        <TabsList>
          {Object.entries(QUEUE_STATUSES).map(([status, label]) => (
            <TabsTrigger key={status} value={status}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value={filters.status} className="space-y-4">
          {isLoading ? (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card
                  key={i}
                  className="bg-white border-slate-200 dark:bg-[#0c1b33] dark:border-slate-800"
                >
                  <CardHeader className="pb-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-3 w-1/3 mt-1" />
                  </CardHeader>
                  <CardContent>
                    <Skeleton className="h-3 w-full mb-2" />
                    <Skeleton className="h-3 w-2/3" />
                  </CardContent>
                  <CardFooter>
                    <Skeleton className="h-9 w-full" />
                  </CardFooter>
                </Card>
              ))}
            </div>
          ) : !data ? (
            <LoadError
              message={getApiErrorMessage(error, "Couldn't load the drafts.")}
              onRetry={refetch}
            />
          ) : drafts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <FileText className="h-12 w-12 text-slate-400 dark:text-slate-500 mb-4 opacity-50" />
              <p className="text-lg font-medium text-slate-700 dark:text-slate-400">
                No drafts in this queue
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Trigger a crawl, run playbooks, or use Custom Post Studio above.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {drafts.map((draft) => {
                const chosenVersion =
                  draft.versions.find(
                    (v) => v.id === draft.selectedVersionId,
                  ) || draft.versions[0];
                const quality = readPostQuality(chosenVersion?.scoreBreakdown);
                const score = quality?.review && reviewScore(quality.review);
                const fixCount =
                  quality?.issues.filter((issue) => issue.level === "fix")
                    .length ?? 0;
                const topicKey =
                  draft.topicKey || draft.article?.topic || undefined;
                const topicLabel = topicKey
                  ? IGNOVA_TOPICS[topicKey]?.shortLabel
                  : undefined;

                const sourceName =
                  draft.article?.source?.name ||
                  (draft.sourceType === "PLAYBOOK"
                    ? "Ignova Playbook"
                    : draft.sourceType === "CUSTOM"
                      ? "Custom Studio"
                      : draft.cluster?.articles
                        ? draft.cluster.articles
                            .map((a) => a.source?.name)
                            .filter(Boolean)
                            .join(", ")
                        : draft.trend
                          ? "Macro Trend"
                          : "Ignova Intelligence");
                const impactScore = draft.article?.analysis?.impactScore;

                return (
                  <Card
                    key={draft.id}
                    className="flex flex-col bg-white border border-slate-200 hover:border-slate-300 shadow-xs hover:shadow-md dark:bg-[#0c1b33] dark:border-slate-800 dark:hover:border-slate-700 dark:shadow-none transition-all duration-200"
                  >
                    <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                      <CardTitle className="text-sm font-semibold leading-snug line-clamp-2 pr-2 flex-1 text-slate-900 dark:text-white">
                        {draft.article?.title ||
                          draft.topic?.name ||
                          draft.cluster?.theme ||
                          (draft.trend && trendName(draft.trend.name)) ||
                          "Ignova LinkedIn Draft"}
                      </CardTitle>
                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        {fixCount > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30"
                            title="Problems to fix before publishing"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {fixCount} to fix
                          </span>
                        )}
                        {score && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900 ${scoreColor(score)}`}
                            title="AI review: a second opinion, not a measurement"
                          >
                            AI {score}
                          </span>
                        )}
                        {filters.status === "DRAFT" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="w-6 h-6 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:text-red-400 dark:hover:bg-red-500/10"
                            onClick={() => setRejectingId(draft.id)}
                            aria-label="Reject draft"
                            title="Reject draft"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="flex-1 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 min-w-0">
                          <Building className="w-3 h-3 shrink-0" />
                          <span className="truncate">{sourceName}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {topicLabel && (
                            <Badge
                              variant="outline"
                              className="text-[10px] border-orange-200 text-orange-700 bg-orange-50 dark:border-orange-500/30 dark:text-orange-300 dark:bg-orange-500/10"
                            >
                              {topicLabel}
                            </Badge>
                          )}
                          {draft.carouselPdfUrl && (
                            <Badge
                              variant="outline"
                              className="text-[10px] border-sky-200 text-sky-700 bg-sky-50 dark:border-sky-500/30 dark:text-sky-300 dark:bg-sky-500/10"
                            >
                              <BookOpen className="w-2.5 h-2.5 mr-1" />
                              PDF
                            </Badge>
                          )}
                          {impactScore && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20">
                              <Zap className="w-3 h-3" />
                              {impactScore}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-4">
                        <PostContentPreview
                          content={
                            chosenVersion?.content || "No content generated"
                          }
                        />
                      </div>

                      {draft.rejectReason && (
                        <p className="text-xs text-rose-700 dark:text-rose-300">
                          Rejected: {REJECT_REASONS[draft.rejectReason]}
                          {draft.rejectNote && `. ${draft.rejectNote}`}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                        <Clock className="w-3 h-3" />
                        <span>
                          {new Date(draft.createdAt).toLocaleDateString(
                            "en-IN",
                            {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            },
                          )}
                        </span>
                        {chosenVersion?.generatedBy && (
                          <span className="ml-auto text-[11px] text-slate-600 dark:text-slate-400">
                            {chosenVersion.generatedBy === "USER"
                              ? "Your edit"
                              : chosenVersion.generatedBy}
                          </span>
                        )}
                      </div>
                    </CardContent>

                    <CardFooter>
                      <Link
                        href={`/dashboard/content/${draft.id}${queueQuery(filters)}`}
                        className="w-full"
                      >
                        <Button
                          className="w-full group border-slate-200 bg-slate-50 hover:bg-orange-700 text-slate-800 hover:text-white dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-orange-700 dark:text-slate-100 dark:hover:text-white font-medium transition-colors"
                          variant="outline"
                        >
                          Review in Studio
                          <ArrowRight className="ml-2 h-3 w-3 group-hover:translate-x-1 transition-transform" />
                        </Button>
                      </Link>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <RejectDialog
        draftId={rejectingId}
        onClose={() => setRejectingId(null)}
        onRejected={(id) => {
          setRejectingId(null);
          removeFromList(new Set([id]));
          toast.success("Draft rejected.");
        }}
      />
    </div>
  );
}
