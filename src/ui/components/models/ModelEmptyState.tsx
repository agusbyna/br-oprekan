import { Loader2, Zap, RefreshCw, Search, RotateCcw } from "lucide-preact";

interface ModelEmptyStateProps {
  type: "loading" | "empty" | "no_match";
  refreshing?: boolean;
  onRefreshCatalog?: () => void;
  onResetFilters?: () => void;
}

export function ModelEmptyState({
  type,
  refreshing,
  onRefreshCatalog,
  onResetFilters,
}: ModelEmptyStateProps) {
  if (type === "loading") {
    return (
      <div className="py-12 text-center text-dim flex flex-col items-center justify-center gap-2">
        <Loader2 className="h-6 w-6 animate-spin text-accent-2" />
        <span className="text-xs">Loading models...</span>
      </div>
    );
  }

  if (type === "empty") {
    return (
      <div className="py-10 text-center text-dim flex flex-col items-center justify-center gap-2 px-4 max-w-sm mx-auto">
        <Zap className="h-7 w-7 text-warn" />
        <span className="text-ink font-medium text-sm">No models available</span>
        <span className="text-xs text-dim leading-relaxed">
          The daemon hasn't fetched models from upstream providers yet or needs a refresh.
        </span>
        {onRefreshCatalog && (
          <button
            type="button"
            onClick={onRefreshCatalog}
            disabled={refreshing}
            className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent-strong hover:bg-accent-strong-hover text-xs font-semibold text-on-accent transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh Models"}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="py-10 text-center text-dim flex flex-col items-center justify-center gap-2 px-4 max-w-sm mx-auto">
      <Search className="h-6 w-6 text-dim" />
      <span className="text-ink font-medium text-sm">No matching models found</span>
      <span className="text-xs text-dim">
        No models matched your search or active filters.
      </span>
      {onResetFilters && (
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-4 hover:bg-surface-5 border border-line-strong text-xs font-medium text-ink-2 hover:text-ink transition cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset filters</span>
        </button>
      )}
    </div>
  );
}
