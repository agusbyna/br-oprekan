import { Bot, User, Brain, ChevronDown, Check, Copy, AlertCircle } from "lucide-preact";
import type { ChatMessage } from "../../types";

interface PlaygroundMessageListProps {
  messages: ChatMessage[];
  isLoading: boolean;
  selectedModel: string;
  pendingModel?: string | null;
  pendingProtocol?: string | null;
  liveReasoning: string;
  liveContent: string;
  globalError: string | null;
  openReasoningMap: Record<number, boolean>;
  onToggleReasoning: (idx: number) => void;
  copiedMsgIdx: number | null;
  onCopyMessage: (content: string, idx: number) => void;
}

export function PlaygroundMessageList({
  messages,
  isLoading,
  selectedModel,
  pendingModel,
  pendingProtocol,
  liveReasoning,
  liveContent,
  globalError,
  openReasoningMap,
  onToggleReasoning,
  copiedMsgIdx,
  onCopyMessage,
}: PlaygroundMessageListProps) {
  if (messages.length === 0 && !isLoading) {
    return (
      <div className="flex-1 my-auto flex flex-col items-center justify-center text-center text-dim space-y-3 px-4 py-8">
        <div className="p-3 rounded-2xl bg-inset border border-line text-ok shadow-inner">
          <Bot className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>
        <div className="space-y-1">
          <span className="text-ink font-medium block text-xs sm:text-sm">Start a conversation</span>
          <span className="text-xs text-dim max-w-sm block">
            Type a message below to start chatting with the selected model.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {messages.map((msg, idx) => (
        <div
          key={`msg-${idx}-${msg.role}`}
          className={`flex flex-col space-y-2 rounded-xl p-3 sm:p-3.5 border transition ${
            msg.role === "user"
              ? "bg-selected border-accent-line ml-1.5 sm:ml-8"
              : "bg-header border-line mr-1.5 sm:mr-8"
          }`}
        >
          {/* Author */}
          <div className="flex items-center justify-between text-[11px] gap-2">
            <div className="flex items-center gap-1.5 font-semibold min-w-0">
              {msg.role === "user" ? (
                <>
                  <User className="h-3.5 w-3.5 text-accent-3 shrink-0" />
                  <span className="text-accent-3">You</span>
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5 text-ok shrink-0" />
                  <span className="text-ink truncate">{msg.model ?? selectedModel}</span>
                  {msg.protocol && (
                    <span className="px-1 rounded bg-surface-2 border border-line text-[10px] font-mono font-normal text-muted shrink-0">
                      {msg.protocol}
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2 text-dim font-mono text-[10px] shrink-0">
              {msg.metrics && (
                <span className="hidden sm:inline">
                  {msg.metrics.totalMs}ms • {msg.metrics.tokenCount} tokens
                  {msg.metrics.tokensPerSec ? ` • ${msg.metrics.tokensPerSec} t/s` : ""}
                </span>
              )}
              <button
                type="button"
                onClick={() => onCopyMessage(msg.content, idx)}
                className="text-dim hover:text-ink p-1 rounded transition cursor-pointer"
                title="Copy message text"
                aria-label="Copy message text"
              >
                {copiedMsgIdx === idx ? (
                  <Check className="h-3 w-3 text-ok" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>
          </div>

          {/* Thinking */}
          {msg.reasoning && (
            <div className="rounded-lg border border-line bg-inset overflow-hidden text-[11px]">
              <button
                type="button"
                onClick={() => onToggleReasoning(idx)}
                className="w-full flex items-center justify-between px-3 py-1.5 bg-surface text-info hover:bg-surface-3 transition cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <Brain className="h-3 w-3 shrink-0 text-info" />
                  <span>Thinking Process</span>
                </div>
                <ChevronDown
                  className={`h-3 w-3 text-dim shrink-0 transition-transform duration-150 ${
                    openReasoningMap[idx] === false ? "" : "rotate-180"
                  }`}
                />
              </button>
              {openReasoningMap[idx] !== false && (
                <div className="p-3 text-dim whitespace-pre-wrap leading-relaxed border-t border-line bg-page-deep">
                  {msg.reasoning}
                </div>
              )}
            </div>
          )}
          {/* Attached images */}
          {msg.images && msg.images.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {msg.images.map((img, imgIdx) => (
                <img
                  key={imgIdx}
                  src={img}
                  alt="Attached image"
                  className="max-h-48 max-w-xs rounded-lg border border-line-strong object-contain bg-black/40"
                />
              ))}
            </div>
          )}

          {/* Content */}
          <div className="text-ink whitespace-pre-wrap break-words leading-relaxed text-xs">
            {msg.content}
          </div>

          {msg.error && (
            <div className="p-2 rounded bg-danger-soft border border-danger-line text-danger text-[11px] flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 text-danger shrink-0" />
              <span>{msg.error}</span>
            </div>
          )}
        </div>
      ))}

      {/* Live streaming message */}
      {isLoading && (
        <div className="flex flex-col space-y-2 rounded-xl p-3 sm:p-3.5 border bg-surface border-line-strong mr-1.5 sm:mr-8 transition">
          <div className="flex items-center gap-1.5 font-semibold text-[11px]">
            <Bot className="h-3.5 w-3.5 text-ok shrink-0" />
            <span className="text-ink truncate">{pendingModel ?? selectedModel}</span>
            {pendingProtocol && (
              <span className="px-1 rounded bg-surface-2 border border-line text-[10px] font-mono font-normal text-muted shrink-0">
                {pendingProtocol}
              </span>
            )}
          </div>

          {/* Live thinking */}
          {liveReasoning && (
            <div className="rounded-lg border border-line-strong bg-surface overflow-hidden text-[11px]">
              <div className="px-3 py-1.5 bg-surface-4 text-ok flex items-center gap-1.5 font-medium">
                <Brain className="h-3 w-3 shrink-0 text-info" />
                <span>Thinking...</span>
              </div>
              <div className="p-3 text-dim whitespace-pre-wrap leading-relaxed border-t border-line-strong bg-inset">
                {liveReasoning}
              </div>
            </div>
          )}

          {/* Live content */}
          {liveContent && (
            <div className="text-ink whitespace-pre-wrap break-words leading-relaxed text-xs">
              {liveContent}
              <span className="inline-block w-2 h-3.5 ml-1 bg-accent-2 animate-pulse align-middle" />
            </div>
          )}
          {!liveContent && !liveReasoning && (
            <div className="py-2.5 flex items-center gap-2 text-xs text-dim">
              <span className="flex gap-1 items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-accent-2 animate-pulse" />
                <span className="w-1.5 h-1.5 rounded-full bg-accent-2 animate-pulse [animation-delay:200ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-accent-2 animate-pulse [animation-delay:400ms]" />
              </span>
              <span className="font-sans text-[11px] text-muted">Generating response...</span>
            </div>
          )}
        </div>
      )}

      {globalError && (
        <div className="p-3 rounded-lg bg-danger-soft border border-danger-line text-danger flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-danger" />
          <div className="space-y-1 min-w-0">
            <div className="font-semibold text-ink">Generation Error</div>
            <div className="text-xs break-all">{globalError}</div>
          </div>
        </div>
      )}
    </div>
  );
}
