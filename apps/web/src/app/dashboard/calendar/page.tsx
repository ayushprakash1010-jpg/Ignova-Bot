"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  ArrowUpDown,
  Building2,
  CalendarIcon,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Trash,
  User,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { formatWhen, localDateKey, toLocalInputValue } from "@/lib/datetime";

type PostStatus = "QUEUED" | "PUBLISHED" | "FAILED" | "CANCELED";
type StatusFilter = "ALL" | "QUEUED" | "PUBLISHED" | "FAILED";

interface CalendarPost {
  id: string;
  draftId: string;
  status: PostStatus;
  scheduledFor: string;
  scheduleRationale?: string | null;
  publishedUrl?: string | null;
  errorMessage?: string | null;
  publishingChannel?: string | null;
  draft?: {
    targetPlatform?: string;
    // Only the version that publishes (or published).
    versions?: Array<{ content: string }>;
  } | null;
}

// Stored by the API when the user picked the time rather than the AI.
const MANUAL_RATIONALE = "User-selected manual time";

const CHANNELS: Record<string, { label: string; icon: typeof Building2 }> = {
  buffer: { label: "Company Page", icon: Building2 },
  personal: { label: "Personal profile", icon: User },
};

const STATUS_STYLES: Record<PostStatus, { label: string; className: string }> =
  {
    QUEUED: {
      label: "Queued",
      className: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    },
    PUBLISHED: {
      label: "Published",
      className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    },
    FAILED: {
      label: "Failed",
      className: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    },
    CANCELED: {
      label: "Canceled",
      className: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
    },
  };

/**
 * Where the reschedule picker starts: the post's time if it is still ahead,
 * else an hour from now (a failed post's time is in the past). Click-time
 * only, since it reads the clock.
 */
function rescheduleStart(scheduledFor: string): Date {
  const current = new Date(scheduledFor);
  const now = Date.now();
  return current.getTime() > now ? current : new Date(now + 60 * 60 * 1000);
}

function formatDay(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default function CalendarPage() {
  const [posts, setPosts] = useState<CalendarPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [newTime, setNewTime] = useState("");
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  // The post with a request in flight, so its buttons can't be double-clicked.
  const [busyId, setBusyId] = useState<string | null>(null);
  // Set after "Retry now" to fetch the outcome once the publish run is done.
  const [refreshSoon, setRefreshSoon] = useState(false);
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await apiClient.get("/schedule/calendar");
      const byDate = (res.data || res) as Record<string, CalendarPost[]>;
      setPosts(Object.values(byDate).flat());
      setLoadError(null);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Couldn't load the calendar."));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!refreshSoon) return;
    const timer = window.setTimeout(() => {
      setRefreshSoon(false);
      void load(false);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [refreshSoon, load]);

  const handleCancel = async (post: CalendarPost) => {
    if (
      !confirm(
        "Cancel this post? It won't be published, and the draft goes back to Approved so you can schedule it again.",
      )
    ) {
      return;
    }
    setBusyId(post.id);
    try {
      await apiClient.delete(`/schedule/${post.id}`);
      toast.success("Post canceled", {
        description: "The draft is back in Approved.",
      });
      if (reschedulingId === post.id) setReschedulingId(null);
      await load(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't cancel this post."));
    } finally {
      setBusyId(null);
    }
  };

  const startReschedule = (post: CalendarPost) => {
    setReschedulingId(post.id);
    setNewTime(toLocalInputValue(rescheduleStart(post.scheduledFor)));
    setRescheduleError(null);
  };

  const handleReschedule = async (post: CalendarPost) => {
    const when = new Date(newTime);
    if (!newTime || Number.isNaN(when.getTime())) {
      setRescheduleError("Pick a date and time.");
      return;
    }
    if (when.getTime() <= Date.now()) {
      setRescheduleError("Pick a time in the future.");
      return;
    }
    setBusyId(post.id);
    try {
      await apiClient.put(`/schedule/${post.id}`, {
        scheduledFor: when.toISOString(),
      });
      toast.success(
        post.status === "FAILED"
          ? `Back in the queue for ${formatWhen(when)}.`
          : `Rescheduled for ${formatWhen(when)}.`,
      );
      setReschedulingId(null);
      setNewTime("");
      await load(false);
    } catch (err) {
      setRescheduleError(
        getApiErrorMessage(err, "Couldn't reschedule this post."),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRetry = async (post: CalendarPost) => {
    setBusyId(post.id);
    try {
      await apiClient.post(`/schedule/${post.id}/retry`, {});
      toast.info("Publishing again now. The result shows here shortly.");
      await load(false);
      setRefreshSoon(true);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't retry this post."));
    } finally {
      setBusyId(null);
    }
  };

  const counts = {
    QUEUED: posts.filter((p) => p.status === "QUEUED").length,
    PUBLISHED: posts.filter((p) => p.status === "PUBLISHED").length,
    FAILED: posts.filter((p) => p.status === "FAILED").length,
  };

  // Group by the viewer's local day: the API groups by UTC day, which files
  // a post at 01:00 IST under the previous date.
  const visible =
    statusFilter === "ALL"
      ? posts
      : posts.filter((p) => p.status === statusFilter);
  const byDay = new Map<string, CalendarPost[]>();
  for (const post of visible) {
    const key = localDateKey(post.scheduledFor);
    byDay.set(key, [...(byDay.get(key) ?? []), post]);
  }
  const direction = sortOrder === "desc" ? -1 : 1;
  const days = [...byDay.keys()].sort((a, b) => direction * a.localeCompare(b));
  const byTime = (a: CalendarPost, b: CalendarPost) =>
    direction *
    (new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime());

  const filterButton = (
    value: StatusFilter,
    label: string,
    count: number,
    activeClass: string,
  ) => (
    <button
      type="button"
      onClick={() => setStatusFilter(value)}
      aria-pressed={statusFilter === value}
      className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
        statusFilter === value
          ? `${activeClass} text-white shadow-sm`
          : "text-zinc-400 hover:text-zinc-200"
      }`}
    >
      {label} ({count})
    </button>
  );

  return (
    <div className="flex-1 space-y-4 p-4 pt-6 md:p-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            Content Calendar
          </h2>
          <p className="text-muted-foreground mt-1">
            Queued, published and failed posts. Times are in your local time
            zone.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
            {filterButton("ALL", "All", posts.length, "bg-zinc-800")}
            {filterButton("QUEUED", "Queued", counts.QUEUED, "bg-blue-600")}
            {filterButton(
              "PUBLISHED",
              "Published",
              counts.PUBLISHED,
              "bg-emerald-600",
            )}
            {(counts.FAILED > 0 || statusFilter === "FAILED") &&
              filterButton("FAILED", "Failed", counts.FAILED, "bg-rose-600")}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setSortOrder(sortOrder === "desc" ? "asc" : "desc")}
            className="gap-1.5 text-xs border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white cursor-pointer h-8"
            title="Toggle chronological sorting"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-blue-400" />
            {sortOrder === "desc" ? "Latest First" : "Earliest First"}
          </Button>
        </div>
      </div>

      {counts.FAILED > 0 && statusFilter !== "FAILED" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-100"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {counts.FAILED === 1
              ? "1 post failed to publish."
              : `${counts.FAILED} posts failed to publish.`}{" "}
            Retry, reschedule or cancel them.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setStatusFilter("FAILED")}
            className="h-7 text-xs border-rose-500/40 bg-transparent text-rose-200 hover:bg-rose-500/20"
          >
            Show failed posts
          </Button>
        </div>
      )}

      {loading ? (
        <div className="py-8 flex items-center gap-2 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading calendar...
        </div>
      ) : loadError ? (
        <div className="py-8 border-2 border-dashed border-zinc-800 rounded-lg p-8 text-center flex flex-col items-center justify-center gap-3">
          <AlertTriangle className="h-8 w-8 text-rose-400" />
          <p className="text-muted-foreground">{loadError}</p>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      ) : posts.length === 0 ? (
        <div className="text-muted-foreground py-8 border-2 border-dashed border-zinc-800 rounded-lg p-8 text-center flex flex-col items-center justify-center">
          <CalendarIcon className="h-10 w-10 mb-4 text-muted-foreground/50" />
          <p>No posts scheduled yet.</p>
          <p className="text-sm">
            Approve and schedule drafts from the{" "}
            <Link href="/dashboard/content" className="underline">
              Content
            </Link>{" "}
            section.
          </p>
        </div>
      ) : days.length === 0 ? (
        <div className="text-muted-foreground py-8 border-2 border-dashed border-zinc-800 rounded-lg p-8 text-center flex flex-col items-center justify-center">
          <CalendarIcon className="h-10 w-10 mb-4 text-muted-foreground/50" />
          <p>No {statusFilter.toLowerCase()} posts in the calendar.</p>
          <Button
            variant="link"
            size="sm"
            onClick={() => setStatusFilter("ALL")}
            className="text-xs text-blue-400 mt-2 cursor-pointer"
          >
            Show All Posts
          </Button>
        </div>
      ) : (
        <div className="space-y-8 mt-6">
          {days.map((day) => {
            const dayPosts = [...(byDay.get(day) ?? [])].sort(byTime);
            return (
              <div key={day}>
                <h3 className="text-xl font-semibold mb-4 border-b border-zinc-800 pb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center">
                    <CalendarIcon className="w-5 h-5 mr-2 text-muted-foreground" />
                    {formatDay(day)}
                  </span>
                  <span className="text-xs font-normal text-zinc-500">
                    {dayPosts.length} {dayPosts.length === 1 ? "post" : "posts"}
                  </span>
                </h3>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {dayPosts.map((post) => {
                    const status = STATUS_STYLES[post.status];
                    const channel =
                      CHANNELS[post.publishingChannel ?? ""] ?? null;
                    const ChannelIcon = channel?.icon;
                    const busy = busyId === post.id;
                    const editable =
                      post.status === "QUEUED" || post.status === "FAILED";
                    const preview = post.draft?.versions?.[0]?.content?.trim();

                    return (
                      <Card
                        key={post.id}
                        className={
                          post.status === "FAILED"
                            ? "border-rose-500/50"
                            : undefined
                        }
                      >
                        <CardHeader className="pb-3">
                          <div className="flex justify-between items-start gap-2 mb-2">
                            <Badge
                              variant="outline"
                              className={status.className}
                            >
                              {status.label}
                            </Badge>
                            <div className="flex items-center gap-1">
                              <Badge
                                variant="outline"
                                className="gap-1 border-zinc-700 text-zinc-300"
                              >
                                {ChannelIcon && (
                                  <ChannelIcon className="w-3 h-3" />
                                )}
                                {channel?.label ??
                                  post.draft?.targetPlatform ??
                                  "LinkedIn"}
                              </Badge>
                              {editable && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="w-7 h-7 text-muted-foreground hover:text-blue-400"
                                    onClick={() => startReschedule(post)}
                                    disabled={busy}
                                    title="Reschedule"
                                    aria-label="Reschedule"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="w-7 h-7 text-muted-foreground hover:text-red-400"
                                    onClick={() => handleCancel(post)}
                                    disabled={busy}
                                    title="Cancel this post"
                                    aria-label="Cancel this post"
                                  >
                                    <Trash className="w-3.5 h-3.5" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                          <CardTitle className="text-sm font-medium leading-snug line-clamp-3">
                            {preview || "(No post text)"}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="flex items-center text-sm text-muted-foreground">
                            <Clock className="w-4 h-4 mr-2" />
                            {new Date(post.scheduledFor).toLocaleTimeString(
                              [],
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </div>

                          {post.status === "FAILED" && (
                            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100 space-y-2">
                              <p className="flex items-center gap-1.5 font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                Publishing failed
                              </p>
                              {post.errorMessage && (
                                <p className="break-words text-rose-200/90">
                                  {post.errorMessage}
                                </p>
                              )}
                              <Button
                                size="sm"
                                onClick={() => handleRetry(post)}
                                disabled={busy}
                                className="h-7 gap-1 bg-rose-600 hover:bg-rose-500 text-white"
                              >
                                {busy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3.5 h-3.5" />
                                )}
                                Retry now
                              </Button>
                            </div>
                          )}

                          {editable && reschedulingId === post.id && (
                            <div className="space-y-2.5 p-3.5 bg-zinc-900 rounded-lg border border-zinc-700">
                              <label
                                htmlFor={`reschedule-${post.id}`}
                                className="block text-xs font-semibold text-zinc-200"
                              >
                                New date &amp; time (your local time)
                              </label>
                              <input
                                id={`reschedule-${post.id}`}
                                type="datetime-local"
                                value={newTime}
                                onChange={(e) => {
                                  setNewTime(e.target.value);
                                  setRescheduleError(null);
                                }}
                                aria-invalid={!!rescheduleError}
                                className="w-full text-sm rounded-md border border-zinc-700 bg-zinc-950 text-white px-3 py-2 [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-blue-500"
                              />
                              {rescheduleError && (
                                <p
                                  role="alert"
                                  className="text-xs text-rose-300"
                                >
                                  {rescheduleError}
                                </p>
                              )}
                              <div className="flex gap-2 pt-1">
                                <Button
                                  size="sm"
                                  onClick={() => handleReschedule(post)}
                                  disabled={busy}
                                  className="flex-1 gap-1 bg-blue-600 hover:bg-blue-700 text-white font-medium"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  {post.status === "FAILED"
                                    ? "Queue again"
                                    : "Confirm"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setReschedulingId(null)}
                                  disabled={busy}
                                  className="flex-1 gap-1 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                                >
                                  <X className="w-3.5 h-3.5" /> Close
                                </Button>
                              </div>
                            </div>
                          )}

                          {post.scheduleRationale &&
                            post.scheduleRationale !== MANUAL_RATIONALE && (
                              <div className="bg-blue-500/10 border border-blue-500/30 p-3 rounded-lg text-xs text-blue-100 leading-relaxed">
                                <span className="font-bold block mb-1">
                                  Why this time
                                </span>
                                {post.scheduleRationale}
                              </div>
                            )}

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                            {post.status === "PUBLISHED" &&
                              post.publishedUrl && (
                                <a
                                  href={post.publishedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center text-blue-400 hover:underline"
                                >
                                  <ExternalLink className="w-4 h-4 mr-1.5" />
                                  View on LinkedIn
                                </a>
                              )}
                            <Link
                              href={`/dashboard/content/${post.draftId}`}
                              className="flex items-center text-blue-400 hover:underline"
                            >
                              <FileText className="w-4 h-4 mr-1.5" />
                              {editable ? "Edit draft" : "Open draft"}
                            </Link>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
