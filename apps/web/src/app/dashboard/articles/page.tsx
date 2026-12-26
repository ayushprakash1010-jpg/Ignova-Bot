"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { articleStatusLabel } from "@/lib/labels";
import { LoadError } from "@/components/load-error";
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
    color: "text-orange-700 dark:text-orange-400",
    bg: "bg-orange-50 dark:bg-orange-500/10",
    border: "border-orange-200 dark:border-orange-500/30",
    icon: Factory,
  },
  INDUSTRY_4_0: {
    label: "Industry 4.0",
    color: "text-sky-700 dark:text-sky-400",
    bg: "bg-sky-50 dark:bg-sky-500/10",
    border: "border-sky-200 dark:border-sky-500/30",
    icon: Cpu,
  },
  IOT_IMPLEMENTATION: {
    label: "IoT Implementation",
    color: "text-cyan-700 dark:text-cyan-400",
    bg: "bg-cyan-50 dark:bg-cyan-500/10",
    border: "border-cyan-200 dark:border-cyan-500/30",
    icon: Wifi,
  },
  LEAN_MANUFACTURING: {
    label: "Lean Manufacturing",
    color: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-50 dark:bg-emerald-500/10",
    border: "border-emerald-200 dark:border-emerald-500/30",
    icon: Gauge,
  },
  SIX_SIGMA: {
    label: "Six Sigma",
    color: "text-violet-700 dark:text-violet-400",
    bg: "bg-violet-50 dark:bg-violet-500/10",
    border: "border-violet-200 dark:border-violet-500/30",
    icon: Award,
  },
  BUILDING_LEADERS: {
    label: "Building Leaders",
    color: "text-amber-700 dark:text-amber-400",
    bg: "bg-amber-50 dark:bg-amber-500/10",
    border: "border-amber-200 dark:border-amber-500/30",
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
    ANALYZED:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30",
    DISCOVERED:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/30",
    SKIPPED:
      "bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800/80 dark:text-zinc-400 dark:border-zinc-700",
    CONTENT_GENERATED:
      "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/30",
    SEMANTIC_DUPLICATE:
      "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30",
  };
  const badgeClass =
    styles[normalized] ||
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700";

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${badgeClass} whitespace-nowrap`}
    >
      {articleStatusLabel(normalized)}
    </span>
  );
}

interface ArticleRow {
  id: string;
  title: string;
  status: string;
  topic?: string | null;
  rawText?: string | null;
  externalUrl: string;
  publishedAt?: string | null;
  source?: { name: string } | null;
  analysis?: { eventCategory?: string } | null;
}

/** The list comes with a total, search results come as they are. */
type ArticlesAnswer = ArticleRow[] | { items: ArticleRow[]; total: number };

const rowsOf = (answer: ArticlesAnswer) =>
  Array.isArray(answer) ? answer : answer.items;

export default function ArticlesPage() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [searchText, setSearchText] = useState("");
  // The search that is showing, set when the form is sent.
  const [query, setQuery] = useState("");
  const [activeTopic, setActiveTopic] = useState(
    searchParams.get("topic") || "ALL",
  );

  let url = "/articles?take=100";
  if (query) {
    url = `/articles/search?q=${encodeURIComponent(query)}&take=100`;
  } else if (activeTopic !== "ALL") {
    url += `&topic=${encodeURIComponent(activeTopic)}`;
  }
  const { data, isLoading, error, refetch } = useApiGet<ArticlesAnswer>(url);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setQuery(searchText.trim());
  };

  const handleSkip = async (id: string) => {
    try {
      await apiClient.post(`/articles/${id}/skip`);
      const skip = (rows: ArticleRow[]) =>
        rows.map((row) =>
          row.id === id ? { ...row, status: "SKIPPED" } : row,
        );
      queryClient.setQueryData<ArticlesAnswer>(
        [url],
        (old) =>
          old &&
          (Array.isArray(old) ? skip(old) : { ...old, items: skip(old.items) }),
      );
      toast.success("Article skipped.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't skip the article."));
    }
  };

  const handleAnalyze = async (id: string) => {
    try {
      await apiClient.post(`/articles/${id}/analyze`);
      toast.success(
        "In the queue for analysis. A strong article also gets a draft.",
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't queue the analysis."));
    }
  };

  const filtered = (data ? rowsOf(data) : []).filter((article) => {
    if (activeTopic === "ALL") return true;
    const category = article.topic || article.analysis?.eventCategory;
    return category === activeTopic;
  });
  const total = data && !Array.isArray(data) ? data.total : undefined;

  return (
    <div className="p-4 space-y-6 md:p-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Article Inbox
        </h1>
        <p className="text-slate-600 dark:text-slate-400 mt-1 text-sm">
          Full-text manufacturing, Industry 4.0, IIoT, Lean, Six Sigma &amp;
          leadership signals.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-4 items-center">
        <div className="relative flex-1 max-w-2xl">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
          <Input
            type="search"
            placeholder="Search articles..."
            className="pl-8 bg-white border-slate-200 text-slate-900 placeholder:text-slate-500 dark:bg-[#0c1b33] dark:border-slate-800 dark:text-white dark:placeholder:text-slate-400"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline" className="h-8">
          Search
        </Button>
        {query && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSearchText("");
              setQuery("");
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
              ? "bg-orange-700 text-white border-transparent shadow-xs"
              : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-transparent dark:text-slate-400 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:text-slate-200"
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
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900 dark:bg-transparent dark:text-slate-400 dark:border-slate-700 dark:hover:border-slate-500 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {cfg.label}
            </button>
          );
        })}
      </div>

      {data && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {total === undefined
            ? `${filtered.length} found for "${query}". Skipped articles are left out.`
            : total > filtered.length
              ? `Showing the newest ${filtered.length} of ${total} articles.`
              : `Showing ${filtered.length} articles.`}
        </p>
      )}

      <div className="space-y-4">
        {isLoading ? (
          <p className="text-slate-600 dark:text-slate-400">
            Loading articles...
          </p>
        ) : !data ? (
          <LoadError
            message={getApiErrorMessage(error, "Couldn't load the articles.")}
            onRetry={refetch}
          />
        ) : filtered.length === 0 ? (
          <p className="text-slate-600 dark:text-slate-400">
            {activeTopic === "ALL"
              ? "No articles found."
              : "No articles found for this topic."}
          </p>
        ) : (
          filtered.map((article) => (
            <div
              key={article.id}
              className="p-4 rounded-xl bg-white border border-slate-200 hover:border-slate-300 shadow-xs dark:bg-[#0c1b33] dark:border-slate-800 dark:hover:border-slate-700 dark:shadow-none flex flex-col md:flex-row gap-4 justify-between items-start transition-colors"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <Link
                    href={`/dashboard/articles/${article.id}`}
                    className="hover:underline flex-1 basis-60"
                  >
                    <h3 className="font-semibold text-lg text-slate-900 dark:text-white leading-snug">
                      {article.title}
                    </h3>
                  </Link>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {(article.topic || article.analysis?.eventCategory) && (
                      <TopicBadge
                        topic={
                          article.topic || article.analysis?.eventCategory || ""
                        }
                      />
                    )}
                    <StatusBadge status={article.status} />
                  </div>
                </div>

                <p className="text-slate-600 dark:text-slate-400 text-sm line-clamp-2">
                  {article.rawText?.substring(0, 220) ||
                    "No content available."}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 pt-2">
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
                    className="flex items-center gap-1 py-1 text-orange-700 dark:text-orange-400 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Original Source
                  </a>
                </div>
              </div>

              <div className="grid w-full shrink-0 grid-cols-3 gap-2 md:w-32 md:grid-cols-1">
                <Link
                  href={`/dashboard/articles/${article.id}`}
                  className="w-full"
                >
                  <Button
                    size="sm"
                    className="w-full bg-orange-700 hover:bg-orange-800 text-white font-medium border-0"
                  >
                    View Details
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => handleAnalyze(article.id)}
                >
                  Analyze Now
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full"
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
