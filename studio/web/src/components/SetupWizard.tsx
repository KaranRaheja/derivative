import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  Wand2,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchAccountLoginStatusApi,
  logoutAccountApi,
  startAccountLoginApi,
  type HealthResponse,
  type LiveUsageResponse,
} from "../api/studioClient";
import {
  isCliAccountModel,
  type AccountLoginStatus,
  type CliAccountProvider,
  type DiscoveredModel,
  type DiscoveredModelsResponse,
  type ModelRouting,
  type PluginHealthItem,
  type StudioSettings,
} from "../types/studio";

export interface SetupWizardProps {
  settings: StudioSettings;
  health: HealthResponse | null;
  backendConnected: boolean;
  modelsResponse: DiscoveredModelsResponse | null;
  modelsLoading: boolean;
  usageLoading: boolean;
  healthLoading: boolean;
  onUpdateSettings: (next: StudioSettings) => void;
  onApplyLiveUsage: (usage: LiveUsageResponse) => void;
  onRecheckHealth: () => Promise<void>;
  onRefreshUsage: () => Promise<void>;
  onRefreshModels: () => Promise<void>;
  onComplete: (finalSettings: StudioSettings, action: "blank" | "sample") => Promise<void>;
}

type StepId = 1 | 2 | 3 | 4;

type CliAccountId = CliAccountProvider["id"];

const STEPS: Array<{ id: StepId; label: string; subtitle: string; icon: typeof Cpu }> = [
  { id: 1, label: "Runtimes", subtitle: "System & plugins", icon: Cpu },
  { id: 2, label: "Accounts", subtitle: "Connect LLM CLIs", icon: UserCheck },
  { id: 3, label: "Models", subtitle: "Discover & route", icon: Layers },
  { id: 4, label: "Start", subtitle: "Begin creating", icon: Sparkles },
];

const ROUTING_ROLES: Array<{ key: keyof ModelRouting; label: string; hint: string }> = [
  { key: "storyboard", label: "Storyboard Agent", hint: "Plans chapters, beats, narration & cues" },
  { key: "codegen", label: "Animation Codegen", hint: "Writes Skia / Manim scene Python code" },
  { key: "visionQa", label: "Vision Frame QA", hint: "Inspects rendered keyframes for overlaps" },
  { key: "styleDesigner", label: "Style Co-Designer", hint: "Generates palettes, typography & grid kits" },
];

const FALLBACK_ACCOUNTS: Array<{
  id: CliAccountId;
  name: string;
  binary: string;
  defaultCommandHint: string;
  description: string;
}> = [
  {
    id: "antigravity_cli",
    name: "Google Antigravity",
    binary: "agy",
    defaultCommandHint: "agy login",
    description: "Use your Google Antigravity plan quota for Gemini & partner models.",
  },
  {
    id: "claude_cli",
    name: "Claude Code",
    binary: "claude",
    defaultCommandHint: "env -u ANTHROPIC_API_KEY claude auth login --claudeai",
    description: "Use your Claude subscription quota via the official Claude CLI.",
  },
];

const TERMINAL_LOGIN_STATUSES = new Set<AccountLoginStatus["status"]>([
  "succeeded",
  "failed",
  "cancelled",
]);

function modelRoleBadge(slug: string, models: DiscoveredModel[]): { label: string; cls: string } {
  if (!slug.trim()) {
    return {
      label: "Unset",
      cls: "bg-slate-400/10 border-slate-500/35 text-slate-300",
    };
  }
  const matched = models.find((m) => m.slug === slug);
  if (matched?.source === "cli" || isCliAccountModel(slug)) {
    return {
      label: "CLI Quota",
      cls: "bg-emerald-400/12 border-emerald-400/35 text-emerald-300",
    };
  }
  if (matched?.source === "local" || slug.startsWith("ollama/")) {
    return {
      label: "Local",
      cls: "bg-blue-400/12 border-blue-400/35 text-blue-300",
    };
  }
  return {
    label: "BYO API",
    cls: "bg-amber-400/12 border-amber-400/35 text-amber-300",
  };
}

function groupModelsByProvider(models: DiscoveredModel[]): Array<{
  providerLabel: string;
  items: DiscoveredModel[];
}> {
  const map = new Map<string, DiscoveredModel[]>();
  for (const m of models) {
    const key = m.providerLabel || m.provider;
    const list = map.get(key) ?? [];
    list.push(m);
    map.set(key, list);
  }
  return Array.from(map.entries()).map(([providerLabel, items]) => ({
    providerLabel,
    items: [...items].sort((a, b) => Number(b.available) - Number(a.available)),
  }));
}

function loginStatusBadge(status: AccountLoginStatus["status"]): {
  label: string;
  cls: string;
} {
  switch (status) {
    case "starting":
      return {
        label: "Starting…",
        cls: "bg-blue-400/12 border-blue-400/35 text-blue-200",
      };
    case "awaiting_browser":
      return {
        label: "Awaiting browser",
        cls: "bg-amber-400/12 border-amber-400/35 text-amber-200",
      };
    case "succeeded":
      return {
        label: "Signed in",
        cls: "bg-emerald-400/12 border-emerald-400/35 text-emerald-200",
      };
    case "failed":
      return {
        label: "Failed",
        cls: "bg-red-400/12 border-red-400/35 text-red-200",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        cls: "bg-slate-400/12 border-slate-500/35 text-slate-300",
      };
  }
}

function healthStatusIcon(status: PluginHealthItem["status"]) {
  if (status === "healthy") {
    return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
  }
  if (status === "warning") {
    return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  return <XCircle className="w-4 h-4 text-red-400 shrink-0" />;
}

function healthBadgeClass(status: PluginHealthItem["status"]) {
  if (status === "healthy") {
    return "text-emerald-300 bg-emerald-400/10 border-emerald-400/30";
  }
  if (status === "warning") {
    return "text-amber-300 bg-amber-400/10 border-amber-400/30";
  }
  return "text-red-300 bg-red-400/10 border-red-400/30";
}

export function SetupWizard({
  settings,
  health,
  backendConnected,
  modelsResponse,
  modelsLoading,
  usageLoading,
  healthLoading,
  onUpdateSettings,
  onApplyLiveUsage,
  onRecheckHealth,
  onRefreshUsage,
  onRefreshModels,
  onComplete,
}: SetupWizardProps) {
  const [step, setStep] = useState<StepId>(1);
  const [modelSearch, setModelSearch] = useState("");
  const [byoOpen, setByoOpen] = useState(false);
  const [noBrowserAgy, setNoBrowserAgy] = useState(false);
  const [loginStates, setLoginStates] = useState<Partial<Record<CliAccountId, AccountLoginStatus>>>({});
  const [loginErrors, setLoginErrors] = useState<Partial<Record<CliAccountId, string>>>({});
  const [accountBusy, setAccountBusy] = useState<Partial<Record<CliAccountId, "starting" | "checking" | "logging_out">>>({});
  const [expandedTail, setExpandedTail] = useState<Partial<Record<CliAccountId, boolean>>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [completingAction, setCompletingAction] = useState<"blank" | "sample" | null>(null);

  const pollIntervalsRef = useRef<Partial<Record<CliAccountId, number>>>({});
  const copyTimerRef = useRef<number | null>(null);

  // Clean up all polling intervals & timers on unmount
  useEffect(() => {
    const intervals = pollIntervalsRef.current;
    return () => {
      (Object.keys(intervals) as CliAccountId[]).forEach((k) => {
        const id = intervals[k];
        if (id !== undefined) {
          window.clearInterval(id);
          delete intervals[k];
        }
      });
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const stopPolling = (accountId: CliAccountId) => {
    const id = pollIntervalsRef.current[accountId];
    if (id !== undefined) {
      window.clearInterval(id);
      delete pollIntervalsRef.current[accountId];
    }
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((cur) => (cur === key ? null : cur));
      copyTimerRef.current = null;
    }, 1600);
  };

  const handleStartLogin = async (accountId: CliAccountId) => {
    stopPolling(accountId);
    setLoginErrors((prev) => ({ ...prev, [accountId]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [accountId]: "starting" }));

    try {
      const noBrowser = accountId === "antigravity_cli" ? noBrowserAgy : undefined;
      const initial = await startAccountLoginApi(accountId, noBrowser);
      setLoginStates((prev) => ({ ...prev, [accountId]: initial }));
      setAccountBusy((prev) => ({ ...prev, [accountId]: undefined }));

      if (TERMINAL_LOGIN_STATUSES.has(initial.status)) {
        if (initial.status === "succeeded") {
          await Promise.all([onRefreshUsage(), onRefreshModels()]);
        }
        return;
      }

      pollIntervalsRef.current[accountId] = window.setInterval(() => {
        void fetchAccountLoginStatusApi(initial.loginId)
          .then((status) => {
            setLoginStates((prev) => ({ ...prev, [accountId]: status }));
            if (TERMINAL_LOGIN_STATUSES.has(status.status)) {
              stopPolling(accountId);
              if (status.status === "succeeded") {
                void onRefreshUsage();
                void onRefreshModels();
              }
            }
          })
          .catch((err: unknown) => {
            stopPolling(accountId);
            setLoginErrors((prev) => ({
              ...prev,
              [accountId]:
                err instanceof Error ? err.message : "Lost connection while polling login status.",
            }));
          });
      }, 1200);
    } catch (err) {
      setAccountBusy((prev) => ({ ...prev, [accountId]: undefined }));
      setLoginErrors((prev) => ({
        ...prev,
        [accountId]:
          err instanceof Error ? err.message : "Failed to start CLI login flow.",
      }));
    }
  };

  const handleCheckStatus = async (accountId: CliAccountId) => {
    setLoginErrors((prev) => ({ ...prev, [accountId]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [accountId]: "checking" }));
    try {
      await Promise.all([onRefreshUsage(), onRefreshModels()]);
    } finally {
      setAccountBusy((prev) => ({ ...prev, [accountId]: undefined }));
    }
  };

  const handleLogout = async (accountId: CliAccountId) => {
    stopPolling(accountId);
    setLoginErrors((prev) => ({ ...prev, [accountId]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [accountId]: "logging_out" }));
    try {
      const refreshed = await logoutAccountApi(accountId);
      setLoginStates((prev) => ({ ...prev, [accountId]: undefined }));
      onApplyLiveUsage(refreshed);
      await onRefreshModels();
    } catch (err) {
      setLoginErrors((prev) => ({
        ...prev,
        [accountId]: err instanceof Error ? err.message : "Failed to sign out.",
      }));
    } finally {
      setAccountBusy((prev) => ({ ...prev, [accountId]: undefined }));
    }
  };

  const allModels = useMemo(() => modelsResponse?.models ?? [], [modelsResponse]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return allModels;
    return allModels.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        m.providerLabel.toLowerCase().includes(q) ||
        (m.family?.toLowerCase().includes(q) ?? false) ||
        m.recommendedFor.some((r) => r.toLowerCase().includes(q)),
    );
  }, [allModels, modelSearch]);

  const groupedSelectModels = useMemo(() => groupModelsByProvider(allModels), [allModels]);
  const groupedCatalogModels = useMemo(
    () => groupModelsByProvider(filteredModels),
    [filteredModels],
  );

  const handleAutoPickRecommended = () => {
    const rec = modelsResponse?.recommendedRouting;
    if (!rec) return;
    onUpdateSettings({
      ...settings,
      modelRouting: {
        storyboard: rec.storyboard || settings.modelRouting.storyboard,
        codegen: rec.codegen || settings.modelRouting.codegen,
        visionQa: rec.visionQa || settings.modelRouting.visionQa,
        styleDesigner: rec.styleDesigner || settings.modelRouting.styleDesigner,
      },
    });
  };

  const handleFinish = async (action: "blank" | "sample") => {
    setCompletingAction(action);
    try {
      const finalSettings: StudioSettings = {
        ...settings,
        setupCompleted: true,
      };
      await onComplete(finalSettings, action);
    } finally {
      setCompletingAction(null);
    }
  };

  const healthItems = settings.pluginHealth;
  const healthyCount = healthItems.filter((h) => h.status === "healthy").length;
  const warningCount = healthItems.filter((h) => h.status === "warning").length;
  const offlineCount = healthItems.filter((h) => h.status === "offline").length;

  const connectedAccounts = FALLBACK_ACCOUNTS.filter((def) =>
    settings.cliAccounts.some((a) => a.id === def.id && a.signedIn),
  );
  const availableModelCount = allModels.filter((m) => m.available).length;
  const ollamaProvider = settings.providers.find((p) => p.id === "ollama");

  return (
    <div className="min-h-screen w-screen overflow-y-auto studio-dot-bg text-[#e5e5e5] flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-[920px] rounded-2xl bg-[#181818]/96 border border-[#333333] shadow-[0_32px_96px_rgba(0,0,0,0.72)] overflow-hidden flex flex-col">
        {/* Top brand + stepper header */}
        <div className="px-6 py-5 border-b border-[#2b2b2b] bg-[#181818]/90 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#e5e5e5] text-[#141414] flex items-center justify-center studio-serif italic text-[24px] font-bold shrink-0">
                ∂
              </div>
              <div>
                <h1 className="studio-serif text-[22px] font-bold leading-tight">
                  Derivative Studio Setup
                </h1>
                <p className="text-[12.5px] text-[#9d9d9d]">
                  Verify runtimes, connect CLI accounts, and choose auto-discovered models
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 studio-mono text-[11px] px-2.5 py-1 rounded-full border ${
                backendConnected
                  ? "bg-emerald-400/10 border-emerald-400/35 text-emerald-300"
                  : "bg-amber-400/10 border-amber-400/35 text-amber-200"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  backendConnected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {backendConnected ? `Server v${health?.version ?? "live"}` : "Server offline"}
            </span>
          </div>

          {/* Step progress tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const isActive = step === s.id;
              const isDone = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                    isActive
                      ? "bg-[#262626] border-blue-400/60 text-white"
                      : isDone
                        ? "bg-[#1e1e1e] border-emerald-400/30 text-[#cccccc] hover:border-emerald-400/50"
                        : "bg-[#181818] border-[#2b2b2b] text-[#9d9d9d] hover:text-[#cccccc] hover:border-[#3c3c3c]"
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive
                        ? "bg-blue-400/20 text-blue-300"
                        : isDone
                          ? "bg-emerald-400/15 text-emerald-300"
                          : "bg-[#222222] text-[#858585]"
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold leading-tight truncate">
                      {s.id}. {s.label}
                    </div>
                    <div className="text-[10.5px] text-[#858585] truncate">
                      {s.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main step content */}
        <div className="px-6 py-6 min-h-[380px] max-h-[60vh] overflow-y-auto studio-scroll flex flex-col gap-5">
          {/* STEP 1: System & Runtimes */}
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-[16px] font-bold text-white">
                    System &amp; Isolated Runtimes
                  </h2>
                  <p className="text-[12.5px] text-[#9d9d9d] mt-0.5">
                    Live probe from <code className="studio-mono text-[11px] text-[#cccccc]">/api/health</code> verifying Python, Skia, Manim, speech, and ffmpeg.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRecheckHealth()}
                  disabled={healthLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] hover:bg-[#2c2c2c] border border-[#383838] text-[12px] font-semibold text-[#e5e5e5] disabled:opacity-60 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? "animate-spin" : ""}`} />
                  Re-check
                </button>
              </div>

              {!backendConnected ? (
                <div className="p-4 rounded-xl bg-amber-400/10 border border-amber-400/35 flex items-start gap-3 text-[12.5px] text-amber-100">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">studio-server is unreachable</div>
                    <p className="text-amber-200/85 mt-1">
                      Start the backend server to enable real CLI login, model discovery, rendering, and disk persistence, then click <strong>Re-check</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b]">
                      <div className="text-[11px] text-[#858585] font-semibold uppercase tracking-wider">
                        Server
                      </div>
                      <div className="studio-mono text-[13px] text-emerald-300 font-semibold mt-1">
                        {health?.status ?? "ok"} · v{health?.version ?? "—"}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b]">
                      <div className="text-[11px] text-[#858585] font-semibold uppercase tracking-wider">
                        ffmpeg
                      </div>
                      <div
                        className="studio-mono text-[12px] text-[#cccccc] mt-1 truncate"
                        title={health?.ffmpegPath ?? "Not detected"}
                      >
                        {health?.ffmpegPath ? health.ffmpegPath : "Not detected"}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b]">
                      <div className="text-[11px] text-[#858585] font-semibold uppercase tracking-wider">
                        Repo Root
                      </div>
                      <div
                        className="studio-mono text-[12px] text-[#cccccc] mt-1 truncate"
                        title={health?.repoRoot ?? "—"}
                      >
                        {health?.repoRoot ?? "—"}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    {healthItems.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] text-[12.5px] text-[#9d9d9d]">
                        No runtime probes reported yet. Click <strong>Re-check</strong> to probe again.
                      </div>
                    ) : (
                      healthItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex items-center justify-between gap-3 flex-wrap"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {healthStatusIcon(item.status)}
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-white">
                                {item.name}
                              </div>
                              <div className="studio-mono text-[11px] text-[#9d9d9d] truncate">
                                {item.runtime}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`studio-mono text-[10.5px] px-2.5 py-0.5 rounded-full border ${healthBadgeClass(
                              item.status,
                            )}`}
                          >
                            {item.detail}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {(warningCount > 0 || offlineCount > 0) && (
                    <div className="p-3.5 rounded-xl bg-amber-400/8 border border-amber-400/30 text-[12px] text-amber-200 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {offlineCount > 0
                          ? `${offlineCount} runtime(s) offline`
                          : ""}
                        {offlineCount > 0 && warningCount > 0 ? " · " : ""}
                        {warningCount > 0
                          ? `${warningCount} runtime warning(s)`
                          : ""}
                        . You can still complete setup and configure accounts or models now.
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* STEP 2: Connect LLM Accounts */}
          {step === 2 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-[16px] font-bold text-white">
                    Connect LLM Accounts
                  </h2>
                  <p className="text-[12.5px] text-[#9d9d9d] mt-0.5">
                    Sign in via official CLIs so OAuth tokens stay strictly inside each tool. You can also skip this if using API keys or local Ollama.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void onRefreshUsage();
                    void onRefreshModels();
                  }}
                  disabled={usageLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] hover:bg-[#2c2c2c] border border-[#383838] text-[12px] font-semibold text-[#e5e5e5] disabled:opacity-60 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${usageLoading ? "animate-spin" : ""}`} />
                  Refresh Status
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3.5">
                {FALLBACK_ACCOUNTS.map((def) => {
                  const acc = settings.cliAccounts.find((a) => a.id === def.id);
                  const loginStatus = loginStates[def.id];
                  const loginError = loginErrors[def.id];
                  const busy = accountBusy[def.id];
                  const isPolling =
                    loginStatus !== undefined &&
                    !TERMINAL_LOGIN_STATUSES.has(loginStatus.status);
                  const isSignedIn = Boolean(acc?.signedIn);
                  const cmdHint =
                    loginStatus?.commandHint ||
                    (def.id === "antigravity_cli" && noBrowserAgy
                      ? acc?.noBrowserLoginCommand ?? "agy login --no-browser"
                      : acc?.loginCommand ?? def.defaultCommandHint);
                  const badge = loginStatus ? loginStatusBadge(loginStatus.status) : null;
                  const tailOpen = Boolean(expandedTail[def.id]);

                  return (
                    <div
                      key={def.id}
                      className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex flex-col gap-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[14.5px] font-bold text-white">
                              {acc?.name ?? def.name}
                            </span>
                            <span className="studio-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[#141414] border border-[#333333] text-[#cccccc]">
                              {acc?.binary ?? def.binary}
                              {acc?.version ? ` v${acc.version}` : ""}
                            </span>
                            <span
                              className={`studio-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                                isSignedIn
                                  ? "bg-emerald-400/12 border-emerald-400/35 text-emerald-300"
                                  : "bg-slate-400/10 border-slate-500/35 text-slate-300"
                              }`}
                            >
                              {isSignedIn ? "Signed in" : "Signed out"}
                            </span>
                            {badge && isPolling && (
                              <span
                                className={`inline-flex items-center gap-1 studio-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}
                              >
                                <Loader2 className="w-3 h-3 animate-spin" />
                                {badge.label}
                              </span>
                            )}
                            {badge && !isPolling && loginStatus?.status !== "succeeded" && (
                              <span
                                className={`studio-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] text-[#9d9d9d]">
                            {acc?.accountLabel && isSignedIn
                              ? `${acc.accountLabel} · ${acc.quotaSummary}`
                              : def.description}
                          </p>
                          {acc?.detectedPath && (
                            <div className="studio-mono text-[10.5px] text-[#858585] truncate">
                              {acc.detectedPath}
                            </div>
                          )}
                        </div>

                        {def.id === "antigravity_cli" && !isSignedIn && (
                          <label className="inline-flex items-center gap-2 text-[11.5px] text-[#cccccc] cursor-pointer select-none shrink-0">
                            <input
                              type="checkbox"
                              checked={noBrowserAgy}
                              onChange={(e) => setNoBrowserAgy(e.target.checked)}
                              className="w-3.5 h-3.5 accent-blue-400 cursor-pointer"
                            />
                            No-browser mode
                          </label>
                        )}
                      </div>

                      {/* Login live status details */}
                      {loginStatus && (
                        <div className="p-3 rounded-lg bg-[#141414] border border-[#2c2c2c] flex flex-col gap-2 text-[12px]">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[#cccccc]">{loginStatus.message}</span>
                            {loginStatus.outputTail.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTail((prev) => ({
                                    ...prev,
                                    [def.id]: !tailOpen,
                                  }))
                                }
                                className="inline-flex items-center gap-1 studio-mono text-[10.5px] text-[#9d9d9d] hover:text-white cursor-pointer"
                              >
                                {tailOpen ? "Hide output" : `Output (${loginStatus.outputTail.length})`}
                                {tailOpen ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </div>

                          {loginStatus.authUrl && (
                            <a
                              href={loginStatus.authUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 text-blue-300 hover:text-blue-200 underline underline-offset-2 studio-mono text-[11px] break-all"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              {loginStatus.authUrl}
                            </a>
                          )}

                          {tailOpen && loginStatus.outputTail.length > 0 && (
                            <pre className="studio-mono text-[10.5px] text-[#b3b3b3] bg-[#121212] border border-[#2a2d2e] rounded-md p-2.5 overflow-x-auto max-h-[140px] whitespace-pre-wrap">
                              {loginStatus.outputTail.join("\n")}
                            </pre>
                          )}
                        </div>
                      )}

                      {loginError && (
                        <div className="px-3 py-2 rounded-lg bg-red-400/10 border border-red-400/35 text-[11.5px] text-red-200 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
                          <span>{loginError}</span>
                        </div>
                      )}

                      {/* Controls + copyable CLI fallback */}
                      <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#2b2b2b]">
                        <div className="flex items-center gap-2 flex-wrap">
                          {isSignedIn ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCheckStatus(def.id)}
                                disabled={busy === "checking" || usageLoading}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#e5e5e5] hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    busy === "checking" ? "animate-spin" : ""
                                  }`}
                                />
                                Check Status
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLogout(def.id)}
                                disabled={busy === "logging_out"}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#9d9d9d] hover:text-red-300 hover:border-red-400/40 disabled:opacity-60 cursor-pointer"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                {busy === "logging_out" ? "Signing out…" : "Sign out"}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleStartLogin(def.id)}
                                disabled={busy === "starting" || isPolling || !backendConnected}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/18 border border-emerald-400/45 text-[12px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
                              >
                                {busy === "starting" || isPolling ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <LogIn className="w-3.5 h-3.5" />
                                )}
                                {busy === "starting"
                                  ? "Starting login…"
                                  : isPolling
                                    ? "Waiting for sign-in…"
                                    : "Sign in"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCheckStatus(def.id)}
                                disabled={busy === "checking" || usageLoading}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#cccccc] hover:text-white hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${
                                    busy === "checking" ? "animate-spin" : ""
                                  }`}
                                />
                                Check Status
                              </button>
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopy(def.id, cmdHint)}
                          title={`Copy CLI command: ${cmdHint}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141414] border border-[#333333] studio-mono text-[10.5px] text-[#cccccc] hover:border-blue-400/50 cursor-pointer max-w-full"
                        >
                          <span className="truncate max-w-[290px]">{cmdHint}</span>
                          {copiedKey === def.id ? (
                            <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                          ) : (
                            <Copy className="w-3 h-3 text-[#9d9d9d] shrink-0" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Optional collapsible BYO API Keys & Ollama section */}
              <div className="rounded-xl bg-[#1b1b1b] border border-[#2b2b2b] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setByoOpen((v) => !v)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#242424] transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-300" />
                    <span className="text-[12.5px] font-semibold text-[#cccccc]">
                      Optional: BYO API Keys &amp; Local Ollama
                    </span>
                  </div>
                  {byoOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#9d9d9d]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#9d9d9d]" />
                  )}
                </button>
                {byoOpen && (
                  <div className="px-4 pb-4 pt-1 border-t border-[#2b2b2b] flex flex-col gap-3 text-[12px] text-[#b3b3b3]">
                    <p className="leading-relaxed">
                      Set environment variables before launching{" "}
                      <code className="studio-mono text-[11px] text-[#cccccc]">studio-server</code>{" "}
                      so keys stay out of browser storage:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        "ANTHROPIC_API_KEY",
                        "GEMINI_API_KEY",
                        "GOOGLE_API_KEY",
                        "OPENAI_API_KEY",
                      ].map((envVar) => (
                        <code
                          key={envVar}
                          className="studio-mono text-[10.5px] px-2 py-1 rounded-md bg-[#141414] border border-[#2b2b2b] text-amber-200"
                        >
                          {envVar}
                        </code>
                      ))}
                    </div>
                    {ollamaProvider && (
                      <label className="flex flex-col gap-1 pt-1">
                        <span className="text-[11px] font-semibold text-[#9d9d9d]">
                          Local Ollama Endpoint (auto-discovered when running)
                        </span>
                        <input
                          type="text"
                          value={ollamaProvider.baseUrl ?? "http://127.0.0.1:11434"}
                          onChange={(e) => {
                            onUpdateSettings({
                              ...settings,
                              providers: settings.providers.map((p) =>
                                p.id === "ollama"
                                  ? { ...p, baseUrl: e.target.value }
                                  : p,
                              ),
                            });
                          }}
                          className="rounded-lg bg-[#141414] border border-[#383838] px-3 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none focus:border-blue-400"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: Auto-Discovered Models */}
          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-[16px] font-bold text-white">
                    Auto-Discovered Models &amp; Routing
                  </h2>
                  <p className="text-[12.5px] text-[#9d9d9d] mt-0.5">
                    Live catalog probed from signed-in CLIs, local Ollama, and detected API keys.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleAutoPickRecommended}
                    disabled={!modelsResponse?.recommendedRouting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/18 hover:bg-blue-500/26 border border-blue-400/45 text-[12px] font-semibold text-blue-200 disabled:opacity-50 transition cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Auto-Pick Recommended
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRefreshModels()}
                    disabled={modelsLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] hover:bg-[#2c2c2c] border border-[#383838] text-[12px] font-semibold text-[#e5e5e5] disabled:opacity-60 transition cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${modelsLoading ? "animate-spin" : ""}`} />
                    Refresh Models
                  </button>
                </div>
              </div>

              {/* Sources checked & warnings */}
              {modelsResponse && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10.5px] uppercase tracking-wider text-[#858585] font-semibold mr-1">
                      Sources checked:
                    </span>
                    {modelsResponse.sourcesChecked.map((src) => (
                      <span
                        key={src}
                        className="studio-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[#1f1f1f] border border-[#333333] text-[#cccccc]"
                      >
                        {src}
                      </span>
                    ))}
                    <span className="studio-mono text-[10.5px] text-[#858585] ml-auto">
                      {availableModelCount} / {allModels.length} available
                    </span>
                  </div>
                  {modelsResponse.warnings.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-400/8 border border-amber-400/30 flex flex-col gap-1 text-[11.5px] text-amber-200">
                      {modelsResponse.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Per-role Model Routing dropdowns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ROUTING_ROLES.map(({ key, label, hint }) => {
                  const value = settings.modelRouting[key];
                  const badge = modelRoleBadge(value, allModels);
                  const currentMissing =
                    value.trim().length > 0 && !allModels.some((m) => m.slug === value);

                  return (
                    <label
                      key={key}
                      className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-[#cccccc]">
                          {label}
                        </span>
                        <span
                          className={`studio-mono text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <select
                        value={value}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            modelRouting: {
                              ...settings.modelRouting,
                              [key]: e.target.value,
                            },
                          })
                        }
                        className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[11.5px] text-[#e5e5e5] outline-none focus:border-blue-400"
                      >
                        <option value="">— Not selected —</option>
                        {currentMissing && (
                          <option value={value}>{value} (custom)</option>
                        )}
                        {groupedSelectModels.map((group) => (
                          <optgroup key={group.providerLabel} label={group.providerLabel}>
                            {group.items.map((m) => (
                              <option
                                key={m.id}
                                value={m.slug}
                                disabled={!m.available}
                              >
                                {m.label}
                                {m.tier ? ` · ${m.tier}` : ""}
                                {!m.available
                                  ? ` — ${m.availabilityReason ?? "Unavailable"}`
                                  : ""}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <span className="text-[10.5px] text-[#858585]">{hint}</span>
                    </label>
                  );
                })}
              </div>

              {/* Searchable grouped catalog */}
              <div className="flex flex-col gap-2.5 pt-1">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#858585] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Search discovered models by name, slug, provider, or role…"
                    className="w-full rounded-xl bg-[#141414] border border-[#333333] focus:border-blue-400 outline-none pl-9 pr-3 py-2 text-[12px] text-[#e5e5e5] placeholder:text-[#7a7a7a]"
                  />
                </div>

                {groupedCatalogModels.length === 0 ? (
                  <div className="p-6 rounded-xl bg-[#181818]/70 border border-dashed border-[#333333] text-center text-[12.5px] text-[#9d9d9d]">
                    {modelsLoading
                      ? "Discovering available models…"
                      : allModels.length === 0
                        ? "No models discovered yet. Connect a CLI account in Step 2, start Ollama, or set an API key env var."
                        : "No models match your search."}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {groupedCatalogModels.map((group) => (
                      <div
                        key={group.providerLabel}
                        className="rounded-xl bg-[#1b1b1b] border border-[#2b2b2b] overflow-hidden"
                      >
                        <div className="px-3.5 py-2 bg-[#181818] border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-bold text-[#cccccc]">
                            {group.providerLabel}
                          </span>
                          <span className="studio-mono text-[10px] text-[#858585]">
                            {group.items.filter((m) => m.available).length} / {group.items.length} ready
                          </span>
                        </div>
                        <div className="divide-y divide-[#2b2b2b]">
                          {group.items.map((m) => (
                            <div
                              key={m.id}
                              className={`px-3.5 py-2.5 flex items-center justify-between gap-3 flex-wrap ${
                                m.available ? "" : "opacity-60"
                              }`}
                            >
                              <div className="min-w-0 flex flex-col gap-0.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[12.5px] font-semibold text-[#e5e5e5]">
                                    {m.label}
                                  </span>
                                  {m.family && (
                                    <span className="text-[10.5px] text-[#858585]">
                                      {m.family}
                                    </span>
                                  )}
                                  {m.tier && (
                                    <span className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded bg-[#2a2d2e] text-[#cccccc] border border-[#383838]">
                                      {m.tier}
                                    </span>
                                  )}
                                </div>
                                <div className="studio-mono text-[10.5px] text-[#858585] truncate">
                                  {m.slug}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                {m.recommendedFor.map((role) => (
                                  <span
                                    key={role}
                                    className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded bg-blue-400/12 border border-blue-400/30 text-blue-200"
                                  >
                                    {role}
                                  </span>
                                ))}
                                <span
                                  className={`studio-mono text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                    m.available
                                      ? "bg-emerald-400/12 border-emerald-400/35 text-emerald-300"
                                      : "bg-slate-400/10 border-slate-500/35 text-slate-300"
                                  }`}
                                >
                                  {m.available
                                    ? "Available"
                                    : m.availabilityReason || "Unavailable"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Start Creating */}
          {step === 4 && (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-[16px] font-bold text-white">
                  Ready to Create
                </h2>
                <p className="text-[12.5px] text-[#9d9d9d] mt-0.5">
                  Review your setup summary below, then create a new project or optionally load the Question 16 sample project.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858585]">
                    Connected Accounts
                  </div>
                  {connectedAccounts.length === 0 ? (
                    <div className="text-[12.5px] text-[#9d9d9d]">
                      None signed in yet (you can sign in anytime from Settings).
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {connectedAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-emerald-300"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{acc.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858585]">
                    Detected Runtimes
                  </div>
                  <div className="text-[13px] font-semibold text-white">
                    {healthyCount} healthy
                    {warningCount > 0 ? ` · ${warningCount} warning` : ""}
                    {offlineCount > 0 ? ` · ${offlineCount} offline` : ""}
                  </div>
                  <div className="text-[11.5px] text-[#9d9d9d]">
                    {backendConnected
                      ? `Connected to studio-server v${health?.version ?? "live"}`
                      : "Running in offline preview mode"}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858585]">
                    Discovered Models
                  </div>
                  <div className="text-[13px] font-semibold text-white">
                    {availableModelCount} ready ({allModels.length} found)
                  </div>
                  <div className="text-[11.5px] text-[#9d9d9d]">
                    Refreshable anytime inside Settings
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#1b1b1b] border border-[#2b2b2b] flex flex-col gap-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858585]">
                  Active Model Routing
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ROUTING_ROLES.map(({ key, label }) => {
                    const slug = settings.modelRouting[key];
                    return (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#141414] border border-[#2b2b2b]"
                      >
                        <span className="text-[12px] text-[#9d9d9d]">{label}</span>
                        <span
                          className="studio-mono text-[11px] text-[#cccccc] truncate max-w-[200px]"
                          title={slug || "Not set"}
                        >
                          {slug || "Not set"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  disabled={completingAction !== null}
                  onClick={() => void handleFinish("blank")}
                  className="p-4 rounded-xl bg-[#e5e5e5] hover:bg-white text-[#141414] text-left transition flex flex-col gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14.5px] font-bold">
                      New Project →
                    </span>
                    {completingAction === "blank" && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                  </div>
                  <span className="text-[12px] text-[#454545]">
                    Opens the New Project workspace to import a script, write an idea prompt, or start blank.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={completingAction !== null}
                  onClick={() => void handleFinish("sample")}
                  className="p-4 rounded-xl bg-[#222222] hover:bg-[#2a2d2e] border border-[#454545] text-[#e5e5e5] text-left transition flex flex-col gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[14.5px] font-bold">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      Load Sample Project (Question 16)
                    </span>
                    {completingAction === "sample" && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                  </div>
                  <span className="text-[12px] text-[#9d9d9d]">
                    Creates the GCSE circle theorem demo project and opens the Storyboard.
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation */}
        <div className="px-6 py-4 border-t border-[#2b2b2b] bg-[#181818]/90 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1) as StepId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#252526] border border-[#383838] text-[12.5px] font-semibold text-[#cccccc] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <span className="studio-mono text-[11px] text-[#858585]">
            Step {step} of 4
          </span>

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(4, s + 1) as StepId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold transition cursor-pointer"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={completingAction !== null}
              onClick={() => void handleFinish("blank")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold disabled:opacity-60 transition cursor-pointer"
            >
              {completingAction === "blank" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
              Finish Setup
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
