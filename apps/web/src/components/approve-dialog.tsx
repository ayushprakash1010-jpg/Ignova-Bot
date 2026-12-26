"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { formatWhen, nextWorkday, toLocalInputValue } from "@/lib/datetime";

export interface DraftToApprove {
  id: string;
  isApproved: boolean;
  /** What the checks say must be put right first. */
  fixes: string[];
  hasCarousel: boolean;
}

type Channel = "buffer" | "personal";

/** GET /schedule/channels */
interface Channels {
  buffer: boolean;
  personal: boolean;
}

const CHANNEL_LABELS: Record<Channel, string> = {
  buffer: "IGNOVA Company Page",
  personal: "Your personal profile",
};

/** Approves a draft and picks when it goes out. Open while `draft` is set. */
export function ApproveDialog({
  draft,
  onClose,
  onApproved,
}: {
  draft: DraftToApprove | null;
  onClose: () => void;
  /** `scheduledFor` is null when it was approved without a time. */
  onApproved: (draftId: string, scheduledFor: Date | null) => void;
}) {
  return (
    <Dialog open={draft !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {draft?.isApproved ? "Schedule this post" : "Approve and schedule"}
          </DialogTitle>
        </DialogHeader>
        {draft && (
          <ApproveForm key={draft.id} draft={draft} onApproved={onApproved} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ApproveForm({
  draft,
  onApproved,
}: {
  draft: DraftToApprove;
  onApproved: (draftId: string, scheduledFor: Date | null) => void;
}) {
  // Empty until the suggested time is in, or the editor picks one.
  const [time, setTime] = useState("");
  const [hint, setHint] = useState("Looking for the next free time...");
  const { data: channels, error: channelsError } =
    useApiGet<Channels>("/schedule/channels");
  const [chosenChannel, setChosenChannel] = useState<Channel | null>(null);
  const [saving, setSaving] = useState<"schedule" | "approve" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let isOpen = true;
    const suggest = async () => {
      let slot = nextWorkday(new Date());
      let reason = "Couldn't look up a free time, so check the Calendar.";
      try {
        const res = await apiClient.get(`/schedule/recommendation/${draft.id}`);
        slot = new Date(res.data.slot);
        reason = res.data.rationale;
      } catch (err) {
        reason = getApiErrorMessage(err, reason);
      }
      if (!isOpen) return;
      setTime((picked) => picked || toLocalInputValue(slot));
      setHint(`Suggested: ${formatWhen(slot)}. ${reason}`);
    };
    void suggest();
    return () => {
      isOpen = false;
    };
  }, [draft.id]);

  const available = (["buffer", "personal"] as const).filter(
    (channel) => channels?.[channel],
  );
  const channel = chosenChannel ?? available[0];

  const save = async (scheduledFor: Date | null) => {
    setError("");
    setSaving(scheduledFor ? "schedule" : "approve");
    try {
      if (!draft.isApproved) {
        await apiClient.put(`/content/drafts/${draft.id}/status`, {
          status: "APPROVED",
        });
      }
      if (scheduledFor) {
        await apiClient.post("/schedule", {
          draftId: draft.id,
          scheduledFor: scheduledFor.toISOString(),
          publishingChannel: channel,
        });
      }
      onApproved(draft.id, scheduledFor);
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't save this."));
      setSaving(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const when = new Date(time);
    if (Number.isNaN(when.getTime())) {
      setError("Pick a date and time.");
    } else if (when.getTime() <= Date.now()) {
      setError("Pick a time in the future.");
    } else {
      void save(when);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {draft.fixes.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            This post still has something to fix
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-6">
            {draft.fixes.map((fix) => (
              <li key={fix}>{fix}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="publish-time" className="text-sm font-medium">
          Goes out at (your local time)
        </label>
        <input
          id="publish-time"
          type="datetime-local"
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            setError("");
          }}
          aria-describedby="publish-time-hint"
          className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:[color-scheme:dark]"
        />
        <p
          id="publish-time-hint"
          className="text-xs text-slate-600 dark:text-slate-400"
        >
          {hint}
        </p>
      </div>

      {channelsError ? (
        <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
          {getApiErrorMessage(
            channelsError,
            "Couldn't check where posts can go.",
          )}
        </p>
      ) : available.length > 1 ? (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Goes to</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {available.map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="channel"
                  checked={channel === option}
                  onChange={() => setChosenChannel(option)}
                  className="accent-orange-600"
                />
                {CHANNEL_LABELS[option]}
              </label>
            ))}
          </div>
        </fieldset>
      ) : channel ? (
        <p className="text-sm">
          Goes to: <strong>{CHANNEL_LABELS[channel]}</strong>
        </p>
      ) : (
        channels && (
          <p className="text-xs text-rose-700 dark:text-rose-300">
            Posts can&apos;t go anywhere yet. Set up the Company Page or
            LinkedIn in{" "}
            <Link href="/dashboard/settings" className="underline">
              Settings
            </Link>
            .
          </p>
        )
      )}
      {draft.hasCarousel && channel === "buffer" && (
        <p className="text-xs text-amber-800 dark:text-amber-300">
          The Company Page gets the cover image, not the PDF carousel: Make.com
          posts images only.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {!draft.isApproved && (
          <Button
            type="button"
            variant="outline"
            onClick={() => save(null)}
            disabled={saving !== null}
          >
            {saving === "approve" && <Loader2 className="animate-spin" />}
            Approve without a time
          </Button>
        )}
        <Button
          type="submit"
          disabled={saving !== null || !channel || !time}
          className="bg-emerald-700 text-white hover:bg-emerald-800"
        >
          {saving === "schedule" && <Loader2 className="animate-spin" />}
          {draft.isApproved ? "Schedule" : "Approve and schedule"}
        </Button>
      </div>
    </form>
  );
}
