"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/load-error";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";

interface Correction {
  id: string;
  originalText: string;
  editedText: string;
  diffSummary: string | null;
  createdAt: string;
}

const LIST_URL = "/feedback";

export default function FeedbackSettingsPage() {
  const queryClient = useQueryClient();
  const {
    data: corrections,
    isLoading,
    error,
    refetch,
  } = useApiGet<Correction[]>(LIST_URL);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this correction? The AI stops learning from it.")) {
      return;
    }
    setDeletingId(id);
    try {
      await apiClient.delete(`${LIST_URL}/${id}`);
      queryClient.setQueryData<Correction[]>([LIST_URL], (all) =>
        all?.filter((correction) => correction.id !== id),
      );
      toast.success("Correction deleted.");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete the correction."));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex-1 space-y-6 p-4 pt-6 md:p-8 md:pt-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">
          AI Feedback Learning
        </h1>
        <p className="text-muted-foreground mt-1">
          Edits people made to AI drafts. The writer gets the newest ones as
          examples of what to do differently.
        </p>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground">Loading corrections...</p>
      ) : !corrections ? (
        <LoadError
          message={getApiErrorMessage(error, "Couldn't load the corrections.")}
          onRetry={refetch}
        />
      ) : corrections.length === 0 ? (
        <p className="text-muted-foreground py-8">
          No corrections yet. Saving an edited draft adds one.
        </p>
      ) : (
        <div className="grid gap-6">
          {corrections.map((correction) => (
            <Card key={correction.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div className="space-y-1">
                  <CardTitle className="text-base leading-snug">
                    {correction.diffSummary || "Edited draft"}
                  </CardTitle>
                  <CardDescription>
                    Edited on{" "}
                    {new Date(correction.createdAt).toLocaleDateString()}
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Delete this correction"
                  disabled={deletingId !== null}
                  onClick={() => handleDelete(correction.id)}
                >
                  {deletingId === correction.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4 text-destructive" />
                  )}
                </Button>
              </CardHeader>
              <CardContent className="grid md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h2 className="font-semibold text-sm text-rose-700 dark:text-rose-400">
                    AI draft
                  </h2>
                  <div className="p-3 bg-rose-500/10 text-sm rounded-md border border-rose-500/20 h-[200px] overflow-y-auto whitespace-pre-wrap">
                    {correction.originalText}
                  </div>
                </div>
                <div className="space-y-2">
                  <h2 className="font-semibold text-sm text-emerald-700 dark:text-emerald-400">
                    After the edit
                  </h2>
                  <div className="p-3 bg-emerald-500/10 text-sm rounded-md border border-emerald-500/20 h-[200px] overflow-y-auto whitespace-pre-wrap">
                    {correction.editedText}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
