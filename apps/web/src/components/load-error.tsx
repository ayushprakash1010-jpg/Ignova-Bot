import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown in place of a list or page that couldn't be loaded. */
export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-slate-200 p-8 text-center dark:border-slate-800"
    >
      <AlertTriangle className="h-8 w-8 text-rose-600 dark:text-rose-400" />
      <p className="max-w-md text-sm text-slate-700 dark:text-slate-300">
        {message}
      </p>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
