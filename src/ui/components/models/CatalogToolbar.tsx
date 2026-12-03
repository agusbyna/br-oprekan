import {
  Search,
  Filter,
  RotateCcw,
  ChevronDown,
  X,
} from "lucide-preact";
import type { CapabilityFilter } from "../../utils/models";
import { formatProviderLabel } from "../../utils/models";

interface CatalogToolbarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
  providers: string[];
  totalModelsCount: number;
  models: Array<{ source?: string; owned_by?: string }>;
  isPingingAll: boolean;
  pingProgress?: { current: number; total: number };
  onCancelPing?: () => void;
  onPingAll: () => void;
  filteredCount: number;
  refreshing: boolean;
  onRefreshCatalog: () => void;
}

export function CatalogToolbar({
  searchQuery,
  onSearchChange,
  selectedProvider,
  onSelectProvider,
  providers,
  totalModelsCount,
  models,
  isPingingAll,
  pingProgress,
  onCancelPing,
  onPingAll,
  filteredCount,
  refreshing,
  onRefreshCatalog,
}: CatalogToolbarProps) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 bg-surface border border-line rounded-lg p-2.5 sm:p-3 shadow-xs">
      {/* Search */}
      <div className="relative flex-1 min-w-0">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-dim shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onInput={(e) => onSearchChange((e.target as HTMLInputElement).value)}
          placeholder="Search by model name or provider..."
          className="w-full pl-9 pr-8 py-2 bg-inset border border-line rounded-md text-xs text-ink placeholder-hint focus:outline-none focus:border-accent transition"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-dim hover:text-danger hover:bg-danger-soft-hover cursor-pointer transition flex items-center justify-center"
            title="Clear search"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
        {/* Provider dropdown select (native styling / simple dropdown) */}
        <div className="relative flex-1 sm:flex-initial min-w-0 sm:min-w-30">
          <ProviderDropdown
            selectedProvider={selectedProvider}
            onSelectProvider={onSelectProvider}
            providers={providers}
            totalModelsCount={totalModelsCount}
            models={models}
          />
        </div>

        {/* Ping All / Cancel Ping Button */}
        {isPingingAll ? (
          <button
            type="button"
            onClick={onCancelPing}
            className="min-h-9.5 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-danger-soft hover:bg-danger-soft-hover active:bg-danger-soft-hover border border-danger-line text-xs font-medium text-danger hover:text-ink transition cursor-pointer shadow-xs animate-pulse shrink-0"
            title="Click to cancel active ping sequence"
          >
            <X className="h-3.5 w-3.5 text-danger shrink-0" />
            <span className="whitespace-nowrap">
              {pingProgress && pingProgress.total > 0
                ? `Cancel (${pingProgress.current}/${pingProgress.total})`
                : "Cancel"}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPingAll}
            disabled={filteredCount === 0}
            className="min-h-9.5 flex items-center justify-center px-3 py-1.5 rounded-md bg-surface-2 hover:bg-surface-3 border border-line text-xs font-medium text-ink-2 hover:text-ink transition disabled:opacity-50 cursor-pointer shrink-0"
            title="Ping live latency and status for visible models"
          >
            <span className="whitespace-nowrap">Ping All</span>
          </button>
        )}

        {/* Refresh Button */}
        <button
          type="button"
          onClick={onRefreshCatalog}
          disabled={refreshing}
          className="min-h-9.5 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-strong-hover active:bg-accent-strong-active text-xs font-medium text-on-accent transition shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
          title="Refresh models from upstream providers"
        >
          <RotateCcw className={`h-3.5 w-3.5 shrink-0 ${refreshing ? "animate-spin" : ""}`} />
          <span className="whitespace-nowrap">{refreshing ? "Refreshing..." : "Refresh"}</span>
        </button>
      </div>
    </div>
  );
}

function ProviderDropdown({
  selectedProvider,
  onSelectProvider,
  providers,
  totalModelsCount,
  models,
}: {
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
  providers: string[];
  totalModelsCount: number;
  models: Array<{ source?: string; owned_by?: string }>;
}) {
  return (
    <div className="relative">
      <select
        value={selectedProvider}
        onChange={(e) => onSelectProvider((e.target as HTMLSelectElement).value)}
        className="w-full sm:w-auto min-h-9.5 appearance-none bg-inset hover:bg-surface-2 border border-line hover:border-line-hover rounded-md pl-8 pr-7 py-1.5 text-xs font-medium text-ink-2 transition cursor-pointer"
        aria-label="Filter by provider"
      >
        <option value="all">All Providers ({totalModelsCount})</option>
        {providers.map((p) => {
          const count = models.filter(
            (m) => (m.source || m.owned_by || "").toLowerCase() === p.toLowerCase()
          ).length;
          return (
            <option key={p} value={p}>
              {formatProviderLabel(p)} ({count})
            </option>
          );
        })}
      </select>
      <Filter className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-dim pointer-events-none" />
      <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-dim pointer-events-none" />
    </div>
  );
}

interface CapabilityFilterChipsProps {
  capabilityFilter: CapabilityFilter;
  onSelectCapability: (cap: CapabilityFilter) => void;
  totalModelsCount: number;
}

export function CapabilityFilterChips({
  capabilityFilter,
  onSelectCapability,
  totalModelsCount,
}: CapabilityFilterChipsProps) {
  const chips = [
    { id: "all", label: `All (${totalModelsCount})`, title: "All models" },
    { id: "reasoning", label: "Reasoning", title: "Step-by-step thinking models" },
    { id: "fast", label: "Fast", title: "Fast models without reasoning delay" },
    { id: "megacontext", label: "≥ 256k", title: "Large context window (≥ 256k)" },
    { id: "vision", label: "Vision", title: "Multimodal image input" },
  ] as const;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-xs">
      <span className="text-xs font-medium text-dim shrink-0 mr-1">
        Capability:
      </span>
      {chips.map((chip) => {
        const isActive = capabilityFilter === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            onClick={() => onSelectCapability(chip.id === "all" ? "all" : isActive ? "all" : chip.id)}
            title={chip.title}
            className={`
              shrink-0 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer
              ${
                isActive
                  ? "bg-accent text-on-accent shadow-xs"
                  : "bg-surface-4 text-muted hover:text-ink hover:bg-surface-4 border border-line-strong"
              }
            `}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
