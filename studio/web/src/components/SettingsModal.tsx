import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCheck,
  Wand2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchAccountLoginStatusApi,
  logoutAccountApi,
  startAccountLoginApi,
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

interface SettingsModalProps {
  open: boolean;
  settings: StudioSettings;
  backendConnected: boolean;
  modelsResponse: DiscoveredModelsResponse | null;
  modelsLoading: boolean;
  onUpdate: (next: StudioSettings) => void;
  onApplyLiveUsage: (usage: LiveUsageResponse) => void;
  onRefreshUsage: () => Promise<void>;
  onRefreshModels: () => Promise<void>;
  onRecheckHealth: () => Promise<void>;
  onRerunSetup: () => void;
  onClose: () => void;
}

type SectionId = "accounts" | "routing" | "providers" | "health";
type CliAccountId = CliAccountProvider["id"];

const TERMINAL_LOGIN_STATUSES = new Set<AccountLoginStatus["status"]>([
  "succeeded",
  "failed",
  "cancelled",
]);

const ROUTING_ROLES: Array<{ key: keyof ModelRouting; label: string }> = [
  { key: "storyboard", label: "Storyboard Agent" },
  { key: "codegen", label: "Animation Codegen" },
  { key: "visionQa", label: "Vision Frame QA" },
  { key: "styleDesigner", label: "Style Co-Designer" },
];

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

export function SettingsModal({
  open,
  settings,
  backendConnected,
  modelsResponse,
  modelsLoading,
  onUpdate,
  onApplyLiveUsage,
  onRefreshUsage,
  onRefreshModels,
  onRecheckHealth,
  onRerunSetup,
  onClose,
}: SettingsModalProps) {
  const [section, setSection] = useState<SectionId>("accounts");
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [noBrowserAgy, setNoBrowserAgy] = useState(false);
  const [loginStates, setLoginStates] = useState<
    Partial<Record<CliAccountId, AccountLoginStatus>>
  >({});
  const [loginErrors, setLoginErrors] = useState<
    Partial<Record<CliAccountId, string>>
  >({});
  const [accountBusy, setAccountBusy] = useState<
    Partial<Record<CliAccountId, "starting" | "checking" | "logging_out">>
  >({});
  const [expandedTail, setExpandedTail] = useState<
    Partial<Record<CliAccountId, boolean>>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pollIntervalsRef = useRef<Partial<Record<CliAccountId, number>>>({});
  const copyTimerRef = useRef<number | null>(null);

  const clearAllPolls = () => {
    const intervals = pollIntervalsRef.current;
    (Object.keys(intervals) as CliAccountId[]).forEach((k) => {
      const id = intervals[k];
      if (id !== undefined) {
        window.clearInterval(id);
        delete intervals[k];
      }
    });
  };

  useEffect(() => {
    if (!open) {
      clearAllPolls();
    }
    return () => {
      clearAllPolls();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [open]);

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

  if (!open) return null;

  const stopPolling = (accountId: CliAccountId) => {
    const id = pollIntervalsRef.current[accountId];
    if (id !== undefined) {
      window.clearInterval(id);
      delete pollIntervalsRef.current[accountId];
    }
  };

  const updateAccount = (
    id: CliAccountId,
    patch: Partial<CliAccountProvider>,
  ) => {
    onUpdate({
      ...settings,
      cliAccounts: settings.cliAccounts.map((acc) =>
        acc.id === id ? { ...acc, ...patch } : acc,
      ),
    });
  };

  const handleSignIn = async (acc: CliAccountProvider) => {
    stopPolling(acc.id);
    setLoginErrors((prev) => ({ ...prev, [acc.id]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [acc.id]: "starting" }));

    try {
      const noBrowser = acc.id === "antigravity_cli" ? noBrowserAgy : undefined;
      const initial = await startAccountLoginApi(acc.id, noBrowser);
      setLoginStates((prev) => ({ ...prev, [acc.id]: initial }));
      setAccountBusy((prev) => ({ ...prev, [acc.id]: undefined }));

      if (TERMINAL_LOGIN_STATUSES.has(initial.status)) {
        if (initial.status === "succeeded") {
          await Promise.all([onRefreshUsage(), onRefreshModels()]);
        }
        return;
      }

      pollIntervalsRef.current[acc.id] = window.setInterval(() => {
        void fetchAccountLoginStatusApi(initial.loginId)
          .then((status) => {
            setLoginStates((prev) => ({ ...prev, [acc.id]: status }));
            if (TERMINAL_LOGIN_STATUSES.has(status.status)) {
              stopPolling(acc.id);
              if (status.status === "succeeded") {
                void onRefreshUsage();
                void onRefreshModels();
              }
            }
          })
          .catch((err: unknown) => {
            stopPolling(acc.id);
            setLoginErrors((prev) => ({
              ...prev,
              [acc.id]:
                err instanceof Error
                  ? err.message
                  : "Lost connection while polling login status.",
            }));
          });
      }, 1200);
    } catch (err) {
      setAccountBusy((prev) => ({ ...prev, [acc.id]: undefined }));
      setLoginErrors((prev) => ({
        ...prev,
        [acc.id]: err instanceof Error ? err.message : "Failed to start CLI login flow.",
      }));
    }
  };

  const handleCheckStatus = async (accId: CliAccountId) => {
    setLoginErrors((prev) => ({ ...prev, [accId]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [accId]: "checking" }));
    try {
      await Promise.all([onRefreshUsage(), onRefreshModels()]);
    } finally {
      setAccountBusy((prev) => ({ ...prev, [accId]: undefined }));
    }
  };

  const handleSignOut = async (accId: CliAccountId) => {
    stopPolling(accId);
    setLoginErrors((prev) => ({ ...prev, [accId]: undefined }));
    setAccountBusy((prev) => ({ ...prev, [accId]: "logging_out" }));
    try {
      const refreshed = await logoutAccountApi(accId);
      setLoginStates((prev) => ({ ...prev, [accId]: undefined }));
      onApplyLiveUsage(refreshed);
      await onRefreshModels();
    } catch (err) {
      setLoginErrors((prev) => ({
        ...prev,
        [accId]: err instanceof Error ? err.message : "Failed to sign out.",
      }));
    } finally {
      setAccountBusy((prev) => ({ ...prev, [accId]: undefined }));
    }
  };

  const handleCopyCommand = (key: string, cmd: string) => {
    navigator.clipboard?.writeText(cmd).catch(() => {});
    setCopiedId(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId((cur) => (cur === key ? null : cur));
      copyTimerRef.current = null;
    }, 1600);
  };

  const recheckHealth = async () => {
    setCheckingHealth(true);
    try {
      await onRecheckHealth();
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleAutoPickRecommended = () => {
    const rec = modelsResponse?.recommendedRouting;
    if (!rec) return;
    onUpdate({
      ...settings,
      modelRouting: {
        storyboard: rec.storyboard || settings.modelRouting.storyboard,
        codegen: rec.codegen || settings.modelRouting.codegen,
        visionQa: rec.visionQa || settings.modelRouting.visionQa,
        styleDesigner: rec.styleDesigner || settings.modelRouting.styleDesigner,
      },
    });
  };

  const routedModels = Object.values(settings.modelRouting);
  const availableModelCount = allModels.filter((m) => m.available).length;

  const roleBadge = (model: string) => {
    if (!model.trim()) {
      return {
        label: "Unset",
        cls: "bg-slate-400/10 border-slate-500/35 text-slate-300",
      };
    }
    const matched = allModels.find((m) => m.slug === model);
    if (matched?.source === "cli" || isCliAccountModel(model)) {
      return {
        label: "CLI Quota",
        cls: "bg-emerald-400/12 border-emerald-400/35 text-emerald-300",
      };
    }
    if (matched?.source === "local" || model.startsWith("ollama/")) {
      return {
        label: "Local",
        cls: "bg-blue-400/12 border-blue-400/35 text-blue-300",
      };
    }
    return {
      label: "BYO API",
      cls: "bg-amber-400/12 border-amber-400/35 text-amber-300",
    };
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[790px] max-h-[90vh] overflow-y-auto studio-scroll rounded-2xl bg-[#181818] border border-[#363636] shadow-[0_32px_90px_rgba(0,0,0,0.75)] p-6 flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#2b2b2b] pb-4">
          <div>
            <h2 className="studio-serif text-[20px] font-bold">
              Settings &amp; Plugin Health
            </h2>
            <p className="text-[12px] text-[#9d9d9d]">
              CLI account sign-in, auto-discovered models, routing, spend caps, and isolated runtimes
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRerunSetup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#cccccc] hover:text-white hover:border-blue-400/50 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Re-run Setup Wizard
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-[#252526] border border-[#333333] text-[#9d9d9d] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 p-1 rounded-xl bg-[#141414] border border-[#2b2b2b] self-start flex-wrap">
          {[
            { id: "accounts" as const, label: "Accounts (CLI)", icon: UserCheck },
            { id: "routing" as const, label: "Models & Routing", icon: ShieldAlert },
            { id: "providers" as const, label: "API Keys & Ollama", icon: KeyRound },
            { id: "health" as const, label: "Speech & Plugins", icon: Cpu },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition cursor-pointer ${
                section === id
                  ? "bg-[#2c2c2c] text-white"
                  : "text-[#9d9d9d] hover:text-white"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {section === "accounts" && (
          <div className="flex flex-col gap-3.5">
            <div className="p-3 rounded-xl bg-blue-500/8 border border-blue-400/25 text-[12px] text-[#cccccc] leading-relaxed">
              Derivative Studio invokes the official{" "}
              <code className="studio-mono text-[11px] text-blue-200 bg-blue-400/10 px-1 py-0.5 rounded">
                claude
              </code>{" "}
              and{" "}
              <code className="studio-mono text-[11px] text-blue-200 bg-blue-400/10 px-1 py-0.5 rounded">
                agy
              </code>{" "}
              CLIs directly under your OS user. OAuth credentials and refresh tokens stay strictly inside each official CLI.
            </div>

            {settings.cliAccounts.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#1f1f1f] border border-dashed border-[#363636] text-[12.5px] text-[#9d9d9d] flex items-center justify-between gap-3 flex-wrap">
                <span>No CLI accounts detected yet. Refresh status once studio-server is connected.</span>
                <button
                  type="button"
                  onClick={() => {
                    void onRefreshUsage();
                    void onRefreshModels();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#cccccc] hover:bg-[#2b2b2b] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Status
                </button>
              </div>
            ) : (
              settings.cliAccounts.map((acc) => {
                const loginStatus = loginStates[acc.id];
                const loginError = loginErrors[acc.id];
                const busy = accountBusy[acc.id];
                const isPolling =
                  loginStatus !== undefined &&
                  !TERMINAL_LOGIN_STATUSES.has(loginStatus.status);
                const isUsedInRouting = acc.models.some((m) => routedModels.includes(m));
                const showRoutingWarning =
                  (!acc.signedIn || !acc.enabled) && isUsedInRouting;
                const cliHintCmd =
                  loginStatus?.commandHint ||
                  (acc.id === "antigravity_cli" && noBrowserAgy
                    ? acc.noBrowserLoginCommand ?? "agy login --no-browser"
                    : acc.loginCommand);
                const badge = loginStatus ? loginStatusBadge(loginStatus.status) : null;
                const tailOpen = Boolean(expandedTail[acc.id]);

                return (
                  <div
                    key={acc.id}
                    className="p-4 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[14px] font-bold text-white">
                            {acc.name}
                          </span>
                          <span className="studio-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[#141414] border border-[#333333] text-[#cccccc]">
                            {acc.binary}
                            {acc.version ? ` v${acc.version}` : ""}
                          </span>
                          <span
                            className={`studio-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                              acc.signedIn
                                ? "bg-emerald-400/12 border-emerald-400/35 text-emerald-300"
                                : "bg-slate-400/10 border-slate-500/35 text-slate-300"
                            }`}
                          >
                            {acc.signedIn ? "Signed in" : "Signed out"}
                          </span>
                          {badge && (isPolling || loginStatus?.status !== "succeeded") && (
                            <span
                              className={`inline-flex items-center gap-1 studio-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${badge.cls}`}
                            >
                              {isPolling && <Loader2 className="w-3 h-3 animate-spin" />}
                              {badge.label}
                            </span>
                          )}
                        </div>
                        <div className="studio-mono text-[11px] text-[#858585] truncate">
                          {acc.detectedPath}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {acc.id === "antigravity_cli" && !acc.signedIn && (
                          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#cccccc] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={noBrowserAgy}
                              onChange={(e) => setNoBrowserAgy(e.target.checked)}
                              className="w-3.5 h-3.5 accent-blue-400 cursor-pointer"
                            />
                            No-browser
                          </label>
                        )}
                        <label className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-[#cccccc] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={acc.enabled}
                            onChange={(e) =>
                              updateAccount(acc.id, { enabled: e.target.checked })
                            }
                            className="w-3.5 h-3.5 accent-emerald-400 cursor-pointer"
                          />
                          Enabled
                        </label>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2 text-[12px] flex-wrap">
                        <span className="text-[#e5e5e5] font-medium">
                          {acc.accountLabel}
                        </span>
                        <span className="studio-mono text-[11px] text-[#9d9d9d]">
                          {acc.quotaSummary}
                        </span>
                      </div>
                      {acc.models.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          {acc.models.map((m) => (
                            <span
                              key={m}
                              className="studio-mono text-[10.5px] px-2 py-0.5 rounded-md bg-[#141414] border border-[#2b2b2b] text-[#cccccc]"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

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
                                  [acc.id]: !tailOpen,
                                }))
                              }
                              className="inline-flex items-center gap-1 studio-mono text-[10.5px] text-[#9d9d9d] hover:text-white cursor-pointer"
                            >
                              {tailOpen
                                ? "Hide output"
                                : `Output (${loginStatus.outputTail.length})`}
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

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#2b2b2b]">
                      <div className="flex items-center gap-2 flex-wrap">
                        {acc.signedIn ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCheckStatus(acc.id)}
                              disabled={busy === "checking"}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#e5e5e5] hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  busy === "checking" ? "animate-spin" : ""
                                }`}
                              />
                              Check status
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSignOut(acc.id)}
                              disabled={busy === "logging_out" || !backendConnected}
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
                              onClick={() => void handleSignIn(acc)}
                              disabled={busy === "starting" || isPolling || !backendConnected}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/18 border border-emerald-400/45 text-[11.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 cursor-pointer"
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
                              onClick={() => void handleCheckStatus(acc.id)}
                              disabled={busy === "checking"}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#cccccc] hover:text-white hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  busy === "checking" ? "animate-spin" : ""
                                }`}
                              />
                              Check status
                            </button>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopyCommand(acc.id, cliHintCmd)}
                        title={`Copy: ${cliHintCmd}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141414] border border-[#333333] studio-mono text-[10.5px] text-[#cccccc] hover:border-blue-400/50 cursor-pointer"
                      >
                        <span className="truncate max-w-[260px]">{cliHintCmd}</span>
                        {copiedId === acc.id ? (
                          <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#9d9d9d] shrink-0" />
                        )}
                      </button>
                    </div>

                    {showRoutingWarning && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-400/10 border border-amber-400/35 text-[11.5px] text-amber-200">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        <span>
                          One or more roles in <strong>Models &amp; Routing</strong> currently point to{" "}
                          {acc.name} models while this account is{" "}
                          {!acc.signedIn ? "signed out" : "disabled"}.
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {section === "routing" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[12px] font-semibold text-[#cccccc]">
                Per-Role Model Routing
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoPickRecommended}
                  disabled={!modelsResponse?.recommendedRouting}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-500/18 hover:bg-blue-500/26 border border-blue-400/45 text-[11.5px] font-semibold text-blue-200 disabled:opacity-50 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-Pick Recommended
                </button>
                <button
                  type="button"
                  onClick={() => void onRefreshModels()}
                  disabled={modelsLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#252526] border border-[#383838] text-[11.5px] font-semibold text-[#cccccc] hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${modelsLoading ? "animate-spin" : ""}`} />
                  Refresh Models
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ROUTING_ROLES.map(({ key, label }) => {
                const value = settings.modelRouting[key];
                const badge = roleBadge(value);
                const currentMissing =
                  value.trim().length > 0 && !allModels.some((m) => m.slug === value);

                return (
                  <label
                    key={key}
                    className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-semibold text-[#9d9d9d]">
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
                        onUpdate({
                          ...settings,
                          modelRouting: {
                            ...settings.modelRouting,
                            [key]: e.target.value,
                          },
                        })
                      }
                      className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none focus:border-blue-400"
                    >
                      <option value="">— Not selected —</option>
                      {currentMissing && (
                        <option value={value}>{value} (custom)</option>
                      )}
                      {groupedSelectModels.map((group) => (
                        <optgroup key={group.providerLabel} label={group.providerLabel}>
                          {group.items.map((m) => (
                            <option key={m.id} value={m.slug} disabled={!m.available}>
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
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-1.5">
                <span className="text-[11.5px] font-semibold text-[#9d9d9d]">
                  Project Spend Cap (USD)
                </span>
                <input
                  type="number"
                  min={0.25}
                  max={50}
                  step={0.25}
                  value={settings.spendCapUsd}
                  onChange={(e) =>
                    onUpdate({
                      ...settings,
                      spendCapUsd: Math.max(0.25, parseFloat(e.target.value) || 1),
                    })
                  }
                  className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[13px] text-[#e5e5e5] outline-none focus:border-amber-400"
                />
              </label>

              <label className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex flex-col gap-1.5">
                <span className="text-[11.5px] font-semibold text-[#9d9d9d]">
                  Auto-Verify Retry Cap
                </span>
                <input
                  type="number"
                  min={1}
                  max={8}
                  step={1}
                  value={settings.retryCap}
                  onChange={(e) =>
                    onUpdate({
                      ...settings,
                      retryCap: Math.max(1, Math.min(8, parseInt(e.target.value, 10) || 3)),
                    })
                  }
                  className="rounded-lg bg-[#141414] border border-[#383838] px-2.5 py-1.5 studio-mono text-[13px] text-[#e5e5e5] outline-none focus:border-blue-400"
                />
              </label>
            </div>

            {/* Inline Auto-Discovered Models viewer */}
            <div className="pt-2 border-t border-[#2b2b2b] flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#9d9d9d]">
                  Auto-Discovered Models ({availableModelCount} / {allModels.length})
                </span>
                {modelsResponse && modelsResponse.sourcesChecked.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {modelsResponse.sourcesChecked.map((src) => (
                      <span
                        key={src}
                        className="studio-mono text-[10px] px-2 py-0.5 rounded-full bg-[#1f1f1f] border border-[#333333] text-[#cccccc]"
                      >
                        {src}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {modelsResponse && modelsResponse.warnings.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-400/8 border border-amber-400/30 flex flex-col gap-1 text-[11px] text-amber-200">
                  {modelsResponse.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#858585] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Filter models by name, slug, provider, or role…"
                  className="w-full rounded-xl bg-[#141414] border border-[#333333] focus:border-blue-400 outline-none pl-9 pr-3 py-1.5 text-[12px] text-[#e5e5e5] placeholder:text-[#7a7a7a]"
                />
              </div>

              {groupedCatalogModels.length === 0 ? (
                <div className="p-5 rounded-xl bg-[#181818]/70 border border-dashed border-[#333333] text-center text-[12px] text-[#9d9d9d]">
                  {modelsLoading
                    ? "Discovering models…"
                    : allModels.length === 0
                      ? "No models discovered yet. Sign in to a CLI account, run Ollama, or set an API key."
                      : "No models match your search."}
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 max-h-[260px] overflow-y-auto studio-scroll pr-1">
                  {groupedCatalogModels.map((group) => (
                    <div
                      key={group.providerLabel}
                      className="rounded-xl bg-[#1b1b1b] border border-[#2b2b2b] overflow-hidden"
                    >
                      <div className="px-3 py-1.5 bg-[#181818] border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#cccccc]">
                          {group.providerLabel}
                        </span>
                        <span className="studio-mono text-[10px] text-[#858585]">
                          {group.items.filter((m) => m.available).length} / {group.items.length}
                        </span>
                      </div>
                      <div className="divide-y divide-[#2b2b2b]">
                        {group.items.map((m) => (
                          <div
                            key={m.id}
                            className={`px-3 py-2 flex items-center justify-between gap-2 flex-wrap ${
                              m.available ? "" : "opacity-60"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[12px] font-semibold text-[#e5e5e5]">
                                  {m.label}
                                </span>
                                {m.tier && (
                                  <span className="studio-mono text-[9.5px] px-1.5 py-0.5 rounded bg-[#2a2d2e] text-[#cccccc] border border-[#383838]">
                                    {m.tier}
                                  </span>
                                )}
                              </div>
                              <div className="studio-mono text-[10px] text-[#858585] truncate">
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

        {section === "providers" && (
          <div className="flex flex-col gap-2.5">
            {settings.providers.map((prov, idx) => (
              <div
                key={prov.id}
                className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex items-center justify-between gap-3"
              >
                <div className="min-w-[140px]">
                  <div className="text-[13px] font-semibold">{prov.name}</div>
                  <div className="text-[10.5px] text-[#9d9d9d] studio-mono">
                    {prov.configuredViaEnv
                      ? "Detected in env"
                      : prov.id === "ollama"
                        ? "Local endpoint"
                        : "Not set"}
                  </div>
                </div>
                <input
                  type={prov.id === "ollama" ? "text" : "password"}
                  placeholder={
                    prov.id === "ollama" ? "http://127.0.0.1:11434" : "Paste API key override…"
                  }
                  value={prov.id === "ollama" ? prov.baseUrl ?? "" : prov.apiKeyMask}
                  onChange={(e) => {
                    const next = [...settings.providers];
                    next[idx] =
                      prov.id === "ollama"
                        ? { ...prov, baseUrl: e.target.value }
                        : { ...prov, apiKeyMask: e.target.value };
                    onUpdate({ ...settings, providers: next });
                  }}
                  className="flex-1 rounded-lg bg-[#141414] border border-[#383838] px-3 py-1.5 studio-mono text-[12px] text-[#e5e5e5] outline-none focus:border-blue-400"
                />
              </div>
            ))}
          </div>
        )}

        {section === "health" && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b]">
              <div>
                <div className="text-[13px] font-semibold">Speech &amp; Alignment Engine</div>
                <div className="text-[11.5px] text-[#9d9d9d]">
                  Subprocess exits after each job to keep RTX 2070 idle VRAM at 0 MiB
                </div>
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-[#141414] border border-[#333333]">
                <button
                  onClick={() => onUpdate({ ...settings, speechEngine: "local_gpu" })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    settings.speechEngine === "local_gpu"
                      ? "bg-[#2c2c2c] text-emerald-300"
                      : "text-[#9d9d9d]"
                  }`}
                >
                  Local RTX 2070
                </button>
                <button
                  onClick={() => onUpdate({ ...settings, speechEngine: "cloud_fallback" })}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                    settings.speechEngine === "cloud_fallback"
                      ? "bg-[#2c2c2c] text-blue-300"
                      : "text-[#9d9d9d]"
                  }`}
                >
                  Cloud Fallback
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#9d9d9d]">
                  Isolated Runtimes &amp; Plugins
                </span>
                <button
                  onClick={() => void recheckHealth()}
                  disabled={checkingHealth}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#252526] border border-[#333333] text-[11px] font-semibold hover:bg-[#2b2b2b] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${checkingHealth ? "animate-spin" : ""}`} />
                  Re-check
                </button>
              </div>
              {settings.pluginHealth.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#1f1f1f] border border-dashed border-[#2b2b2b] text-[12px] text-[#9d9d9d]">
                  No runtime probe data yet. Click <strong>Re-check</strong> to probe studio-server.
                </div>
              ) : (
                settings.pluginHealth.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5">
                      {healthStatusIcon(item.status)}
                      <div>
                        <div className="text-[13px] font-semibold">{item.name}</div>
                        <div className="studio-mono text-[10.5px] text-[#9d9d9d]">
                          {item.runtime}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`studio-mono text-[10.5px] px-2 py-0.5 rounded-full border ${healthBadgeClass(
                        item.status,
                      )}`}
                    >
                      {item.detail}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
