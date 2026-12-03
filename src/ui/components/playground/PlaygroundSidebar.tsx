import { ChevronDown, ChevronRight, Brain, Eye, Search } from "lucide-preact";
import type { ModelItem, WireProtocol } from "../../types";
import { formatProviderLabel } from "../../utils/playground";

interface PlaygroundSidebarProps {
  models: ModelItem[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  activeModelObj?: ModelItem;
  modelDropdownOpen: boolean;
  onToggleModelDropdown: () => void;
  onCloseModelDropdown: () => void;
  modelSearchQuery: string;
  onModelSearchQueryChange: (q: string) => void;
  groupedModels: Array<{ provider: string; label: string; models: ModelItem[] }>;
  selectedProtocol: WireProtocol;
  onSelectProtocol: (protocol: WireProtocol) => void;
  getEndpointLabel: (protocol: WireProtocol) => string;
  showSystemPrompt: boolean;
  onToggleSystemPrompt: () => void;
  systemPrompt: string;
  onSystemPromptChange: (val: string) => void;
  daemonPort: number;
  messageCount: number;
}

export function PlaygroundSidebar({
  selectedModel,
  onSelectModel,
  activeModelObj,
  modelDropdownOpen,
  onToggleModelDropdown,
  onCloseModelDropdown,
  modelSearchQuery,
  onModelSearchQueryChange,
  groupedModels,
  selectedProtocol,
  onSelectProtocol,
  getEndpointLabel,
  showSystemPrompt,
  onToggleSystemPrompt,
  systemPrompt,
  onSystemPromptChange,
  daemonPort,
  messageCount,
}: PlaygroundSidebarProps) {
  const endpointHost = typeof window !== "undefined" && window.location.host
    ? (window.location.hostname === "localhost" ? `127.0.0.1:${window.location.port || daemonPort}` : window.location.host)
    : `127.0.0.1:${daemonPort}`;
  return (
    <div className="lg:col-span-4 h-full min-h-0 overflow-y-auto no-scrollbar space-y-3">
      <div className="rounded-xl border border-line bg-surface p-3.5 sm:p-4 shadow-xs space-y-4">
        {/* Model Selector Dropdown */}
        <div className="space-y-1.5">
          <span className="text-[10px] sm:text-[11px] font-semibold text-dim uppercase tracking-wider block">
            Active Model
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={onToggleModelDropdown}
              className="w-full min-h-10.5 flex items-center justify-between bg-inset hover:bg-surface-2 border border-line hover:border-line-hover rounded-lg px-3 py-2 text-xs font-mono text-ink transition cursor-pointer"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="font-semibold truncate">{selectedModel || "Select Model..."}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {activeModelObj?.reasoning && (
                    <span className="p-0.5 text-info" title="Reasoning">
                      <Brain className="h-3 w-3" />
                    </span>
                  )}
                  {Array.isArray(activeModelObj?.input) && activeModelObj.input.includes("image") && (
                    <span className="p-0.5 text-ok" title="Vision">
                      <Eye className="h-3 w-3" />
                    </span>
                  )}
                </div>
              </div>
              <ChevronDown
                className={`h-3.5 w-3.5 text-dim shrink-0 transition-transform duration-150 ${
                  modelDropdownOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {modelDropdownOpen && (
              <>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Close model dropdown"
                  className="fixed inset-0 z-20 cursor-default bg-transparent border-0"
                  onClick={onCloseModelDropdown}
                />
                <div className="absolute left-0 right-0 mt-1.5 max-h-72 rounded-xl bg-surface border border-line shadow-2xl z-30 flex flex-col overflow-hidden">
                  <div className="p-2 border-b border-line shrink-0">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-dim" />
                      <input
                        type="text"
                        value={modelSearchQuery}
                        onInput={(e) => onModelSearchQueryChange((e.target as HTMLInputElement).value)}
                        placeholder="Search models..."
                        className="w-full pl-8 pr-3 py-1.5 bg-inset border border-line rounded-md text-xs text-ink placeholder-hint focus:outline-none focus:border-accent"
                      />
                    </div>
                  </div>

                  <div className="overflow-y-auto p-1.5 space-y-2 flex-1">
                    {groupedModels.length === 0 ? (
                      <div className="py-6 text-center text-xs text-dim">
                        No models matching "{modelSearchQuery}"
                      </div>
                    ) : (
                      groupedModels.map((group) => (
                        <div key={group.provider} className="space-y-0.5">
                          <div className="px-2 pt-1 pb-0.5 flex items-center justify-between text-[10px] font-semibold tracking-wider uppercase text-dim select-none">
                            <span className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                  group.provider === "zen"
                                    ? "bg-blue-400"
                                    : group.provider === "kilo"
                                    ? "bg-purple-400"
                                    : group.provider === "llm7"
                                    ? "bg-emerald-400"
                                    : group.provider === "ovh"
                                    ? "bg-amber-400"
                                    : "bg-zinc-400"
                                }`}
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
                                onCloseModelDropdown();
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono transition flex items-center justify-between cursor-pointer ${
                                selectedModel === m.id
                                  ? "bg-accent-soft text-accent-3 font-semibold"
                                  : "text-ink-2 hover:bg-surface-4 hover:text-ink"
                              }`}
                            >
                              <div className="flex flex-col truncate pr-2">
                                <span className="truncate">{m.id}</span>
                                {m.name && m.name !== m.id && (
                                  <span className="text-[10px] text-dim font-sans truncate">{m.name}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0 ml-2">
                                {m.reasoning && (
                                  <span className="p-0.5 text-info" title="Reasoning">
                                    <Brain className="h-3 w-3" />
                                  </span>
                                )}
                                {Array.isArray(m.input) && m.input.includes("image") && (
                                  <span className="p-0.5 text-ok" title="Vision">
                                    <Eye className="h-3 w-3" />
                                  </span>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Protocol Selector */}
        <div className="space-y-1.5">
          <span className="text-[10px] sm:text-[11px] font-semibold text-dim uppercase tracking-wider flex items-center justify-between">
            <span>API Protocol</span>
            <span className="text-[10px] text-accent-3 font-mono lowercase truncate ml-2">
              {getEndpointLabel(selectedProtocol)}
            </span>
          </span>

          <div className="grid grid-cols-3 gap-1 bg-inset p-1 rounded-lg border border-line">
            <button
              type="button"
              onClick={() => onSelectProtocol("chat")}
              className={`py-1.5 px-1 rounded text-center text-xs font-medium transition cursor-pointer truncate ${
                selectedProtocol === "chat"
                  ? "bg-accent text-on-accent shadow-xs"
                  : "text-dim hover:text-ink"
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => onSelectProtocol("responses")}
              className={`py-1.5 px-1 rounded text-center text-xs font-medium transition cursor-pointer truncate ${
                selectedProtocol === "responses"
                  ? "bg-accent text-on-accent shadow-xs"
                  : "text-dim hover:text-ink"
              }`}
            >
              Responses
            </button>
            <button
              type="button"
              onClick={() => onSelectProtocol("anthropic")}
              className={`py-1.5 px-1 rounded text-center text-xs font-medium transition cursor-pointer truncate ${
                selectedProtocol === "anthropic"
                  ? "bg-accent text-on-accent shadow-xs"
                  : "text-dim hover:text-ink"
              }`}
            >
              Anthropic
            </button>
          </div>
        </div>

        {/* Optional System Prompt Accordion */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onToggleSystemPrompt}
              className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold text-dim uppercase tracking-wider hover:text-ink transition cursor-pointer"
            >
              {showSystemPrompt ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>System Instructions</span>
            </button>
            {systemPrompt.trim() && (
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-info-soft text-info border border-info-line text-[10px] font-mono">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse shrink-0" />
                  Active
                </span>
                <button
                  type="button"
                  onClick={() => onSystemPromptChange("")}
                  className="text-[10px] text-dim hover:text-danger transition"
                  title="Clear system instructions"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {showSystemPrompt && (
            <div className="pt-1">
              <textarea
                value={systemPrompt}
                onInput={(e) => onSystemPromptChange((e.target as HTMLTextAreaElement).value)}
                placeholder="Optional persona, tone, or instructions for the model..."
                rows={4}
                className="w-full p-2.5 bg-inset border border-line rounded-lg text-xs text-ink placeholder-hint focus:outline-none focus:border-accent transition font-mono leading-relaxed"
              />
            </div>
          )}
        </div>

        {/* Chat Session Info */}
        <div className="pt-2 border-t border-line text-xs text-muted space-y-1">
          <div className="flex justify-between">
            <span>Daemon Endpoint</span>
            <span className="font-mono text-ink-2">{endpointHost}</span>
          </div>
          <div className="flex justify-between">
            <span>Active Protocol</span>
            <span className="font-mono text-accent-3 capitalize">{selectedProtocol}</span>
          </div>
          <div className="flex justify-between">
            <span>Messages</span>
            <span className="font-mono text-accent-3">{messageCount}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
