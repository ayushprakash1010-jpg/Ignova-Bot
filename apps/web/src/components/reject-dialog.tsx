"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  MAX_REJECT_NOTE,
  REJECT_REASON_KEYS,
  REJECT_REASONS,
  RejectReason,
} from "@ignova/shared-types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";

/** Asks why a draft is turned down, then rejects it. Open while `draftId` is set. */
export function RejectDialog({
  draftId,
  onClose,
  onRejected,
}: {
  draftId: string | null;
  onClose: () => void;
  onRejected: (draftId: string) => void;
}) {
  return (
    <Dialog open={draftId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Why reject this draft?</DialogTitle>
          <DialogDescription>
            The next drafts are written with your reason in mind.
          </DialogDescription>
        </DialogHeader>
        {draftId && (
          <RejectForm
            key={draftId}
            draftId={draftId}
            onClose={onClose}
            onRejected={onRejected}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RejectForm({
  draftId,
  onClose,
  onRejected,
}: {
  draftId: string;
  onClose: () => void;
  onRejected: (draftId: string) => void;
}) {
  const [reason, setReason] = useState<RejectReason | null>(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      await apiClient.put(`/content/drafts/${draftId}/status`, {
        status: "REJECTED",
        rejectReason: reason,
        rejectNote: note.trim() || undefined,
      });
      onRejected(draftId);
    } catch (err) {
      setError(getApiErrorMessage(err, "Couldn't reject the draft."));
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Reason</legend>
        {REJECT_REASON_KEYS.map((key) => (
          <label
            key={key}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:bg-slate-50 has-checked:border-orange-600 has-checked:bg-orange-50 has-focus-visible:ring-2 has-focus-visible:ring-orange-500 dark:border-slate-700 dark:hover:bg-slate-800/60 dark:has-checked:border-orange-500 dark:has-checked:bg-orange-500/10"
          >
            <input
              type="radio"
              name="reason"
              value={key}
              checked={reason === key}
              onChange={() => setReason(key)}
              className="accent-orange-600 outline-none"
            />
            {REJECT_REASONS[key]}
          </label>
        ))}
      </fieldset>

      <label className="block space-y-1.5 text-sm">
        <span>
          Note <span className="text-muted-foreground">(optional)</span>
        </span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={MAX_REJECT_NOTE}
          rows={2}
          placeholder="What should be different next time?"
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!reason || isSaving}
          className="bg-rose-700 text-white hover:bg-rose-800"
        >
          {isSaving && <Loader2 className="animate-spin" />}
          Reject draft
        </Button>
      </div>
    </form>
  );
}
