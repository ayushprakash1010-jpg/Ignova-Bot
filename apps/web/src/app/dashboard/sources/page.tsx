"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import apiClient from "@/lib/api/api-client";
import { getApiErrorMessage } from "@/lib/api/errors";
import { useApiGet } from "@/lib/api/hooks/useApiGet";
import { LoadError } from "@/components/load-error";
import {
  Plus,
  Search,
  RefreshCw,
  Activity,
  AlertCircle,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// LOW-05: Strict TypeScript interface instead of any
interface Source {
  id: string;
  name: string;
  url: string;
  status: string;
  type: string;
  category: string;
  compositeScore: number;
  totalArticles: number;
  lastError?: string | null;
  /** `retiredReason`: why the recommended list no longer has this source. */
  config?: { retiredReason?: string } | null;
}

/** Names of the sources that POST /sources/sync-catalog changed. */
interface SyncResult {
  added: string[];
  updated: string[];
  paused: string[];
}

function syncSummary({ added, updated, paused }: SyncResult): string {
  const parts = [
    added.length && `${added.length} added`,
    updated.length && `${updated.length} updated`,
    paused.length && `${paused.length} paused`,
  ].filter(Boolean);
  return parts.length > 0
    ? `Sources updated: ${parts.join(", ")}.`
    : "Your sources are already up to date.";
}

export default function SourcesPage() {
  // Without `take` the API stops at 50, which hid the other sources.
  const {
    data,
    isLoading,
    error: loadError,
    refetch: fetchSources,
  } = useApiGet<{ items: Source[] }>("/sources?take=200");
  const sources = data?.items;
  const [searchQuery, setSearchQuery] = useState(""); // MED-02: Search state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [newSource, setNewSource] = useState({
    name: "",
    url: "",
    type: "RSS",
    category: "RESEARCH",
  });
  const [sourceToDelete, setSourceToDelete] = useState<string | null>(null);
  const { data: session } = useSession();
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleCrawl = async (id: string) => {
    try {
      await apiClient.post(`/sources/${id}/crawl`);
      toast.success("Crawl started. New articles show up in a few minutes.");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to trigger crawl."));
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    try {
      const newStatus = currentStatus === "ACTIVE" ? "PAUSED" : "ACTIVE";
      await apiClient.put(`/sources/${id}`, { status: newStatus });
      toast.success(`Source marked as ${newStatus}`);
      fetchSources();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to update status."));
    }
  };

  const handleDeleteSource = async () => {
    if (!sourceToDelete) return;
    try {
      await apiClient.delete(`/sources/${sourceToDelete}`);
      toast.success("Source deleted successfully.");
      setSourceToDelete(null);
      fetchSources();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to delete source."));
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await apiClient.post("/sources/sync-catalog");
      toast.success(syncSummary(res.data as SyncResult));
      setIsSyncOpen(false);
      fetchSources();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to update the sources."));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSource.name || !newSource.url) {
      toast.error("Name and URL are required.");
      return;
    }

    setAddLoading(true);
    try {
      await apiClient.post("/sources", newSource);
      toast.success("Source added successfully!");
      setIsAddDialogOpen(false);
      setNewSource({ name: "", url: "", type: "RSS", category: "RESEARCH" });
      fetchSources();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Failed to add source."));
    } finally {
      setAddLoading(false);
    }
  };

  // MED-02: Filter logic
  const filteredSources = (sources ?? []).filter(
    (source) =>
      source.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      source.url.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="p-4 space-y-6 md:p-6">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Sources Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage RSS and Web feeds for Indian manufacturing, Industry 4.0,
            IIoT, Lean, Six Sigma &amp; leadership discovery.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {session?.user.role === "ADMIN" && (
            <Dialog open={isSyncOpen} onOpenChange={setIsSyncOpen}>
              <DialogTrigger render={<Button variant="outline" />}>
                <RefreshCw className="mr-2 h-4 w-4" /> Update recommended
                sources
              </DialogTrigger>
              <DialogContent className="sm:max-w-[460px]">
                <DialogHeader>
                  <DialogTitle>Update recommended sources?</DialogTitle>
                  <DialogDescription>
                    Adds feeds that are new on IGNOVA&apos;s recommended list,
                    corrects the ones that changed, and pauses the ones that
                    stopped working. Nothing is deleted. Sources you added
                    yourself, and ones you paused, stay as they are.
                  </DialogDescription>
                </DialogHeader>
                <div className="flex justify-end gap-2 mt-4">
                  <Button
                    variant="secondary"
                    onClick={() => setIsSyncOpen(false)}
                    disabled={isSyncing}
                  >
                    Cancel
                  </Button>
                  <Button onClick={handleSync} disabled={isSyncing}>
                    {isSyncing ? "Updating..." : "Update"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger
              render={<Button className="bg-primary hover:bg-primary/90" />}
            >
              <Plus className="mr-2 h-4 w-4" /> Add Source
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <form onSubmit={handleAddSource}>
                <DialogHeader>
                  <DialogTitle>Add New Source</DialogTitle>
                  <DialogDescription>
                    Add a new web or RSS source to feed into the content engine.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="name" className="text-right">
                      Name
                    </Label>
                    <Input
                      id="name"
                      value={newSource.name}
                      onChange={(e) =>
                        setNewSource({ ...newSource, name: e.target.value })
                      }
                      className="col-span-3"
                      placeholder="e.g. Lean Enterprise Institute"
                    />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="url" className="text-right">
                      URL
                    </Label>
                    <Input
                      id="url"
                      value={newSource.url}
                      onChange={(e) =>
                        setNewSource({ ...newSource, url: e.target.value })
                      }
                      className="col-span-3"
                      placeholder="https://..."
                    />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">Type</Label>
                    <Select
                      value={newSource.type}
                      onValueChange={(val) =>
                        setNewSource({ ...newSource, type: val as string })
                      }
                    >
                      <SelectTrigger className="col-span-3">
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="RSS">RSS Feed</SelectItem>
                        <SelectItem value="WEB">Web Page</SelectItem>
                        <SelectItem value="SITEMAP">Sitemap</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label className="text-right">Category</Label>
                    <Select
                      value={newSource.category}
                      onValueChange={(val) =>
                        setNewSource({ ...newSource, category: val as string })
                      }
                    >
                      <SelectTrigger className="col-span-3">
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="RESEARCH">Research</SelectItem>
                        <SelectItem value="NEWS">News</SelectItem>
                        <SelectItem value="COMPANY_BLOG">
                          Company Blog
                        </SelectItem>
                        <SelectItem value="GOVERNMENT">Government</SelectItem>
                        <SelectItem value="EVENT">Event</SelectItem>
                        <SelectItem value="SOCIAL">Social</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" disabled={addLoading}>
                    {addLoading ? "Adding..." : "Add Source"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="flex gap-4 items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search sources..."
            className="pl-8 bg-white border-slate-200 dark:bg-zinc-900 dark:border-zinc-800"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <Button
          variant="secondary"
          onClick={() => fetchSources()}
          aria-label="Refresh sources"
        >
          <RefreshCw className="mr-2 h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {isLoading ? (
          <p className="text-slate-600 dark:text-white">Loading sources...</p>
        ) : !sources ? (
          <div className="lg:col-span-2 xl:col-span-3">
            <LoadError
              message={getApiErrorMessage(
                loadError,
                "Couldn't load the sources.",
              )}
              onRetry={fetchSources}
            />
          </div>
        ) : filteredSources.length === 0 ? (
          <p className="text-muted-foreground">No sources found.</p>
        ) : (
          filteredSources.map((source) => (
            <Card
              key={source.id}
              className="bg-white border-slate-200 shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:shadow-none"
            >
              <CardHeader className="pb-2">
                <div className="flex min-w-0 justify-between items-start gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-lg break-words text-slate-900 dark:text-white">
                      {source.name}
                    </CardTitle>
                    <CardDescription className="truncate">
                      {source.url}
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Badge
                      render={<button type="button" />}
                      title={
                        source.status === "ACTIVE"
                          ? "Pause this source"
                          : "Turn this source on"
                      }
                      onClick={() =>
                        handleToggleStatus(source.id, source.status)
                      }
                      variant={
                        source.status === "ACTIVE" ? "default" : "destructive"
                      }
                      className={`h-6 cursor-pointer transition-colors ${
                        source.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-transparent dark:hover:bg-emerald-500/20"
                          : "hover:bg-destructive/80"
                      }`}
                    >
                      {source.status}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive h-8 w-8"
                      aria-label={`Delete ${source.name}`}
                      onClick={() => setSourceToDelete(source.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex justify-between text-sm text-slate-600 dark:text-zinc-400 mb-4">
                  <div className="flex items-center gap-1">
                    <Activity className="h-4 w-4" />
                    {source.type}
                  </div>
                  <div className="flex items-center gap-1">
                    <AlertCircle className="h-4 w-4" />
                    {source.category}
                  </div>
                  <div>
                    Score:{" "}
                    <span className="font-bold text-slate-900 dark:text-white">
                      {source.compositeScore}
                    </span>
                  </div>
                </div>

                {source.config?.retiredReason && source.status === "PAUSED" ? (
                  <p className="mb-3 text-xs text-slate-600 dark:text-zinc-400">
                    Paused: {source.config.retiredReason}
                  </p>
                ) : (
                  source.lastError && (
                    <p className="mb-3 text-xs break-words text-rose-700 dark:text-rose-300">
                      Last crawl failed: {source.lastError}
                    </p>
                  )
                )}

                <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-zinc-800">
                  <span className="text-xs text-muted-foreground">
                    Articles: {source.totalArticles}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleCrawl(source.id)}
                  >
                    Crawl Now
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <Dialog
        open={!!sourceToDelete}
        onOpenChange={(open) => !open && setSourceToDelete(null)}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Delete Source</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this source? This action cannot be
              undone and will permanently remove this source and all its related
              analytics data.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="secondary" onClick={() => setSourceToDelete(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteSource}>
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
