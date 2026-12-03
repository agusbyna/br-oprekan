import { PanelLeft, Sun, Moon } from "lucide-preact";
import type { DaemonStatus } from "../../types";
import { UpdateNotice } from "./UpdateNotice";

export type NavTab = "models" | "agent" | "relay" | "playground" | "activity" | "logs" | "settings";

interface AppHeaderProps {
  status: DaemonStatus | null;
  loadingStatus: boolean;
  daemonAddress: string;
  isConnected: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
}

export function AppHeader({
  status,
  loadingStatus,
  daemonAddress,
  isConnected,
  sidebarOpen,
  onToggleSidebar,
  theme,
  onToggleTheme,
}: AppHeaderProps) {
  let statusTextColor = "text-muted";
  let statusLabel = "Connecting...";

  if (isConnected) {
    statusTextColor = "text-ok";
    statusLabel = "Connected";
  } else if (!loadingStatus && !status) {
    statusTextColor = "text-danger";
    statusLabel = "Disconnected";
  }

  return (
    <header className="fixed top-0 left-0 right-0 z-40 w-full h-14 bg-header border-b border-line shadow-header">
      <div className="w-full h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Sidebar Toggle + Brand */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={sidebarOpen}
            aria-controls="app-sidebar"
            className="hidden md:flex p-1.5 sm:p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-4 border border-transparent hover:border-line-strong transition cursor-pointer min-h-10 min-w-10 items-center justify-center shrink-0"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <img
            src="/favicon.png"
            alt="Bansos Router"
            className="h-6 w-6 rounded-md border border-line-strong shrink-0"
          />
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-sm tracking-tight text-ink truncate">
              Bansos Router
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-surface-4 text-muted border border-line-strong font-mono shrink-0">
              v{__APP_VERSION__}
            </span>
            {status?.update?.hasUpdate && <UpdateNotice current={status.update.current} latest={status.update.latest} />}
          </div>
        </div>

        {/* Right: Status Indicator + Theme Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            className="h-8 w-8 sm:h-8.5 sm:w-8.5 flex items-center justify-center rounded-lg bg-surface-2 hover:bg-surface-3 border border-line-strong text-muted hover:text-ink transition cursor-pointer"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-warn" /> : <Moon className="h-4 w-4 text-accent" />}
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-surface-2 border border-line-strong text-xs shadow-xs">
            <span className="hidden sm:inline font-mono text-ink-2 text-[11px] sm:text-[12px] tracking-tight">
              {daemonAddress}
            </span>
            <span className="inline-flex items-center sm:pl-2 sm:border-l border-line-strong">
              <span className={`text-[11px] sm:text-xs font-medium ${statusTextColor}`}>
                {statusLabel}
              </span>
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
