"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import apiClient from "@/lib/api/api-client";
import {
  Search,
  ExternalLink,
  Calendar,
  Hash,
  Factory,
  Cpu,
  Wifi,
  Gauge,
  Award,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { toast } from "sonner";

const TOPIC_CONFIG: Record<
  string,
  {
    label: string;
    color: string;
    bg: string;
    border: string;
    icon: React.ElementType;
  }
> = {
  MANUFACTURING_IN_INDIA: {
    label: "Manufacturing in India",
    color: "text-orange-400",
    bg: "bg-orange-500/10",
    border: "border-orange-500/30",
    icon: Factory,
  },
  INDUSTRY_4_0: {
    label: "Industry 4.0",
    color: "text-sky-400",
    bg: "bg-sky-500/10",
    border: "border-sky-500/30",
    icon: Cpu,
  },
  IOT_IMPLEMENTATION: {
    label: "IoT Implementation",
    color: "text-cyan-400",
    bg: "bg-cyan-500/10",
    border: "border-cyan-500/30",
    icon: Wifi,
  },
  LEAN_MANUFACTURING: {
    label: "Lean Manufacturing",
    color: "text-emerald-400",
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/30",
    icon: Gauge,
  },
  SIX_SIGMA: {
    label: "Six Sigma",
    color: "text-violet-400",
    bg: "bg-violet-500/10",
    border: "border-violet-500/30",
    icon: Award,
  },
  BUILDING_LEADERS: {
    label: "Building Leaders",
    color: "text-amber-400",
    bg: "bg-amber-500/10",
    border: "border-amber-500/30",
    icon: Users,
  },
};

function TopicBadge({ topic }: { topic: string }) {
  const cfg = TOPIC_CONFIG[topic];
  if (!cfg) return <Badge variant="outline">{topic}</Badge>;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.color} ${cfg.border}`}
    >
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const normalized = (status || "").toUpperCase();
  const styles: Record<string, string> = {
    ANALYZED: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    DISCOVERED: "bg-blue-500/10 text-blue-400 border-blue-500/30",
    SKIPPED: "bg-zinc-800/80 text-zinc-400 border-zinc-700",
    CONTENT_GENERATED: "bg-purple-500/10 text-purple-400 border-purple-500/30",
    SEMANTIC_DUPLICATE: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  };
  const badgeClass =
    styles[normalized] || "bg-zinc-800 text-zinc-300 border-zinc-700";

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${badgeClass} whitespace-nowrap`}
    >
      {normalized}
    </span>
  );
}

export default function ArticlesPage() {
  const searchParams = useSearchParams();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTopic, setActiveTopic] = useState(
    searchParams.get("topic") || "ALL",
  );

  const fetchArticles = async (query?: string, topic?: string) => {
    try {
      setLoading(true);
      let url = "/articles?take=100";
      if (topic && topic !== "ALL") {
        url += `&topic=${encodeURIComponent(topic)}`;
      }
      if (query) {
        url = `/articles/search?q=${encodeURIComponent(query)}&take=100`;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = await apiClient.get(url);
      const items = res?.data?.items || res?.items || res?.data || res || [];
      setArticles(Array.isArray(items) ? items : []);
    } catch (error) {
      console.error("Failed to fetch articles", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchArticles(undefined, activeTopic);
  }, [activeTopic]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchArticles(searchQuery, activeTopic);
  };

  const handleSkip = async (id: string) => {
    try {
      await apiClient.post(`/articles/${id}/skip`);
      setArticles((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: "SKIPPED" } : a)),
      );
      toast.success("Article skipped.");
    } catch {
      toast.error("Failed to skip article.");
    }
  };

  const handleAnalyze = async (id: string) => {
    try {
      await apiClient.post(`/articles/${id}/analyze`);
      toast.success("Queued for AI analysis & LinkedIn generation.");
    } catch {
      toast.error("Failed to queue analysis.");
    }
  };

  const filtered = articles.filter((article) => {
    if (activeTopic === "ALL") return true;
    const category = article.topic || article.analysis?.eventCategory;
    return category === activeTopic;
  });

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-white">
          Article Inbox
        </h1>
        <p className="text-slate-400 mt-1 text-sm">
          Full-text manufacturing, Industry 4.0, IIoT, Lean, Six Sigma &amp;
          leadership signals.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-4 items-center">
        <div className="relative flex-1 max-w-2xl">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-500" />
          <Input
            type="search"
            placeholder="Search articles..."
            className="pl-8 bg-[#0c1b33] border-slate-800 text-white placeholder:text-slate-500"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <Button
          type="submit"
          className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
        >
          Search
        </Button>
        {searchQuery && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSearchQuery("");
              fetchArticles(undefined, activeTopic);
            }}
          >
            Clear
          </Button>
        )}
      </form>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTopic("ALL")}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
            activeTopic === "ALL"
              ? "bg-orange-600 text-white border-transparent shadow-sm"
              : "bg-transparent text-slate-400 border-slate-700 hover:border-slate-500 hover:text-slate-200"
          }`}
        >
          All Topics
        </button>
        {Object.entries(TOPIC_CONFIG).map(([key, cfg]) => {
          const Icon = cfg.icon;
          const isActive = activeTopic === key;
          return (
            <button
              key={key}
              onClick={() => setActiveTopic(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                isActive
                  ? `${cfg.bg} ${cfg.color} ${cfg.border}`
                  : "bg-transparent text-slate-400 border-slate-700 hover:border-slate-500 hover:text-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {cfg.label}
            </button>
          );
        })}
      </div>

      {!loading && (
        <p className="text-xs text-slate-400">
          Showing{" "}
          <span className="text-white font-semibold">{filtered.length}</span>{" "}
          articles
        </p>
      )}

      <div className="space-y-4">
        {loading ? (
          <p className="text-slate-400">Loading articles...</p>
        ) : filtered.length === 0 ? (
          <p className="text-slate-400">No articles found for this topic.</p>
        ) : (
          filtered.map((article) => (
            <div
              key={article.id}
              className="p-4 rounded-lg bg-[#0c1b33] border border-slate-800 hover:border-slate-700 flex flex-col md:flex-row gap-4 justify-between items-start transition-colors"
            >
              <div className="space-y-2 flex-1">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <Link
                    href={`/dashboard/articles/${article.id}`}
                    className="hover:underline flex-1"
                  >
                    <h3 className="font-semibold text-lg text-white leading-snug">
                      {article.title}
                    </h3>
                  </Link>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {(article.topic || article.analysis?.eventCategory) && (
                      <TopicBadge
                        topic={article.topic || article.analysis?.eventCategory}
                      />
                    )}
                    <StatusBadge status={article.status} />
                  </div>
                </div>

                <p className="text-slate-400 text-sm line-clamp-2">
                  {article.rawText?.substring(0, 220) ||
                    "No content available."}
                </p>

                <div className="flex items-center gap-4 text-xs text-slate-500 pt-2">
                  {article.source && (
                    <span className="flex items-center gap-1">
                      <Hash className="h-3 w-3" /> {article.source.name}
                    </span>
                  )}
                  {article.publishedAt && (
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {new Date(article.publishedAt).toLocaleDateString()}
                    </span>
                  )}
                  <a
                    href={article.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-orange-400 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Original Source
                  </a>
                </div>
              </div>

              <div className="flex md:flex-col gap-2 min-w-[130px] w-full md:w-auto">
                <Link
                  href={`/dashboard/articles/${article.id}`}
                  className="w-full"
                >
                  <Button
                    size="sm"
                    className="w-full bg-orange-600 hover:bg-orange-500 text-white font-medium border-0"
                  >
                    View Details
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 hover:text-white"
                  onClick={() => handleAnalyze(article.id)}
                >
                  Analyze Now
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full border-slate-800 bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200"
                  onClick={() => handleSkip(article.id)}
                >
                  Skip
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
