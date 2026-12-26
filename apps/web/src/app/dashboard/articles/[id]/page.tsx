"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { articleStatusLabel, topicLabel } from "@/lib/labels";
import { LoadError } from "@/components/load-error";
import {
  ArrowLeft,
  ExternalLink,
  Calendar,
  Hash,
  Activity,
  Building,
  MapPin,
  Cpu,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function ArticleText({ text }: { text: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Article text</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-slate-600 dark:text-zinc-400 text-sm whitespace-pre-wrap break-words">
          {text}
        </p>
      </CardContent>
    </Card>
  );
}

export default function ArticleDetailPage() {
  const params = useParams();
  const router = useRouter();
  const {
    data: article,
    isLoading,
    error,
    refetch,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } = useApiGet<any>(`/articles/${params.id}`);
  const [isQueueing, setIsQueueing] = useState(false);

  const handleAnalyze = async () => {
    setIsQueueing(true);
    try {
      await apiClient.post(`/articles/${params.id}/analyze`);
      toast.success("In the queue for analysis. Look again in a few minutes.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't queue the analysis."));
    } finally {
      setIsQueueing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-64 w-full mt-8" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="p-6">
        <LoadError
          message={getApiErrorMessage(error, "Couldn't load the article.")}
          onRetry={refetch}
        />
      </div>
    );
  }

  const analysis = article.analysis;

  return (
    <div className="p-4 space-y-6 max-w-5xl md:p-6">
      <Button variant="ghost" onClick={() => router.back()} className="mb-4">
        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Inbox
      </Button>

      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-zinc-800 pb-6">
        <div className="flex flex-col-reverse items-start justify-between gap-3 md:flex-row md:gap-4">
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
            {article.title}
          </h1>
          <Badge
            variant="outline"
            className="shrink-0 whitespace-nowrap text-sm"
          >
            {articleStatusLabel(article.status)}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600 dark:text-zinc-400">
          {article.source && (
            <span className="flex items-center gap-1">
              <Hash className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
              {article.source.name}
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger>
                    <span className="text-xs text-slate-600 dark:text-slate-400 ml-1 inline-flex items-center gap-0.5 cursor-help">
                      (Score: {article.source.compositeScore})
                      <HelpCircle className="h-3 w-3 text-slate-600 dark:text-slate-400" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="font-semibold mb-1">Source Composite Score</p>
                    <p>
                      A 0-10 reliability rating combining trust score (editorial
                      credibility), authority score (domain reputation), and
                      freshness score (recency of crawls). Higher = more
                      reliable source.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </span>
          )}
          {article.publishedAt && (
            <span className="flex items-center gap-1">
              <Calendar className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              {new Date(article.publishedAt).toLocaleDateString()}
            </span>
          )}
          <a
            href={article.externalUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 py-1 text-primary hover:underline"
          >
            <ExternalLink className="h-4 w-4" /> View Original
          </a>
        </div>
      </div>

      {!analysis && (
        <>
          <Card className="bg-slate-50 border-slate-200 dark:bg-zinc-900/50 dark:border-zinc-800 border-dashed">
            <CardHeader>
              <CardTitle>
                {article.status === "SKIPPED" ? "Skipped" : "Not analyzed yet"}
              </CardTitle>
              <CardDescription>
                {!article.rawText
                  ? "No text could be read from this article, so it can't be analyzed."
                  : article.status === "SKIPPED"
                    ? "This article was set aside before the AI read it."
                    : "New articles wait their turn. If this one has waited for hours, start it here."}
              </CardDescription>
            </CardHeader>
            {article.rawText && (
              <CardContent>
                <Button onClick={handleAnalyze} disabled={isQueueing}>
                  Analyze now
                </Button>
              </CardContent>
            )}
          </Card>
          {article.rawText && <ArticleText text={article.rawText} />}
        </>
      )}

      {analysis && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>AI Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-slate-700 dark:text-zinc-300 leading-relaxed">
                  {analysis.summary}
                </p>
              </CardContent>
            </Card>

            <ArticleText text={article.rawText || "No content available."} />
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Analysis Metrics</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                    Business Impact
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <HelpCircle className="h-3 w-3 text-slate-400 dark:text-zinc-500 cursor-help" />
                        </TooltipTrigger>
                        <TooltipContent>
                          <p className="font-semibold mb-1">
                            Business Impact Score (1-10)
                          </p>
                          <p>
                            AI-assessed relevance score based on: named
                            companies/plants, operational figures (capex, OEE,
                            defect reduction, headcount), and relevance to
                            Indian manufacturing &amp; leadership. Articles at
                            or above the limit in Settings get a draft.
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <div className="flex items-center gap-2">
                    <Activity className="h-5 w-5 text-amber-500" />
                    <span className="text-2xl font-semibold text-slate-900 dark:text-white">
                      {analysis.impactScore}/10
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Topic
                  </div>
                  <Badge
                    variant="secondary"
                    className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20"
                  >
                    {topicLabel(analysis.eventCategory)}
                  </Badge>
                </div>

                <div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Sentiment
                  </div>
                  <Badge
                    variant="secondary"
                    className={
                      analysis.sentiment.toLowerCase() === "positive"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-green-500/10 dark:text-green-400"
                        : analysis.sentiment.toLowerCase() === "negative"
                          ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-red-500/10 dark:text-red-400"
                          : "bg-slate-100 text-slate-600 dark:bg-zinc-500/10 dark:text-zinc-400"
                    }
                  >
                    {analysis.sentiment}
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Extracted Entities</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mb-2">
                    <Building className="h-3 w-3" /> Companies
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {analysis.entities?.companies?.length > 0 ? (
                      analysis.entities.companies.map((c: string) => (
                        <Badge key={c} variant="outline">
                          {c}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-slate-600 dark:text-slate-400 text-sm">
                        None
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mb-2">
                    <MapPin className="h-3 w-3" /> Locations
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {analysis.entities?.locations?.length > 0 ? (
                      analysis.entities.locations.map((l: string) => (
                        <Badge key={l} variant="outline">
                          {l}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-slate-600 dark:text-slate-400 text-sm">
                        None
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 mb-2">
                    <Cpu className="h-3 w-3" /> Technologies
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {analysis.entities?.technologies?.length > 0 ? (
                      analysis.entities.technologies.map((t: string) => (
                        <Badge key={t} variant="outline">
                          {t}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-slate-600 dark:text-slate-400 text-sm">
                        None
                      </span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
