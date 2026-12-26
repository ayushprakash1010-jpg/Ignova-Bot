"use client";

import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardFooter,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/load-error";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";

interface Cluster {
  id: string;
  /** Null until the story is written. */
  theme: string | null;
  synthesisText: string | null;
  status: "FORMING" | "READY" | "PROCESSED";
  lastArticleAt: string;
  firstArticleTitle: string | null;
  /** The post written about it, if there is one. */
  draftId: string | null;
  _count: { articles: number };
}

const STATES: Record<Cluster["status"], { label: string; note: string }> = {
  FORMING: {
    label: "Collecting",
    note: "Still collecting related articles. It closes when no new one arrives for a while.",
  },
  READY: { label: "Story written", note: "" },
  PROCESSED: {
    label: "Closed",
    note: "Closed without a story: too few strong articles were about the same news.",
  },
};

export default function ClustersPage() {
  const {
    data: clusters,
    isLoading,
    error,
    refetch,
  } = useApiGet<Cluster[]>("/clusters?take=60");

  return (
    <div className="flex-1 space-y-4 p-4 pt-6 md:p-8 md:pt-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Story Clusters</h1>
        <p className="text-muted-foreground mt-1">
          Articles about the same news, grouped automatically. A group with
          enough strong articles becomes one story.
        </p>
      </div>

      {isLoading ? (
        <p className="py-8 text-muted-foreground">Loading clusters...</p>
      ) : !clusters ? (
        <LoadError
          message={getApiErrorMessage(error, "Couldn't load the clusters.")}
          onRetry={refetch}
        />
      ) : clusters.length === 0 ? (
        <p className="text-muted-foreground py-8">No story clusters yet.</p>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {clusters.map((cluster) => (
            <Card key={cluster.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start mb-2">
                  <Badge
                    variant={
                      cluster.status === "READY" ? "default" : "secondary"
                    }
                  >
                    {STATES[cluster.status].label}
                  </Badge>
                  <span className="flex items-center text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">
                    <Layers className="w-3 h-3 mr-1" />
                    {cluster._count.articles}{" "}
                    {cluster._count.articles === 1 ? "article" : "articles"}
                  </span>
                </div>
                <CardTitle className="text-lg leading-tight">
                  {cluster.theme || cluster.firstArticleTitle || "Untitled"}
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  Last article:{" "}
                  {new Date(cluster.lastArticleAt).toLocaleString()}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-sm text-muted-foreground line-clamp-4">
                  {cluster.synthesisText || STATES[cluster.status].note}
                </p>
              </CardContent>
              {cluster.draftId ? (
                <CardFooter className="pt-4 border-t">
                  <Button
                    variant="outline"
                    className="w-full"
                    nativeButton={false}
                    render={
                      <Link href={`/dashboard/content/${cluster.draftId}`} />
                    }
                  >
                    Open its post <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                </CardFooter>
              ) : (
                cluster.status === "READY" && (
                  <CardFooter className="pt-4 border-t text-xs text-muted-foreground">
                    No open post about this story.
                  </CardFooter>
                )
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
