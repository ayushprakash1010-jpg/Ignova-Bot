"use client";

import { useSession, signIn } from "next-auth/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { Sliders } from "lucide-react";
import { LoadError } from "@/components/load-error";

const codeClass = "text-xs bg-muted px-1 py-0.5 rounded";

/** Make.com scenario that publishes to the Company Page and confirms each post. */
function MakeScenarioSteps() {
  return (
    <ol className="text-sm text-muted-foreground list-decimal pl-4 space-y-1.5">
      <li>
        <strong>Webhooks &rarr; Custom webhook</strong>. Copy its URL into
        Render as <code className={codeClass}>COMPANY_PAGE_WEBHOOK_URL</code>.
      </li>
      <li>
        <strong>HTTP &rarr; Get a file</strong> from{" "}
        <code className={codeClass}>imageUrl</code> (the branded cover).
      </li>
      <li>
        <strong>LinkedIn &rarr; Company Page image post</strong> using that
        file, with <code className={codeClass}>content</code> as the post text.
      </li>
      <li>
        <strong>Webhooks &rarr; Webhook response</strong>: status{" "}
        <code className={codeClass}>200</code>, body{" "}
        <code className={codeClass}>
          {'{"postUrn": "<id from the LinkedIn step>"}'}
        </code>
        . The app then stores the real post link.
      </li>
      <li>
        Right-click the LinkedIn module &rarr;{" "}
        <strong>Add error handler</strong> &rarr;{" "}
        <strong>Webhook response</strong> with status{" "}
        <code className={codeClass}>500</code>. A failed post then shows as
        Failed with a Retry button instead of &quot;Published&quot;.
      </li>
    </ol>
  );
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const [isLinkedInConnected, setIsLinkedInConnected] = useState(false);
  const [isBufferConfigured, setIsBufferConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Goes up with each "Try again", which loads everything once more.
  const [attempt, setAttempt] = useState(0);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Quality Thresholds & Daily Budget
  const [analysisThreshold, setAnalysisThreshold] = useState("8.2");
  const [hunterThreshold, setHunterThreshold] = useState("7.8");
  const [maxDailyArticleDrafts, setMaxDailyArticleDrafts] = useState("8");
  const [maxDailyPillarDrafts, setMaxDailyPillarDrafts] = useState("3");
  const [thresholdLoading, setThresholdLoading] = useState(false);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await apiClient.get("/auth/me");
        setLoadError(null);
        setIsLinkedInConnected(res.data.hasLinkedInConnection === true);
        setIsBufferConfigured(res.data.isBufferConfigured === true);

        // Only admins and editors may read these.
        const role = session?.user.role;
        if (role === "ADMIN" || role === "EDITOR") {
          const tRes = await apiClient.get("/admin/feature-flags/thresholds");
          const t = (tRes?.data || tRes) as {
            analysisThreshold?: number;
            hunterThreshold?: number;
            maxDailyArticleDrafts?: number;
            maxDailyPillarDrafts?: number;
          };
          if (t?.analysisThreshold !== undefined) {
            setAnalysisThreshold(t.analysisThreshold.toString());
          }
          if (t?.hunterThreshold !== undefined) {
            setHunterThreshold(t.hunterThreshold.toString());
          }
          if (t?.maxDailyArticleDrafts !== undefined) {
            setMaxDailyArticleDrafts(t.maxDailyArticleDrafts.toString());
          }
          if (t?.maxDailyPillarDrafts !== undefined) {
            setMaxDailyPillarDrafts(t.maxDailyPillarDrafts.toString());
          }
        }
      } catch (e) {
        setLoadError(getApiErrorMessage(e, "Couldn't load your settings."));
      } finally {
        setLoading(false);
      }
    };
    fetchStatus();
  }, [session, attempt]);

  const handleDisconnect = async () => {
    try {
      await apiClient.post("/auth/oauth-disconnect/linkedin");
      setIsLinkedInConnected(false);
      toast.success("LinkedIn disconnected successfully.");
    } catch (e) {
      toast.error(getApiErrorMessage(e, "Failed to disconnect LinkedIn."));
    }
  };

  const handleSaveThresholds = async () => {
    const aVal = parseFloat(analysisThreshold);
    const hVal = parseFloat(hunterThreshold);
    const dVal = parseInt(maxDailyArticleDrafts, 10);
    const pVal = parseInt(maxDailyPillarDrafts, 10);
    if (
      isNaN(aVal) ||
      aVal < 1 ||
      aVal > 10 ||
      isNaN(hVal) ||
      hVal < 1 ||
      hVal > 10
    ) {
      toast.error("Thresholds must be numbers between 1 and 10.");
      return;
    }
    if (
      isNaN(dVal) ||
      dVal < 1 ||
      dVal > 50 ||
      isNaN(pVal) ||
      pVal < 1 ||
      pVal > 20
    ) {
      toast.error("Daily draft caps must be valid positive numbers.");
      return;
    }
    setThresholdLoading(true);
    try {
      await apiClient.put("/admin/feature-flags/thresholds", {
        analysisThreshold: aVal,
        hunterThreshold: hVal,
        maxDailyArticleDrafts: dVal,
        maxDailyPillarDrafts: pVal,
      });
      toast.success("Quality thresholds updated successfully!");
    } catch (e) {
      toast.error(getApiErrorMessage(e, "Failed to update thresholds."));
    } finally {
      setThresholdLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error("Enter your current password.");
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      toast.error("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("The new passwords don't match.");
      return;
    }
    setPasswordLoading(true);
    try {
      await apiClient.post("/auth/password", { currentPassword, newPassword });
      toast.success("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update password."));
    } finally {
      setPasswordLoading(false);
    }
  };

  if (loadError) {
    return (
      <div className="p-4 pt-6 md:p-8 max-w-4xl mx-auto">
        <LoadError
          message={loadError}
          onRetry={() => {
            setLoading(true);
            setLoadError(null);
            setAttempt((n) => n + 1);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-4 p-4 pt-6 md:p-8 md:pt-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">
          Integrations & Settings
        </h2>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* ── Quality & High-Value Article Filtering Card ── */}
        <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-500/30 dark:bg-emerald-950/10">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sliders className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              Content Quality Thresholds
            </CardTitle>
            <CardDescription>
              Filter high-value corporate news and prevent low-signal draft
              overload.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-sm">
                <label
                  htmlFor="feed-threshold"
                  className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5"
                >
                  Standard Feed Threshold
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                    ({analysisThreshold}/10)
                  </span>
                </label>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Minimum Business Impact score required for RSS sources (ET
                Industry, Mint, LEI) to trigger draft generation.
              </p>
              <input
                id="feed-threshold"
                type="number"
                step="0.1"
                min="1"
                max="10"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                value={analysisThreshold}
                onChange={(e) => setAnalysisThreshold(e.target.value)}
              />
            </div>

            <div className="space-y-1.5 pt-2 border-t border-emerald-200 dark:border-zinc-800">
              <div className="flex justify-between items-center text-sm">
                <label
                  htmlFor="hunter-threshold"
                  className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5"
                >
                  AI Hunter Threshold
                  <span className="text-xs text-blue-700 dark:text-blue-400 font-bold">
                    ({hunterThreshold}/10)
                  </span>
                </label>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Minimum impact score for AI Hunter discovered articles to
                trigger draft generation.
              </p>
              <input
                id="hunter-threshold"
                type="number"
                step="0.1"
                min="1"
                max="10"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                value={hunterThreshold}
                onChange={(e) => setHunterThreshold(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-emerald-200 dark:border-zinc-800">
              <div className="space-y-1">
                <label
                  htmlFor="daily-cap"
                  className="text-xs font-medium text-slate-900 dark:text-white block"
                >
                  Daily News Draft Cap
                </label>
                <input
                  id="daily-cap"
                  type="number"
                  min="1"
                  max="50"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  value={maxDailyArticleDrafts}
                  onChange={(e) => setMaxDailyArticleDrafts(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="pillar-cap"
                  className="text-xs font-medium text-slate-900 dark:text-white block"
                >
                  Max per Pillar / Day
                </label>
                <input
                  id="pillar-cap"
                  type="number"
                  min="1"
                  max="20"
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  value={maxDailyPillarDrafts}
                  onChange={(e) => setMaxDailyPillarDrafts(e.target.value)}
                />
              </div>
              <p className="col-span-2 text-[11px] text-slate-600 dark:text-zinc-400">
                Targets ~10–12 drafts/day total (with Playbooks &amp; Clusters).
                Stronger late arrivals automatically replace weaker unreviewed
                drafts.
              </p>
            </div>

            <Button
              className="w-full bg-emerald-700 hover:bg-emerald-800 text-white font-medium mt-2"
              onClick={handleSaveThresholds}
              disabled={thresholdLoading}
            >
              {thresholdLoading ? "Saving..." : "Save Quality Thresholds"}
            </Button>
          </CardContent>
        </Card>

        {/* ── LinkedIn Personal Profile Card ── */}
        <Card>
          <CardHeader>
            <CardTitle>LinkedIn Integration</CardTitle>
            <CardDescription>
              Connect your LinkedIn account to publish generated AI posts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p className="text-sm text-muted-foreground">
                Checking status...
              </p>
            ) : isLinkedInConnected ? (
              <div className="border rounded-md p-4 bg-muted/20">
                <div className="flex items-center space-x-4">
                  <div className="w-16 h-16 bg-[#0a66c2] rounded-md flex items-center justify-center text-xl font-bold text-white">
                    in
                  </div>
                  <div>
                    <h3 className="font-bold text-lg">LinkedIn Connected</h3>
                    <p className="text-sm text-muted-foreground">
                      Personal Profile Publishing Active
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex gap-2">
                  <Button
                    variant="outline"
                    className="w-full text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    onClick={handleDisconnect}
                  >
                    Disconnect
                  </Button>
                </div>
              </div>
            ) : (
              <div>
                <p className="text-sm text-muted-foreground mb-4">
                  No LinkedIn account is currently connected. Connect your
                  account to publish scheduled posts.
                </p>
                <Button
                  onClick={() =>
                    signIn("linkedin", { redirectTo: "/dashboard/settings" })
                  }
                  className="w-full bg-[#0a66c2] hover:bg-[#004182] text-white"
                >
                  Connect LinkedIn
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Buffer Company Page Card ── */}
        <Card>
          <CardHeader>
            <CardTitle>LinkedIn Company Page</CardTitle>
            <CardDescription>
              Publish to your Company Page via Make.com or Zapier — no LinkedIn
              API approval needed.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p className="text-sm text-muted-foreground">
                Checking status...
              </p>
            ) : isBufferConfigured ? (
              <div className="space-y-3">
                <div className="border rounded-md p-4 bg-muted/20">
                  <div className="flex items-center space-x-4">
                    <div className="w-16 h-16 bg-[#168ee1] rounded-md flex items-center justify-center text-2xl font-bold text-white">
                      B
                    </div>
                    <div>
                      <h3 className="font-bold text-lg">
                        Company Page Webhook Connected
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        IGNOVA CONSULTING (Org #145446950) Publishing Active
                      </p>
                    </div>
                  </div>
                </div>
                <details className="rounded-md border border-slate-200 dark:border-zinc-800 p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Make.com scenario checklist
                  </summary>
                  <div className="pt-3">
                    <MakeScenarioSteps />
                  </div>
                </details>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Connect Make.com (free) to publish to your LinkedIn Company
                  Page without needing the Community Management API. Create a
                  free scenario at{" "}
                  <a
                    href="https://make.com"
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    make.com
                  </a>{" "}
                  with these modules:
                </p>
                <MakeScenarioSteps />
                <Button
                  id="setup-make-btn"
                  variant="outline"
                  className="w-full"
                  onClick={() => window.open("https://make.com", "_blank")}
                >
                  Set Up Make.com &rarr;
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Security Card ── */}
        <Card>
          <CardHeader>
            <CardTitle>Security</CardTitle>
            <CardDescription>Update your account password.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleChangePassword} className="space-y-4">
              {(
                [
                  {
                    id: "current-password",
                    label: "Current Password",
                    value: currentPassword,
                    set: setCurrentPassword,
                    autoComplete: "current-password",
                  },
                  {
                    id: "new-password",
                    label: "New Password (at least 6 characters)",
                    value: newPassword,
                    set: setNewPassword,
                    autoComplete: "new-password",
                  },
                  {
                    id: "confirm-password",
                    label: "Confirm New Password",
                    value: confirmPassword,
                    set: setConfirmPassword,
                    autoComplete: "new-password",
                  },
                ] as const
              ).map((field) => (
                <div key={field.id} className="space-y-2">
                  <label htmlFor={field.id} className="text-sm font-medium">
                    {field.label}
                  </label>
                  <input
                    id={field.id}
                    type="password"
                    autoComplete={field.autoComplete}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    value={field.value}
                    onChange={(e) => field.set(e.target.value)}
                  />
                </div>
              ))}
              <Button
                type="submit"
                className="w-full"
                disabled={
                  passwordLoading ||
                  !currentPassword ||
                  !newPassword ||
                  !confirmPassword
                }
              >
                {passwordLoading ? "Updating..." : "Update Password"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
