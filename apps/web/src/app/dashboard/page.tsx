"use client";

import { useQuery } from "@tanstack/react-query";
import apiClient from "@/lib/api/api-client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Activity,
  Calendar,
  FileText,
  CheckCircle,
  Brain,
  RefreshCw,
  Eye,
  ArrowRight,
  Factory,
  Cpu,
  Wifi,
  Gauge,
  Award,
  Users,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";
import { ElementType } from "react";
import { IGNOVA_BRAND } from "@ignova/shared-types";

interface StatCardProps {
  title: string;
  value: string | number;
  icon: ElementType;
  loading?: boolean;
}
const StatCard = ({ title, value, icon: Icon, loading }: StatCardProps) => (
  <Card className="bg-[#0c1b33] border-slate-800">
    <CardHeader className="flex flex-row items-center justify-between pb-2">
      <CardTitle className="text-sm font-medium text-slate-400">
        {title}
      </CardTitle>
      <Icon className="h-4 w-4 text-orange-400" />
    </CardHeader>
    <CardContent>
      {loading ? (
        <Skeleton className="h-8 w-20 bg-slate-800" />
      ) : (
        <div className="text-2xl font-bold text-white">{value}</div>
      )}
    </CardContent>
  </Card>
);

const TOPICS = [
  {
    key: "MANUFACTURING_IN_INDIA",
    label: "Mfg in India",
    color: "text-orange-400",
    bg: "bg-orange-500/10 border-orange-500/20",
    icon: Factory,
  },
  {
    key: "INDUSTRY_4_0",
    label: "Industry 4.0",
    color: "text-sky-400",
    bg: "bg-sky-500/10 border-sky-500/20",
    icon: Cpu,
  },
  {
    key: "IOT_IMPLEMENTATION",
    label: "IoT Impl.",
    color: "text-cyan-400",
    bg: "bg-cyan-500/10 border-cyan-500/20",
    icon: Wifi,
  },
  {
    key: "LEAN_MANUFACTURING",
    label: "Lean Mfg",
    color: "text-emerald-400",
    bg: "bg-emerald-500/10 border-emerald-500/20",
    icon: Gauge,
  },
  {
    key: "SIX_SIGMA",
    label: "Six Sigma",
    color: "text-violet-400",
    bg: "bg-violet-500/10 border-violet-500/20",
    icon: Award,
  },
  {
    key: "BUILDING_LEADERS",
    label: "Building Leaders",
    color: "text-amber-400",
    bg: "bg-amber-500/10 border-amber-500/20",
    icon: Users,
  },
];

/** GET /analytics/topic-coverage: where each pillar's posting stands. */
interface TopicCoverage {
  topic: string;
  lastPublishedAt: string | null;
  /** null: nothing published in the last 60 days. */
  daysSincePublished: number | null;
  nextQueuedAt: string | null;
  queued: number;
  awaitingReview: number;
  approved: number;
  /** Nothing published in the last week and nothing queued for the next. */
  needsAttention: boolean;
}

function lastPostLabel(days: number | null): string {
  if (days === null) return "No post in 60 days";
  if (days === 0) return "Last post today";
  if (days === 1) return "Last post yesterday";
  return `Last post ${days} days ago`;
}

export default function DashboardPage() {
  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ["dashboard", "overview"],
    queryFn: async () => {
      const res = await apiClient.get("/analytics/overview?period=7d");
      return res.data;
    },
  });

  const { data: coverage } = useQuery({
    queryKey: ["dashboard", "topic-coverage"],
    queryFn: async () => {
      const res = await apiClient.get("/analytics/topic-coverage");
      return res.data as TopicCoverage[];
    },
  });
  const coverageByTopic = new Map(
    (Array.isArray(coverage) ? coverage : []).map((c) => [c.topic, c]),
  );
  const pillarsNeedingPosts = TOPICS.filter(
    (t) => coverageByTopic.get(t.key)?.needsAttention,
  ).length;

  const { data: drafts, isLoading: loadingDrafts } = useQuery({
    queryKey: ["dashboard", "drafts"],
    queryFn: async () => {
      const res = await apiClient.get(
        "/content/drafts?status=APPROVED&limit=1",
      );
      return res.data;
    },
  });

  const { data: trends, isLoading: loadingTrends } = useQuery({
    queryKey: ["dashboard", "trends"],
    queryFn: async () => {
      const res = await apiClient.get("/trends?status=DETECTED&limit=1");
      return res.data;
    },
  });

  return (
    <div className="p-4 md:p-8 space-y-8 animate-in fade-in zoom-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-slate-400 mt-1">
            {IGNOVA_BRAND.name} — {IGNOVA_BRAND.subTagline}.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/dashboard/sources"
            className="inline-flex items-center justify-center rounded-md text-sm font-medium bg-orange-600 text-white h-10 px-4 py-2 hover:bg-orange-500 transition-colors"
          >
            <RefreshCw className="mr-2 h-4 w-4" /> Sources
          </Link>
          <Link
            href="/dashboard/content"
            className="inline-flex items-center justify-center rounded-md text-sm font-medium border border-slate-700 bg-[#0c1b33] text-white h-10 px-4 py-2 hover:bg-slate-800 transition-colors"
          >
            <Eye className="mr-2 h-4 w-4" /> Review Queue
          </Link>
          <Link
            href="/dashboard/calendar"
            className="inline-flex items-center justify-center rounded-md text-sm font-medium border border-slate-700 bg-[#0c1b33] text-white h-10 px-4 py-2 hover:bg-slate-800 transition-colors"
          >
            <Calendar className="mr-2 h-4 w-4" /> Calendar
          </Link>
        </div>
      </div>

      {overview?.postsFailed > 0 && (
        <Link
          href="/dashboard/calendar"
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100 hover:bg-rose-500/15 transition-colors"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {overview.postsFailed === 1
              ? "1 post failed to publish."
              : `${overview.postsFailed} posts failed to publish.`}{" "}
            Open the Calendar to retry or reschedule.
          </span>
          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Articles (7d)"
          value={overview?.totalArticles || 0}
          icon={FileText}
          loading={loadingOverview}
        />
        <StatCard
          title="Pending Review"
          value={overview?.pendingReview ?? 0}
          icon={CheckCircle}
          loading={loadingOverview}
        />
        <StatCard
          title="Queued to Publish"
          value={overview?.postsScheduled || 0}
          icon={Calendar}
          loading={loadingOverview}
        />
        <StatCard
          title="Active Sources"
          value={overview?.sourcesActive || 0}
          icon={Activity}
          loading={loadingOverview}
        />
      </div>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
          <div>
            <h2 className="text-lg font-semibold">6 Ignova Pillars Coverage</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Articles found in the last 7 days, and where each pillar&apos;s
              LinkedIn posting stands.
            </p>
          </div>
          {pillarsNeedingPosts > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {pillarsNeedingPosts === 1
                ? "1 pillar has"
                : `${pillarsNeedingPosts} pillars have`}{" "}
              no post in the last week and none queued.
            </p>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {TOPICS.map((t) => {
            const Icon = t.icon;
            const count = overview?.topicBreakdown?.[t.key] ?? "—";
            const posting = coverageByTopic.get(t.key);
            return (
              <Link
                key={t.key}
                href={`/dashboard/articles?topic=${t.key}`}
                className="block h-full"
              >
                <div
                  className={`h-full p-4 rounded-xl border ${t.bg} ${
                    posting?.needsAttention ? "ring-2 ring-amber-500/60" : ""
                  } hover:scale-[1.03] transition-transform cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-1 mb-2">
                    <Icon className={`w-5 h-5 ${t.color}`} />
                    {posting?.needsAttention && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300">
                        Needs a post
                      </span>
                    )}
                  </div>
                  <div className={`text-2xl font-bold ${t.color}`}>
                    {loadingOverview ? "—" : count}
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5 leading-tight">
                    {t.label}
                    <span className="text-slate-500"> · articles</span>
                  </div>
                  {posting && (
                    <div className="mt-3 pt-2 border-t border-white/10 space-y-0.5 text-[11px] text-slate-400 leading-snug">
                      <div>{lastPostLabel(posting.daysSincePublished)}</div>
                      <div>
                        {posting.queued} queued · {posting.awaitingReview} to
                        review
                      </div>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="flex flex-col bg-[#0c1b33] border-slate-800">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Brain className="mr-2 h-5 w-5 text-orange-500" />
              Latest Trend Detected
            </CardTitle>
            <CardDescription>
              Recently identified industrial &amp; operational pattern
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            {loadingTrends ? (
              <div className="space-y-2">
                <Skeleton className="h-6 w-3/4 bg-slate-800" />
                <Skeleton className="h-4 w-1/2 bg-slate-800" />
              </div>
            ) : trends && trends.length > 0 ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-semibold">{trends[0].name}</h3>
                  <div className="flex items-center space-x-2 mt-1">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-900/30 text-orange-400">
                      Score: {trends[0].score.toFixed(1)}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-900/30 text-emerald-400">
                      {trends[0].articleCount} Articles
                    </span>
                  </div>
                </div>
                <Link
                  href="/dashboard/trends"
                  className="text-sm text-orange-400 hover:text-orange-300 flex items-center"
                >
                  View full trend analysis{" "}
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Link>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-slate-500 text-sm">
                No active trends detected yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col bg-[#0c1b33] border-slate-800">
          <CardHeader>
            <CardTitle className="flex items-center">
              <CheckCircle className="mr-2 h-5 w-5 text-emerald-500" />
              Latest Approved Post
            </CardTitle>
            <CardDescription>Ready for publishing to LinkedIn</CardDescription>
          </CardHeader>
          <CardContent className="flex-1">
            {loadingDrafts ? (
              <Skeleton className="h-20 w-full bg-slate-800" />
            ) : drafts && drafts.length > 0 ? (
              <div className="space-y-4">
                <div className="p-4 bg-slate-900/60 rounded-lg border border-slate-800">
                  <p className="text-sm line-clamp-3 text-slate-300">
                    {drafts[0].versions[0]?.content ||
                      "No content preview available."}
                  </p>
                </div>
                <Link
                  href={`/dashboard/content/${drafts[0].id}`}
                  className="text-sm text-emerald-400 hover:text-emerald-300 flex items-center"
                >
                  Review or schedule post{" "}
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Link>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-slate-500 text-sm">
                No approved drafts currently.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
