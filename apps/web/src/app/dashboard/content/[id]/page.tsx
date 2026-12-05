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
}

const ARCHETYPE_CONFIG: Record<
  string,
  { label: string; icon: string; activeColor: string }
> = {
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
              <Icon className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {key}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {items.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border bg-slate-900 text-slate-200 border-slate-700"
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
      className="h-8 gap-1.5 text-xs border-slate-700 bg-slate-800 text-slate-200 hover:text-white hover:bg-slate-700"
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-400" />
      ) : (
        <Copy className="w-3.5 h-3.5" />
      )}
      {copied ? "Copied" : "Copy Content"}
    </Button>
  );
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
  >("personal");
  const [isBufferConfigured, setIsBufferConfigured] = useState(false);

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
        setDraft(data);
        if (data.versions && data.versions.length > 0) {
          const initial =
            data.versions.find((v) => v.id === data.selectedVersionId) ||
            data.versions[0];
          setSelectedVersionId(initial.id);
          setEditedText(initial.content);
          setBaselineText(initial.content);
          setActiveScore(initial.scoreBreakdown || null);
        }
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
        setIsBufferConfigured(res.data.isBufferConfigured === true);
      } catch {}
    }
    fetchDraft();
    fetchSettings();
  }, [id]);

  const resolvedImageUrl = customImageUrl || draft?.article?.imageUrl || null;
  const resolvedTitle =
    draft?.article?.title ||
    draft?.topic?.name ||
    draft?.cluster?.theme ||
    "Ignova Operational Intelligence";
  const resolvedTopicKey: IgnovaTopicKey =
    draft?.topicKey || draft?.article?.topic || "MANUFACTURING_IN_INDIA";

  const handleSelectVariant = async (v: Version) => {
    setSelectedVersionId(v.id);
    setEditedText(v.content);
    setBaselineText(v.content);
    setActiveScore(v.scoreBreakdown || null);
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

  const handleApprove = async () => {
    if (!draft) return;
    try {
      setScheduleState("approving");
      // If edited from the selected variant baseline, capture feedback + save new version (which locks selectedVersionId)
      if (baselineText.trim() !== editedText.trim()) {
        await apiClient.post(`/content/drafts/${id}/feedback`, {
          originalText: baselineText,
          editedText,
        });
        const vRes = await apiClient.post(`/content/drafts/${id}/versions`, {
          content: editedText,
          generatedBy: "USER",
        });
        const updatedDraft = vRes.data || vRes;
        if (updatedDraft?.selectedVersionId) {
          setSelectedVersionId(updatedDraft.selectedVersionId);
        }
      } else if (selectedVersionId) {
        await apiClient.put(`/content/drafts/${id}/select-version`, {
          versionId: selectedVersionId,
        });
      }

      await apiClient.put(`/content/drafts/${id}/status`, {
        status: "APPROVED",
      });

      setScheduleState("recommending");
      try {
        const recRes = await apiClient.get(`/schedule/recommendation/${id}`);
        setRecommendation(recRes.data || recRes);
        setScheduleState("ready");
      } catch {
        toast.error(
          "Approved! Failed to load AI schedule slot; schedule manually in Calendar.",
        );
        setScheduleState("idle");
      }
    } catch (err) {
      console.error(err);
      setScheduleState("idle");
      toast.error("Failed to approve draft.");
    }
  };

  const handleConfirmSchedule = async () => {
    try {
      await apiClient.post(`/schedule`, {
        draftId: id,
        scheduledFor: recommendation?.slot,
        publishingChannel,
        mediaType: carouselPdfUrl
          ? "CAROUSEL_PDF"
          : resolvedImageUrl
            ? "IMAGE"
            : "NONE",
      });
      toast.success("Post scheduled successfully!");
      router.push("/dashboard/calendar");
    } catch {
      toast.error("Failed to schedule post.");
    }
  };

  const handleReject = async () => {
    try {
      await apiClient.put(`/content/drafts/${id}/status`, {
        status: "REJECTED",
      });
      toast.info("Draft rejected");
      router.push("/dashboard/content");
    } catch {
      toast.error("Failed to reject draft.");
    }
  };

  if (loading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-10 w-64 bg-slate-800" />
        <Skeleton className="h-96 w-full bg-slate-800 rounded-xl" />
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="p-12 text-center">
        <p className="text-slate-400 text-lg">Draft not found.</p>
        <Link
          href="/dashboard/content"
          className="inline-flex items-center gap-2 mt-4 text-orange-400 hover:underline text-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Return to Review Queue
        </Link>
      </div>
    );
  }

  const charCount = editedText.length;
  const isTooLong = charCount > 3000;
  const isOptimal = charCount >= 900 && charCount <= 1950;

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
      <div className="border-b border-slate-800 bg-[#061124]/90 backdrop-blur-md px-8 py-4 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href="/dashboard/content"
            className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Review Queue</span>
          </Link>
          <span className="text-slate-700">|</span>
          <Badge className="bg-orange-500/15 text-orange-300 border-orange-500/30 shrink-0">
            {IGNOVA_TOPICS[resolvedTopicKey]?.shortLabel}
          </Badge>
          <span className="text-sm font-medium text-slate-200 truncate">
            {resolvedTitle}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Button
            variant="outline"
            onClick={handleReject}
            disabled={scheduleState !== "idle"}
            className="border-red-500/30 text-red-400 hover:bg-red-500/10 hover:text-red-300"
          >
            Reject
          </Button>
          <Button
            onClick={handleApprove}
            disabled={isTooLong || scheduleState !== "idle"}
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
                <span>Approve &amp; Schedule</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 2-COLUMN SPLIT */}
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* LEFT: Source Intelligence & Visual/Carousel Studio */}
        <div className="lg:w-1/2 p-8 space-y-6 border-b lg:border-b-0 lg:border-r border-slate-800">
          <Card className="bg-[#0c1b33] border-slate-800 text-white">
            <CardHeader className="pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <Badge className="bg-[#0a66c2] text-white">
                  {draft.targetPlatform}
                </Badge>
                {draft.sourceType && (
                  <Badge
                    variant="outline"
                    className="border-slate-700 text-slate-300"
                  >
                    {draft.sourceType}
                  </Badge>
                )}
                {draft.article?.analysis?.impactScore && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    <Zap className="w-3 h-3 mr-1" /> Impact:{" "}
                    {draft.article.analysis.impactScore}
                  </span>
                )}
              </div>
              <CardTitle className="text-xl font-bold leading-snug text-white">
                {resolvedTitle}
              </CardTitle>
            </CardHeader>
            {draft.article?.externalUrl && (
              <CardContent className="pt-3 pb-3 bg-slate-900/50 flex items-center justify-between text-xs text-slate-400">
                <span className="truncate max-w-[340px]">
                  {draft.article.externalUrl}
                </span>
                <a
                  href={draft.article.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-orange-400 hover:underline shrink-0"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
              </CardContent>
            )}
          </Card>

          {/* Visuals & Carousel Studio */}
          <Card className="bg-[#0c1b33] border-slate-800 text-white overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-800">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-orange-400" />
                  Ignova Visual &amp; Carousel Studio
                </CardTitle>
                {carouselPdfUrl && (
                  <a
                    href={carouselPdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-400 hover:underline"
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
                    className="w-full max-h-80 object-contain bg-[#061124]"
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
                <div className="h-36 flex items-center justify-center bg-slate-900/60 text-slate-400 text-sm">
                  Auto-generated Ignova cover will be used
                </div>
              )}

              <div className="p-4 border-t border-slate-800 space-y-2.5">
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
                    className="h-8 gap-1.5 text-xs border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  >
                    {isGeneratingAi ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-orange-400" />
                    )}
                    Topic Stock Visual
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleShuffleImage}
                    disabled={isShufflingImage}
                    className="h-8 gap-1.5 text-xs border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-sky-400" />
                    Shuffle Branded Cover
                  </Button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenChatGptWithPrompt}
                  className="w-full h-8 gap-1.5 text-xs border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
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
                    className="h-8 gap-1.5 text-xs border-slate-700 bg-slate-900 text-slate-300 flex-1"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isUploadingImage ? "Uploading..." : "Upload Image"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowUrlInput(!showUrlInput)}
                    className="h-8 gap-1.5 text-xs border-slate-700 bg-slate-900 text-slate-300 flex-1"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Paste URL
                  </Button>
                  {customImageUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleResetImage}
                      className="h-8 gap-1 text-xs border-slate-700 bg-slate-900 text-slate-300"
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
                      className="flex-1 h-8 px-3 text-xs border border-slate-700 bg-slate-900 rounded-md text-white"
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
          <Card className="bg-[#0c1b33] border-slate-800 text-white">
            <CardHeader className="pb-3 border-b border-slate-800">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-orange-400" />
                Context &amp; Operational Takeaways
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-sm leading-relaxed text-slate-300 whitespace-pre-line">
                {draft.article?.analysis?.summary ||
                  draft.cluster?.synthesisText ||
                  draft.topic?.name ||
                  "Playbook generated from Ignova Consulting framework matrix."}
              </p>
            </CardContent>
          </Card>

          <Card className="bg-[#0c1b33] border-slate-800 text-white">
            <CardHeader className="pb-3 border-b border-slate-800">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Tag className="w-4 h-4 text-sky-400" />
                Extracted Entities &amp; Metrics
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <EntityChips entities={entities} />
            </CardContent>
          </Card>
        </div>

        {/* RIGHT: Quality Scorer, Rewrite Studio, Editor & LinkedIn Preview */}
        <div className="lg:w-1/2 p-8 space-y-6">
          {scheduleState === "ready" && recommendation && (
            <Card className="bg-[#0c1b33] border-2 border-orange-500/60 text-white shadow-lg">
              <CardHeader className="pb-3 border-b border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-bold">
                      AI Schedule Recommendation
                    </CardTitle>
                    <p className="text-xs text-slate-400">
                      Optimized for Indian Plant Heads &amp; CXO hours (IST)
                    </p>
                  </div>
                  <Badge className="bg-orange-500/20 text-orange-300 border-orange-500/30">
                    Recommended Slot
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div className="bg-slate-900/70 border border-slate-700 rounded-lg p-3.5">
                  <div className="text-xs font-semibold text-orange-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Publishing Window
                  </div>
                  <div className="text-base font-bold text-white">
                    {new Date(recommendation.slot).toLocaleString(undefined, {
                      weekday: "long",
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {recommendation.rationale}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Publishing Destination
                  </Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPublishingChannel("personal")}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-semibold transition-all ${
                        publishingChannel === "personal"
                          ? "bg-[#0a66c2] text-white border-[#0a66c2]"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      <User className="w-4 h-4" /> Personal Profile
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isBufferConfigured && setPublishingChannel("buffer")
                      }
                      disabled={!isBufferConfigured}
                      className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-sm font-semibold transition-all ${
                        publishingChannel === "buffer"
                          ? "bg-orange-600 text-white border-orange-600"
                          : isBufferConfigured
                            ? "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                            : "bg-slate-900/40 border-slate-800 text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <Building2 className="w-4 h-4" /> IGNOVA Company Page
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-2 border-t border-slate-800">
                  <Button
                    onClick={handleConfirmSchedule}
                    className="flex-1 bg-orange-600 hover:bg-orange-500 text-white font-semibold"
                  >
                    Confirm &amp; Queue Post
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => router.push("/dashboard/calendar")}
                    className="border-slate-700 text-slate-300"
                  >
                    View Calendar
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Post Editor Card */}
          <Card className="bg-[#0c1b33] border-slate-800 text-white overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold">
                    Post Content &amp; AI Rewrite Studio
                  </CardTitle>
                  <p className="text-xs text-slate-400">
                    Select an archetype, refine copy, and review readiness score
                  </p>
                </div>
                <CopyButton text={editedText} />
              </div>

              {draft.versions && draft.versions.length > 0 && (
                <div className="flex items-center gap-2 mt-3 pt-2 border-t border-slate-800 flex-wrap">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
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
                              : "bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-700"
                          }`}
                        >
                          <span>{config?.icon || "📝"}</span>
                          <span>
                            {config?.label ||
                              `v${v.versionNumber} (${v.generatedBy})`}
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
                <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">
                      LinkedIn Readiness Score
                    </span>
                    <span
                      className={`font-bold ${
                        activeScore.totalScore >= 85
                          ? "text-emerald-400"
                          : activeScore.totalScore >= 70
                            ? "text-amber-400"
                            : "text-rose-400"
                      }`}
                    >
                      {Math.round(activeScore.totalScore)} / 100
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-[11px] text-slate-400">
                    <div>Hook: {activeScore.hookScore}/30</div>
                    <div>Mobile: {activeScore.readabilityScore}/25</div>
                    <div>Data: {activeScore.specificityScore}/25</div>
                    <div>CTA: {activeScore.ctaAndFormatScore}/20</div>
                  </div>
                  {activeScore.warnings?.length > 0 && (
                    <div className="flex items-start gap-1.5 text-[11px] text-amber-300 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{activeScore.warnings.join(" • ")}</span>
                    </div>
                  )}
                </div>
              )}

              {/* 1-Click AI Rewrite Toolbar */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "sharpen-hook", label: "Sharpen 210c Hook" },
                  { id: "concise-mobile", label: "Tighten for Mobile" },
                  { id: "add-india-case", label: "Add India Plant Context" },
                  { id: "convert-playbook", label: "Format as Playbook" },
                ].map((btn) => (
                  <Button
                    key={btn.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isRewriting}
                    onClick={() => handleRewrite(btn.id as any)}
                    className="h-7 text-[11px] gap-1 border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-orange-300"
                  >
                    <Wand2 className="w-3 h-3 text-orange-400" />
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
                  className="flex-1 h-8 px-3 text-xs rounded-md border border-slate-700 bg-slate-900 text-white placeholder:text-slate-500"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={isRewriting || !customInstruction.trim()}
                  onClick={() => handleRewrite("custom")}
                  className="h-8 text-xs bg-slate-800 hover:bg-slate-700 text-white"
                >
                  {isRewriting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    "Apply"
                  )}
                </Button>
              </div>

              <textarea
                id="editor"
                value={editedText}
                onChange={(e) => setEditedText(e.target.value)}
                className="w-full min-h-[340px] p-4 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-sans text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-orange-500 resize-y"
                placeholder="Compose or edit your LinkedIn post here..."
              />

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400">
                  Sweet spot: 1,100–1,750 chars with 3–5 hashtags
                </span>
                <span
                  className={`font-semibold ${
                    isTooLong
                      ? "text-rose-400"
                      : isOptimal
                        ? "text-emerald-400"
                        : "text-amber-400"
                  }`}
                >
                  {charCount} / 3000 chars
                </span>
              </div>
            </CardContent>
          </Card>

          {/* LinkedIn Live Preview */}
          <Card className="bg-[#0c1b33] border-slate-800 text-white overflow-hidden">
            <CardHeader className="pb-3 border-b border-slate-800 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-[#0a66c2] text-white flex items-center justify-center text-xs font-bold">
                    in
                  </span>
                  LinkedIn Live Preview
                </CardTitle>
                <p className="text-xs text-slate-400">
                  Real-time feed card + 210-char mobile fold indicator
                </p>
              </div>
              <Badge
                variant="outline"
                className="text-xs text-slate-300 border-slate-700"
              >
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
