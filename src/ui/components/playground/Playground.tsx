import { useState, useRef, useEffect, useMemo } from "preact/hooks";
import type { ModelItem, WireProtocol } from "../../types";
import {
  MessageSquare,
  Copy,
  Check,
  Sliders,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  Code2,
} from "lucide-preact";
import { exportChatToFile, getEndpointLabel } from "../../utils/playground";
import { groupModelsByProvider } from "../../utils/agent";
import { PlaygroundParameters } from "./PlaygroundParameters";
import { PlaygroundSidebar } from "./PlaygroundSidebar";
import { PlaygroundMessageList } from "./PlaygroundMessageList";
import { PlaygroundRawViewer } from "./PlaygroundRawViewer";
import { PlaygroundInput } from "./PlaygroundInput";
import { usePlaygroundChat } from "../../hooks/usePlaygroundChat";

interface PlaygroundProps {
  models: ModelItem[];
  daemonPort: number;
}

export function Playground({ models, daemonPort }: PlaygroundProps) {
  const [selectedProtocol, setSelectedProtocol] = useState<WireProtocol>("chat");
  const [selectedModel, setSelectedModel] = useState<string>("");
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [modelSearchQuery, setModelSearchQuery] = useState("");

  const [systemPrompt, setSystemPrompt] = useState("");
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);

  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [reasoningEffort, setReasoningEffort] = useState<"auto" | "low" | "medium" | "high">("auto");
  const [stream, setStream] = useState(true);
  const [noFailover, setNoFailover] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [activeViewTab, setActiveViewTab] = useState<"rendered" | "raw">("rendered");
  const [copiedMsgIdx, setCopiedMsgIdx] = useState<number | null>(null);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const {
    userPrompt,
    setUserPrompt,
    messages,
    isLoading,
    liveReasoning,
    liveContent,
    openReasoningMap,
    rawPayload,
    rawChunks,
    globalError,
    pendingModel,
    pendingProtocol,
    handleSendMessage,
    handleStop,
    handleClearChat,
    toggleReasoning,
    attachedImages,
    onAttachImage,
    onRemoveImage,
  } = usePlaygroundChat({
    models,
    selectedModel,
    selectedProtocol,
    systemPrompt,
    temperature,
    maxTokens,
    reasoningEffort,
    stream,
    noFailover,
  });

  useEffect(() => {
    if (!selectedModel && models.length > 0) {
      const preferred = models.find(
        (m) =>
          m.id === "muse-spark-1.3-contributor-free" ||
          m.id === "nemotron-3-ultra-free" ||
          m.reasoning
      );
      setSelectedModel(preferred?.id || models[0]?.id || "");
    }
  }, [models, selectedModel]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveContent, liveReasoning]);

  const activeModelObj = useMemo(() => {
    return models.find((m) => m.id === selectedModel);
  }, [models, selectedModel]);

  const filteredModels = useMemo(() => {
    if (!modelSearchQuery.trim()) return models;
    const q = modelSearchQuery.toLowerCase();
    return models.filter((m) => m.id.toLowerCase().includes(q) || m.name?.toLowerCase().includes(q));
  }, [models, modelSearchQuery]);

  const groupedModels = useMemo(() => groupModelsByProvider(filteredModels), [filteredModels]);

  async function handleCopyMessage(content: string, idx: number) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgIdx(idx);
      setTimeout(() => setCopiedMsgIdx((curr) => (curr === idx ? null : curr)), 2000);
    } catch {
      // Clipboard write failed
    }
  }

  async function handleCopyRaw(customText?: string) {
    const textToCopy = customText ?? rawPayload;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 2000);
    } catch {
      // Clipboard write failed
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col space-y-3">
      {/* Header */}
      <div className="shrink-0 rounded-xl border border-line bg-surface p-3 sm:p-4 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-ink tracking-tight">
              Model Playground
            </h2>
            <p className="text-xs text-dim">
              Chat with models, experiment with prompts, and inspect live responses.
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto justify-start sm:justify-end">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => exportChatToFile(messages, "markdown", selectedModel, selectedProtocol)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-4 hover:bg-surface-5 border border-line-strong text-xs font-medium text-ink-2 hover:text-ink transition cursor-pointer shrink-0"
                title="Export conversation as Markdown"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>Export (Markdown)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettings(!showSettings)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer shrink-0 ${
                showSettings
                  ? "bg-accent-soft text-accent-3 border-accent-line"
                  : "bg-surface-4 text-ink-2 border-line-strong hover:text-ink"
              }`}
            >
              <Sliders className="h-3.5 w-3.5 shrink-0" />
              <span>Parameters</span>
            </button>
            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-surface-4 hover:bg-surface-5 active:bg-surface-4 border border-line-strong text-xs font-medium text-ink-2 hover:text-ink transition cursor-pointer shrink-0"
              title="Clear all messages and start a new conversation"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>New Chat</span>
            </button>
          </div>
        </div>

        {/* Expandable Parameters Bar */}
        {showSettings && (
          <PlaygroundParameters
            temperature={temperature}
            onTemperatureChange={setTemperature}
            maxTokens={maxTokens}
            onMaxTokensChange={setMaxTokens}
            reasoningEffort={reasoningEffort}
            onReasoningEffortChange={setReasoningEffort}
            stream={stream}
            onStreamChange={setStream}
            noFailover={noFailover}
            onNoFailoverChange={setNoFailover}
          />
        )}
      </div>

      {/* Main Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
        {/* Left Side: Model Selector, Protocol & System Instructions */}
        <PlaygroundSidebar
          models={models}
          selectedModel={selectedModel}
          onSelectModel={setSelectedModel}
          activeModelObj={activeModelObj}
          modelDropdownOpen={modelDropdownOpen}
          onToggleModelDropdown={() => setModelDropdownOpen(!modelDropdownOpen)}
          onCloseModelDropdown={() => setModelDropdownOpen(false)}
          modelSearchQuery={modelSearchQuery}
          onModelSearchQueryChange={setModelSearchQuery}
          groupedModels={groupedModels}
          selectedProtocol={selectedProtocol}
          onSelectProtocol={setSelectedProtocol}
          getEndpointLabel={getEndpointLabel}
          showSystemPrompt={showSystemPrompt}
          onToggleSystemPrompt={() => setShowSystemPrompt(!showSystemPrompt)}
          systemPrompt={systemPrompt}
          onSystemPromptChange={setSystemPrompt}
          daemonPort={daemonPort}
          messageCount={messages.length}
        />

        {/* Right Side: Chat & Streaming */}
        <div className={`flex flex-col min-h-0 ${isFullscreen ? "fixed inset-0 z-50 p-3 sm:p-6 bg-page-deep/95 backdrop-blur-md" : "lg:col-span-8 h-full"}`}>
          <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-xs flex flex-col flex-1 min-h-0">
            {/* Tabs & view toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-4 py-2 sm:py-3 border-b border-line bg-inset shrink-0">
              <div className="flex items-center gap-1 bg-surface-2 p-0.5 sm:p-1 rounded-lg border border-line-strong">
                <button
                  type="button"
                  onClick={() => setActiveViewTab("rendered")}
                  className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-medium transition cursor-pointer ${
                    activeViewTab === "rendered"
                      ? "bg-accent text-on-accent shadow-xs"
                      : "text-dim hover:text-ink"
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                  <span>Conversation</span>
                  {messages.length > 0 && (
                    <span className="text-[10px] px-1 rounded bg-accent-soft font-mono text-accent-3">
                      {messages.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveViewTab("raw")}
                  className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded text-[11px] sm:text-xs font-medium transition cursor-pointer ${
                    activeViewTab === "raw"
                      ? "bg-accent text-on-accent shadow-xs"
                      : "text-dim hover:text-ink"
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Raw SSE / JSON</span>
                  {rawChunks.length > 0 && (
                    <span className="text-[10px] px-1 rounded bg-surface-4 font-mono text-muted">
                      {rawChunks.length}
                    </span>
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                {activeViewTab === "raw" && rawChunks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleCopyRaw(rawChunks.join("\n\n"))}
                    className="inline-flex items-center gap-1 text-[11px] sm:text-xs text-muted hover:text-ink px-2 py-1 rounded bg-surface-4 border border-line-strong transition cursor-pointer shrink-0"
                  >
                    {copiedRaw ? (
                      <>
                        <Check className="h-3 w-3 text-ok shrink-0" />
                        <span className="text-ok">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 shrink-0" />
                        <span>Copy Chunks</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsFullscreen(!isFullscreen)}
                  className="inline-flex items-center gap-1 text-[11px] sm:text-xs text-muted hover:text-ink px-2 py-1 rounded bg-surface-2 hover:bg-surface-3 border border-line transition cursor-pointer shrink-0"
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Chat"}
                  aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen Chat"}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline">Exit Fullscreen</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden sm:inline">Fullscreen</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Message stream */}
            <div className="flex-1 p-3 sm:p-4 overflow-y-auto min-h-0 flex flex-col font-mono text-xs">
              {activeViewTab === "rendered" ? (
                <PlaygroundMessageList
                  messages={messages}
                  isLoading={isLoading}
                  selectedModel={selectedModel}
                  pendingModel={pendingModel}
                  pendingProtocol={pendingProtocol}
                  liveReasoning={liveReasoning}
                  liveContent={liveContent}
                  globalError={globalError}
                  openReasoningMap={openReasoningMap}
                  onToggleReasoning={toggleReasoning}
                  copiedMsgIdx={copiedMsgIdx}
                  onCopyMessage={handleCopyMessage}
                />
              ) : (
                <PlaygroundRawViewer rawPayload={rawPayload} rawChunks={rawChunks} />
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Prompt input */}
            <PlaygroundInput
              userPrompt={userPrompt}
              onUserPromptChange={setUserPrompt}
              onSubmit={handleSendMessage}
              onStop={handleStop}
              isLoading={isLoading}
              supportsVision={Boolean(Array.isArray(activeModelObj?.input) && activeModelObj.input.includes("image"))}
              attachedImages={attachedImages}
              onAttachImage={onAttachImage}
              onRemoveImage={onRemoveImage}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
