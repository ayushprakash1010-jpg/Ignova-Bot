"use client";

import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { IGNOVA_BRAND } from "@ignova/shared-types";
import { Button } from "@/components/ui/button";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";

/**
 * Settles a post that was sent without a confirmation. Only a person can look
 * at LinkedIn, and sending it again unchecked could post it twice.
 */
export function ConfirmPostOutcome({
  postId,
  onSettled,
}: {
  postId: string;
  /** `live` is false when the post is being sent again. */
  onSettled: (live: boolean) => void;
}) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);

  const settle = async (live: boolean) => {
    setBusy(live ? "yes" : "no");
    try {
      await apiClient.post(`/schedule/${postId}/confirm`, { live });
      if (!live) await apiClient.post(`/schedule/${postId}/retry`, {});
      toast.success(live ? "Marked as live." : "Sending it again now…");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save your answer."));
    } finally {
      setBusy(null);
      // Also after an error: the first of the two calls may have worked.
      onSettled(live);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold">
        Is this post on LinkedIn?{" "}
        <a
          href={IGNOVA_BRAND.linkedinCompanyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline"
        >
          Look at the page <ExternalLink className="w-3 h-3" />
        </a>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => settle(true)}
          disabled={busy !== null}
          className="h-7 gap-1 text-xs bg-emerald-700 hover:bg-emerald-800 text-white"
        >
          {busy === "yes" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Yes, it&apos;s live
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => settle(false)}
          disabled={busy !== null}
          className="h-7 gap-1 text-xs"
        >
          {busy === "no" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          No, send it again
        </Button>
      </div>
    </div>
  );
}
