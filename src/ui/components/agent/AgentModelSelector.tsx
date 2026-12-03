import { Search } from "lucide-preact";
import type { ModelItem } from "../../types";
import { getProviderDotColor, groupModelsByProvider } from "../../utils/agent";

interface AgentModelSelectorProps {
  models: ModelItem[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  onClose: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export function AgentModelSelector({
  models,
  selectedModel,
  onSelectModel,
  onClose,
  searchQuery,
  onSearchChange,
}: AgentModelSelectorProps) {
  const filteredModels = searchQuery.trim()
    ? models.filter((m) => m.id.toLowerCase().includes(searchQuery.toLowerCase()) || m.name?.toLowerCase().includes(searchQuery.toLowerCase()))
    : models;

  const groupedModels = groupModelsByProvider(filteredModels);

  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close model dropdown"
        className="fixed inset-0 z-20 cursor-default bg-transparent border-0"
        onClick={onClose}
      />
      <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl bg-surface border border-line shadow-2xl p-2 z-30 space-y-2 max-h-72 flex flex-col">
        <div className="relative shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-dim" />
          <input
            type="text"
            value={searchQuery}
            onInput={(e) => onSearchChange((e.target as HTMLInputElement).value)}
            placeholder="Search model..."
            className="w-full pl-8 pr-3 py-1.5 bg-inset border border-line rounded-lg text-xs text-ink placeholder-hint focus:outline-none focus:border-accent"
          />
        </div>

        <div className="overflow-y-auto space-y-2 pr-1 flex-1">
          {/* Default / recommended option */}
          <button
            type="button"
            onClick={() => {
              onSelectModel("");
              onClose();
            }}
            className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition cursor-pointer flex flex-col gap-0.5 ${
              !selectedModel
                ? "bg-accent-soft text-accent-3 font-semibold border border-accent-line"
                : "text-ink-2 hover:bg-surface-4 hover:text-ink"
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span>Auto (catalog default)</span>
              <span className="text-[10px] text-ok font-mono">Default</span>
            </div>
            <span className="text-[10px] text-dim font-normal">
              Uses the catalog's default reasoning model, and follows it when the catalog changes.
            </span>
          </button>

          {groupedModels.length === 0 ? (
            <div className="py-6 text-center text-xs text-dim">
              No models matching "{searchQuery}"
            </div>
          ) : (
            groupedModels.map((group) => (
              <div key={group.provider} className="space-y-0.5">
                <div className="px-2.5 pt-1.5 pb-0.5 flex items-center justify-between text-[10px] font-semibold tracking-wider uppercase text-dim select-none">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${getProviderDotColor(
                        group.provider
                      )}`}
                    />
                    <span>{group.label}</span>
                  </span>
                  <span className="font-mono text-[9px] text-dim">
                    {group.models.length}
                  </span>
                </div>
                {group.models.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(m.id);
                      onClose();
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer flex items-center justify-between ${
                      selectedModel === m.id
                        ? "bg-accent-soft text-accent-3 font-semibold"
                        : "text-ink-2 hover:bg-surface-4 hover:text-ink"
                    }`}
                  >
                    <span className="truncate">{m.id}</span>
                    {m.reasoning && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-ok-soft text-ok shrink-0 ml-2">
                        Think
                      </span>
                    )}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
