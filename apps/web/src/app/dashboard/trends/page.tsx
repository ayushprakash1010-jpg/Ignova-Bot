"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, ArrowRight, Layers, Loader2, Play } from "lucide-react";
import { toast } from "sonner";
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
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { trendName } from "@/lib/labels";

interface Trend {
  id: string;
  name: string;
  type: "TECHNOLOGY" | "CATEGORY" | "LOCATION";
  articleCount: number;
  createdAt: string;
  updatedAt: string;
  /** The post written about it, if there is one. */
  draftId: string | null;
  /** False while trend writing is turned off. */
  canGenerate: boolean;
}

const TYPE_LABELS: Record<Trend["type"], string> = {
  TECHNOLOGY: "Technology",
  CATEGORY: "Topic",
  LOCATION: "Place",
};

export default function TrendsPage() {
  const router = useRouter();
  const {
    data: trends,
    isLoading,
    error,
    refetch,
  } = useApiGet<Trend[]>("/trends?take=60");
  const [isDetecting, setIsDetecting] = useState(false);
  // The trend a post is being written about.
  const [writingId, setWritingId] = useState<string | null>(null);

  const handleRunDetection = async () => {
    setIsDetecting(true);
    try {
      await apiClient.post("/trends/run-detection");
      await refetch();
      toast.success("Checked the articles of the last 7 days.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't look for trends."));
    } finally {
      setIsDetecting(false);
    }
  };

  const handleGenerate = async (id: string) => {
    setWritingId(id);
    try {
      const res = await apiClient.post(`/trends/${id}/generate`);
      toast.success("The post is ready for review.");
      router.push(`/dashboard/content/${res.data.draftId}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't write the post."));
      setWritingId(null);
    }
  };

  return (
    <div className="flex-1 space-y-4 p-4 pt-6 md:p-8 md:pt-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Macro Trends</h1>
          <p className="text-muted-foreground mt-1">
            Technologies, topics and places that several strong articles write
            about in the same week.
            {trends?.length &&
              !trends[0].canGenerate &&
              " Writing posts about them is turned off, so this list is for reading."}
          </p>
        </div>
        <Button
          onClick={handleRunDetection}
          disabled={isDetecting}
          className="self-start md:self-auto"
        >
          {isDetecting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Play className="mr-2 h-4 w-4" />
          )}
          {isDetecting ? "Looking..." : "Look for trends now"}
        </Button>
      </div>

      {isLoading ? (
        <p className="py-8 text-muted-foreground">Loading trends...</p>
      ) : !trends ? (
        <LoadError
          message={getApiErrorMessage(error, "Couldn't load the trends.")}
          onRetry={refetch}
        />
      ) : trends.length === 0 ? (
        <div className="text-muted-foreground border-2 border-dashed rounded-lg p-8 text-center flex flex-col items-center justify-center">
          <Activity className="h-10 w-10 mb-4 text-muted-foreground/50" />
          <p>No macro trends detected yet.</p>
          <p className="text-sm">
            A trend needs at least five strong articles within a week.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {trends.map((trend) => (
            <Card key={trend.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <Badge variant="outline" className="mb-2">
                  {TYPE_LABELS[trend.type]}
                </Badge>
                <CardTitle className="text-xl leading-tight">
                  {trendName(trend.name)}
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  First seen {new Date(trend.createdAt).toLocaleDateString()},
                  last seen {new Date(trend.updatedAt).toLocaleDateString()}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="flex items-center text-sm">
                  <Layers className="w-4 h-4 mr-2 text-muted-foreground" />
                  {trend.articleCount} articles
                </p>
              </CardContent>
              {trend.draftId ? (
                <CardFooter className="pt-4 border-t">
                  <Button
                    variant="outline"
                    className="w-full"
                    nativeButton={false}
                    render={
                      <Link href={`/dashboard/content/${trend.draftId}`} />
                    }
                  >
                    Open its post <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                </CardFooter>
              ) : (
                trend.canGenerate && (
                  <CardFooter className="pt-4 border-t">
                    <Button
                      className="w-full"
                      disabled={writingId !== null}
                      onClick={() => handleGenerate(trend.id)}
                    >
                      {writingId === trend.id && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      {writingId === trend.id
                        ? "Writing, up to a minute..."
                        : "Write a post"}
                    </Button>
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
