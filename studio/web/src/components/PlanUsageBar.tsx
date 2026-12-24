import { useEffect, useRef, useState } from "react";
import { ArrowRight, Info, PanelLeft, PanelRight, RefreshCw, X } from "lucide-react";
import {
  isCliAccountModel,
  type CliAccountProvider,
  type ModelRouting,
  type PlanUsageGroup,
} from "../types/studio";

export interface PlanUsageBarProps {
  planUsage: PlanUsageGroup[];
  cliAccounts: CliAccountProvider[];
  modelRouting: ModelRouting;
  projectSpendUsd: number;
  spendCapUsd: number;
  onRefreshUsage: () => void;
  onOpenAccounts: () => void;
  backendConnected?: boolean;
  rendererLabel?: string;
  leftSidebarOpen?: boolean;
  onToggleLeftSidebar?: () => void;
  rightSidebarOpen?: boolean;
  onToggleRightSidebar?: () => void;
  lastSavedAt?: string | null;
}

type DisplayMode = "left" | "used";

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function fillColorClass(remainingPct: number): string {
  if (remainingPct >= 50) return "bg-[#3fb950]";
  if (remainingPct >= 20) return "bg-[#d29922]";
  return "bg-[#f85149]";
}

function textColorClass(remainingPct: number): string {
  if (remainingPct >= 50) return "text-[#3fb950]";
  if (remainingPct >= 20) return "text-[#d29922]";
  return "text-[#f85149]";
}

function provenanceCommand(providerId: PlanUsageGroup["providerId"]): string {
  return providerId === "antigravity_cli" ? "agy usage --json" : "claude auth status";
}

export function PlanUsageBar({
  planUsage,
  cliAccounts,
  modelRouting,
  projectSpendUsd,
  spendCapUsd,
  onRefreshUsage,
  onOpenAccounts,
  backendConnected = false,
  rendererLabel,
  leftSidebarOpen,
  onToggleLeftSidebar,
  rightSidebarOpen,
  onToggleRightSidebar,
  lastSavedAt = null,
}: PlanUsageBarProps) {
  const [displayMode, setDisplayMode] = useState<DisplayMode>("left");
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const containerRef = useRef<HTMLElement | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  const activeGroup = openGroupId
    ? planUsage.find((g) => g.id === openGroupId) ?? null
    : null;
  const activeAccount = activeGroup
    ? cliAccounts.find((a) => a.id === activeGroup.providerId)
    : undefined;

  const routedValues = Object.values(modelRouting).filter((v) => v.trim().length > 0);
  const allCliQuota = routedValues.length > 0 && routedValues.every(isCliAccountModel);
  const nearCap = spendCapUsd > 0 && projectSpendUsd / spendCapUsd >= 0.8;

  useEffect(() => {
    if (!openGroupId) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenGroupId(null);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openGroupId]);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
    };
  }, []);

  const triggerRefresh = () => {
    setIsRefreshing(true);
    onRefreshUsage();
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      setIsRefreshing(false);
      refreshTimerRef.current = null;
    }, 650);
  };

  return (
    <footer
      ref={containerRef}
      className="h-[28px] shrink-0 px-2.5 border-t border-[#2b2b2b] bg-[#141414] flex items-center justify-between gap-3 studio-mono text-[10.5px] relative select-none z-30"
    >
      {/* LEFT side: Usage Remaining & Quotas + Left|Used toggle + Spend badge + Refresh */}
      <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
        {planUsage.length === 0 && (
          <button
            type="button"
            onClick={onOpenAccounts}
            className="text-[#9d9d9d] hover:text-[#e5e5e5] px-2 h-[20px] rounded transition cursor-pointer shrink-0"
            title="Connect CLI accounts in Settings"
          >
            No CLI quotas connected
          </button>
        )}

        {planUsage.map((group) => {
          const acc = cliAccounts.find((a) => a.id === group.providerId);
          const isApiKey = group.mode === "api_key";
          const signedIn = Boolean(acc?.signedIn);
          const isOpen = openGroupId === group.id;

          if (isApiKey) {
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setOpenGroupId(isOpen ? null : group.id)}
                className={`flex items-center gap-1.5 px-2 h-[20px] rounded border transition shrink-0 cursor-pointer ${
                  isOpen
                    ? "bg-[#d29922]/15 border-[#d29922]/45 text-[#d29922]"
                    : "bg-transparent border-transparent text-[#d29922] hover:bg-[#d29922]/10 hover:border-[#d29922]/25"
                }`}
                title={group.authNote || `${group.title}: API Key`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#d29922]" />
                <span>{group.title}: API Key</span>
              </button>
            );
          }

          if (!signedIn) {
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setOpenGroupId(isOpen ? null : group.id)}
                className={`flex items-center gap-1.5 px-2 h-[20px] rounded border transition shrink-0 cursor-pointer ${
                  isOpen
                    ? "bg-[#252526] border-[#383838] text-[#cccccc]"
                    : "bg-transparent border-transparent text-[#6e6e6e] hover:text-[#9d9d9d] hover:bg-[#1e1e1e]"
                }`}
                title={`${group.title} — Signed out (click for details)`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#6e6e6e]" />
                <span>{group.title}: Signed out</span>
              </button>
            );
          }

          return (
            <button
              key={group.id}
              type="button"
              onClick={() => setOpenGroupId(isOpen ? null : group.id)}
              className={`flex items-center gap-2 px-2 h-[20px] rounded border transition shrink-0 cursor-pointer ${
                isOpen
                  ? "bg-[#252526] border-[#383838] text-[#e5e5e5]"
                  : "bg-transparent border-transparent text-[#cccccc] hover:bg-[#1f1f1f] hover:border-[#2b2b2b]"
              }`}
              title={`${group.title} (${group.modelsHint}) — click for quota details`}
            >
              <span className="font-semibold text-[#e5e5e5]">{group.title}</span>
              {group.buckets && group.buckets.length > 0 && (
                <span className="flex items-center gap-2">
                  {group.buckets.map((b) => {
                    const remaining = clampPct(b.remainingPct);
                    const displayed = displayMode === "left" ? remaining : 100 - remaining;
                    return (
                      <span key={b.id} className="flex items-center gap-1">
                        <span className="text-[#9d9d9d]">{b.label}</span>
                        <span className="w-9 h-[5px] rounded-full bg-[#252526] overflow-hidden inline-flex">
                          <span
                            className={`h-full rounded-full transition-all duration-300 ${fillColorClass(
                              remaining,
                            )}`}
                            style={{ width: `${displayed}%` }}
                          />
                        </span>
                        <span className={`tabular-nums ${textColorClass(remaining)}`}>
                          {displayed}%
                        </span>
                      </span>
                    );
                  })}
                </span>
              )}
            </button>
          );
        })}

        <span className="h-3 w-px bg-[#2b2b2b] shrink-0 mx-0.5" aria-hidden="true" />

        {/* Left | Used toggle */}
        <div
          className="inline-flex items-center rounded bg-[#1e1e1e] border border-[#2b2b2b] p-[1px] shrink-0"
          role="group"
          aria-label="Quota display mode"
        >
          <button
            type="button"
            onClick={() => setDisplayMode("left")}
            className={`px-1.5 h-[16px] rounded-[2px] transition cursor-pointer ${
              displayMode === "left"
                ? "bg-[#2a2d2e] text-[#e5e5e5] font-semibold"
                : "text-[#9d9d9d] hover:text-[#cccccc]"
            }`}
          >
            Left
          </button>
          <button
            type="button"
            onClick={() => setDisplayMode("used")}
            className={`px-1.5 h-[16px] rounded-[2px] transition cursor-pointer ${
              displayMode === "used"
                ? "bg-[#2a2d2e] text-[#e5e5e5] font-semibold"
                : "text-[#9d9d9d] hover:text-[#cccccc]"
            }`}
          >
            Used
          </button>
        </div>

        {/* Spend summary badge */}
        <button
          type="button"
          onClick={onOpenAccounts}
          title={`Codegen: ${modelRouting.codegen || "Unset"} · QA: ${modelRouting.visionQa || "Unset"} (click to manage accounts)`}
          className={`inline-flex items-center gap-1 px-2 h-[19px] rounded border transition shrink-0 cursor-pointer ${
            allCliQuota
              ? "bg-[#3fb950]/10 border-[#3fb950]/30 text-[#3fb950] hover:bg-[#3fb950]/15"
              : nearCap
                ? "bg-[#d29922]/12 border-[#d29922]/40 text-[#d29922]"
                : "bg-[#1e1e1e] border-[#2b2b2b] text-[#cccccc] hover:text-[#e5e5e5] hover:bg-[#2a2d2e]"
          }`}
        >
          <span
            className={`w-[5px] h-[5px] rounded-full ${
              allCliQuota
                ? "bg-[#3fb950]"
                : nearCap
                  ? "bg-[#d29922]"
                  : "bg-[#9d9d9d]"
            }`}
          />
          <span className="tabular-nums">
            {allCliQuota
              ? "$0.00 API"
              : `$${projectSpendUsd.toFixed(2)} / $${spendCapUsd.toFixed(2)}`}
          </span>
        </button>

        {/* Refresh button */}
        <button
          type="button"
          onClick={triggerRefresh}
          className="w-[20px] h-[20px] rounded flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition cursor-pointer shrink-0"
          title="Refresh CLI quota status"
          aria-label="Refresh CLI quota status"
        >
          <RefreshCw className={`w-3 h-3 ${isRefreshing ? "animate-spin text-[#3fb950]" : ""}`} />
        </button>
      </div>

      {/* RIGHT side: studio-server status, renderer label, sidebar toggle pills, auto-saved time */}
      <div className="flex items-center gap-2 shrink-0 text-[#9d9d9d]">
        <span
          className="inline-flex items-center gap-1.5 text-[#cccccc]"
          title={backendConnected ? "Connected to local studio-server" : "Running in browser-local mode"}
        >
          <span
            className={`w-[6px] h-[6px] rounded-full ${
              backendConnected ? "bg-[#3fb950]" : "bg-[#3794ff]"
            }`}
          />
          <span>{backendConnected ? "studio-server" : "Local"}</span>
        </span>

        {rendererLabel && (
          <>
            <span className="h-3 w-px bg-[#2b2b2b]" aria-hidden="true" />
            <span className="text-[#cccccc] hidden md:inline">{rendererLabel}</span>
          </>
        )}

        {(onToggleLeftSidebar || onToggleRightSidebar) && (
          <>
            <span className="h-3 w-px bg-[#2b2b2b] hidden sm:inline-block" aria-hidden="true" />
            <div className="hidden sm:inline-flex items-center gap-1">
              {onToggleLeftSidebar && (
                <button
                  type="button"
                  onClick={onToggleLeftSidebar}
                  title="Toggle Left Sidebar (⌘B)"
                  className={`inline-flex items-center gap-1 px-1.5 h-[19px] rounded border transition cursor-pointer ${
                    leftSidebarOpen
                      ? "bg-[#252526] border-[#383838] text-[#e5e5e5]"
                      : "bg-transparent border-transparent text-[#9d9d9d] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
                  }`}
                >
                  <PanelLeft className="w-2.5 h-2.5" />
                  <span>⌘B Left</span>
                </button>
              )}
              {onToggleRightSidebar && (
                <button
                  type="button"
                  onClick={onToggleRightSidebar}
                  title="Toggle Right Sidebar (⌘\)"
                  className={`inline-flex items-center gap-1 px-1.5 h-[19px] rounded border transition cursor-pointer ${
                    rightSidebarOpen
                      ? "bg-[#252526] border-[#383838] text-[#e5e5e5]"
                      : "bg-transparent border-transparent text-[#9d9d9d] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
                  }`}
                >
                  <PanelRight className="w-2.5 h-2.5" />
                  <span>⌘\ Right</span>
                </button>
              )}
            </div>
          </>
        )}

        {lastSavedAt && (
          <>
            <span className="h-3 w-px bg-[#2b2b2b] hidden lg:inline-block" aria-hidden="true" />
            <span className="hidden lg:inline text-[#6e6e6e] tabular-nums">
              Auto-saved {lastSavedAt}
            </span>
          </>
        )}
      </div>

      {/* Popover anchored cleanly on the LEFT above the bottom bar */}
      {activeGroup && (
        <div
          role="dialog"
          aria-label={`${activeGroup.title} quota details`}
          className="fixed bottom-[34px] left-2.5 w-[348px] max-w-[calc(100vw-1.25rem)] rounded-lg border border-[#383838] bg-[#1f1f1f] shadow-2xl shadow-black/70 p-3.5 text-[11px] text-[#cccccc] z-50"
        >
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#2b2b2b]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-bold text-[#e5e5e5] font-sans tracking-tight">
                  {activeGroup.title}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] uppercase tracking-wider font-semibold border ${
                    activeGroup.mode === "api_key"
                      ? "bg-[#d29922]/15 text-[#d29922] border-[#d29922]/35"
                      : activeAccount?.signedIn
                        ? "bg-[#3fb950]/12 text-[#3fb950] border-[#3fb950]/30"
                        : "bg-[#252526] text-[#9d9d9d] border-[#383838]"
                  }`}
                >
                  {activeGroup.mode === "api_key"
                    ? "API Key"
                    : activeAccount?.signedIn
                      ? "Signed in"
                      : "Signed out"}
                </span>
              </div>
              <p className="mt-1 text-[10.5px] text-[#9d9d9d] font-sans leading-snug">
                {activeGroup.modelsHint}
              </p>
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-[10px] text-[#6e6e6e]">
                <span>Source:</span>
                <code className="px-1.5 py-0.5 rounded bg-[#181818] border border-[#2b2b2b] text-[#cccccc]">
                  {provenanceCommand(activeGroup.providerId)}
                </code>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenGroupId(null)}
              className="p-1 rounded text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition cursor-pointer shrink-0"
              aria-label="Close quota popover"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="py-3 space-y-2.5">
            {activeGroup.mode !== "api_key" &&
            activeGroup.buckets &&
            activeGroup.buckets.length > 0 ? (
              activeGroup.buckets.map((b) => {
                const remaining = clampPct(b.remainingPct);
                const used = 100 - remaining;
                const fillPct = displayMode === "left" ? remaining : used;
                return (
                  <div key={b.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-semibold text-[#e5e5e5]">
                        {b.window === "5h" ? "5-hour window" : "Weekly window"}{" "}
                        <span className="text-[#9d9d9d] font-normal">({b.label})</span>
                      </span>
                      <span className="text-[#9d9d9d] tabular-nums">
                        resets in <span className="text-[#cccccc]">{b.resetLabel}</span>
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#252526] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${fillColorClass(
                          remaining,
                        )}`}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] tabular-nums">
                      <span className={textColorClass(remaining)}>{remaining}% left</span>
                      <span className="text-[#9d9d9d]">{used}% used</span>
                    </div>
                  </div>
                );
              })
            ) : activeGroup.mode !== "api_key" ? (
              <div className="text-[10.5px] text-[#9d9d9d] py-1">
                No quota buckets reported for this provider.
              </div>
            ) : null}

            {activeGroup.authNote && (
              <div className="flex items-start gap-2 rounded bg-[#181818] border border-[#2b2b2b] px-2.5 py-2 text-[10px] text-[#9d9d9d] font-sans leading-relaxed">
                <Info className="w-3.5 h-3.5 text-[#9d9d9d] shrink-0 mt-0.5" />
                <span>{activeGroup.authNote}</span>
              </div>
            )}

            <div className="flex flex-col gap-1 rounded bg-[#181818] border border-[#2b2b2b] px-2.5 py-2 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-[#9d9d9d] font-sans">Direct BYO API spend:</span>
                <span className="tabular-nums text-[#e5e5e5] font-semibold">
                  ${projectSpendUsd.toFixed(2)}{" "}
                  <span className="text-[#9d9d9d] font-normal">/ ${spendCapUsd.toFixed(2)}</span>
                </span>
              </div>
              <div className="text-[#6e6e6e] truncate">
                Codegen: <span className="text-[#cccccc]">{modelRouting.codegen || "Unset"}</span> · QA:{" "}
                <span className="text-[#cccccc]">{modelRouting.visionQa || "Unset"}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#2b2b2b]">
            <button
              type="button"
              onClick={triggerRefresh}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#383838] bg-[#252526] hover:bg-[#2a2d2e] text-[#e5e5e5] transition cursor-pointer font-sans text-[11px] font-medium"
            >
              <RefreshCw
                className={`w-3 h-3 ${isRefreshing ? "animate-spin text-[#3fb950]" : ""}`}
              />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenGroupId(null);
                onOpenAccounts();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#3794ff] hover:bg-[#4ea1ff] text-white transition cursor-pointer font-sans text-[11px] font-semibold"
            >
              <span>Manage Accounts</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </footer>
  );
}
