import type {
  AccountLoginStatus,
  AspectRatio,
  ChapterMediaState,
  CliAccountProvider,
  DiscoveredModelsResponse,
  MarkupBundle,
  NewProjectAudioMode,
  PlanUsageGroup,
  PluginHealthItem,
  Project,
  ProjectFileContentResponse,
  ProjectFilesResponse,
  ProjectKind,
  ProjectSourceMode,
  ReferenceAsset,
  ScriptHandlingMode,
  StudioSettings,
  StyleKit,
} from "../types/studio";
import type { ProjectCheckpoint } from "../utils/projectStorage";

export interface HealthResponse {
  status: string;
  version: string;
  repoRoot: string;
  ffmpegPath: string | null;
  pluginHealth: PluginHealthItem[];
}

export interface LiveUsageResponse {
  fetchedAt: string;
  cliAccounts: CliAccountProvider[];
  planUsage: PlanUsageGroup[];
  claudeAuthMethod: string | null;
  warnings: string[];
}

export interface JobStatusView {
  jobId: string;
  kind: string;
  status: "running" | "done" | "error" | "cancelled";
  stepIndex: number;
  totalSteps: number;
  stepLabel: string;
  percent: number;
  attempt: number;
  maxAttempts: number;
  error: string | null;
  result: Record<string, unknown> | null;
}

export interface RenderJobRequest {
  aspect?: AspectRatio;
  mode?: string;
  previewRange?: [number, number];
  keyframeTimes?: number[];
  width?: number;
  height?: number;
  fps?: number;
  model?: string;
  retryCap?: number;
}

export interface CritiqueJobRequest {
  aspect?: AspectRatio;
  beatId: string;
  cueId?: string;
  threadId?: string;
  threadNum?: number;
  frameTimeSec: number;
  message: string;
  markup?: MarkupBundle;
  annotatedFrameDataUrl?: string | null;
  previewRange?: [number, number];
  codegenModel?: string;
  visionQaModel?: string;
  retryCap?: number;
}

export interface RevertSnapshotRequest {
  aspect?: AspectRatio;
  reapply?: boolean;
}

export interface GenerateIdeaJobRequest {
  title?: string;
  prompt: string;
  aspect?: AspectRatio;
  styleKitId?: string;
  rendererId?: "skia" | "manim";
  assets?: ReferenceAsset[];
  storyboardModel?: string;
  codegenModel?: string;
  retryCap?: number;
}

export interface CreateProjectJobRequest {
  sourceMode: ProjectSourceMode;
  title?: string;
  topic?: string;
  lesson?: string;
  kind?: ProjectKind;
  prompt?: string;
  scriptText?: string;
  scriptFilename?: string;
  scriptHandling?: ScriptHandlingMode;
  audioMode?: NewProjectAudioMode;
  aspect?: AspectRatio;
  styleKitId?: string;
  rendererId?: "skia" | "manim";
  generateInitialScene?: boolean;
  assets?: ReferenceAsset[];
  storyboardModel?: string;
  codegenModel?: string;
  retryCap?: number;
}

export interface AggregateSourceItem {
  projectId: string;
  chapterIds?: string[];
}

export interface AggregateProjectRequest {
  title: string;
  topic?: string;
  lesson?: string;
  kind?: ProjectKind;
  aspect?: AspectRatio;
  styleKitId?: string;
  rendererId?: "skia" | "manim";
  sources: AggregateSourceItem[];
  includeIntro?: boolean;
  includeOutro?: boolean;
  copySceneCode?: boolean;
}

export interface SuggestCueRequest {
  prompt: string;
  anchorText?: string;
  isPause?: boolean;
  model?: string;
}

export interface DesignStyleRequest {
  prompt: string;
  currentKit: StyleKit;
  history?: Array<{ role: string; content: string }>;
  referenceImageDataUrl?: string | null;
  model?: string;
}

export interface DesignStyleResponse {
  reply: string;
  suggestedName: string;
  proposedKit: StyleKit;
  modelUsed: string;
}

const DEFAULT_TIMEOUT_MS = 4000;
const USAGE_TIMEOUT_MS = 10000;
const MODELS_TIMEOUT_MS = 12000;
const ACCOUNT_ACTION_TIMEOUT_MS = 15000;
const SUGGEST_CUE_TIMEOUT_MS = 15000;
const DESIGN_STYLE_TIMEOUT_MS = 60000;

async function fetchJsonOrThrow<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = "";
      try {
        const text = await res.text();
        if (text) {
          try {
            const parsed = JSON.parse(text) as Record<string, unknown>;
            if (typeof parsed.error === "string") detail = parsed.error;
            else if (typeof parsed.message === "string") detail = parsed.message;
            else detail = text;
          } catch {
            detail = text;
          }
        }
      } catch {
        // Ignore body read error
      }
      throw new Error(detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchOk(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchHealthApi(): Promise<HealthResponse | null> {
  return fetchJson<HealthResponse>("/api/health");
}

export async function fetchLiveUsageApi(): Promise<LiveUsageResponse | null> {
  return fetchJson<LiveUsageResponse>("/api/usage", {}, USAGE_TIMEOUT_MS);
}

export async function fetchDiscoveredModelsApi(): Promise<DiscoveredModelsResponse | null> {
  return fetchJson<DiscoveredModelsResponse>("/api/models", {}, MODELS_TIMEOUT_MS);
}

export async function startAccountLoginApi(
  accountId: string,
  noBrowser?: boolean,
): Promise<AccountLoginStatus> {
  return fetchJsonOrThrow<AccountLoginStatus>(
    `/api/accounts/${encodeURIComponent(accountId)}/login`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(noBrowser !== undefined ? { noBrowser } : {}),
    },
    ACCOUNT_ACTION_TIMEOUT_MS,
  );
}

export async function fetchAccountLoginStatusApi(
  loginId: string,
): Promise<AccountLoginStatus> {
  return fetchJsonOrThrow<AccountLoginStatus>(
    `/api/accounts/login/${encodeURIComponent(loginId)}`,
    {},
    DEFAULT_TIMEOUT_MS,
  );
}

export async function logoutAccountApi(
  accountId: string,
): Promise<LiveUsageResponse> {
  return fetchJsonOrThrow<LiveUsageResponse>(
    `/api/accounts/${encodeURIComponent(accountId)}/logout`,
    { method: "POST" },
    ACCOUNT_ACTION_TIMEOUT_MS,
  );
}

export async function resetSetupApi(): Promise<{ ok: boolean; settingsReset: boolean }> {
  return fetchJsonOrThrow<{ ok: boolean; settingsReset: boolean }>(
    "/api/setup/reset",
    { method: "POST" },
    DEFAULT_TIMEOUT_MS,
  );
}

export async function fetchProjectsApi(): Promise<Project[] | null> {
  const data = await fetchJson<unknown>("/api/projects");
  return Array.isArray(data) ? (data as Project[]) : null;
}

export async function saveProjectApi(project: Project): Promise<boolean> {
  return fetchOk(`/api/projects/${encodeURIComponent(project.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(project),
  });
}

export async function deleteProjectApi(id: string): Promise<boolean> {
  return fetchOk(`/api/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function fetchCheckpointsApi(
  projectId: string,
): Promise<ProjectCheckpoint[] | null> {
  const data = await fetchJson<unknown>(
    `/api/projects/${encodeURIComponent(projectId)}/checkpoints`,
  );
  return Array.isArray(data) ? (data as ProjectCheckpoint[]) : null;
}

export async function saveCheckpointApi(
  projectId: string,
  cp: ProjectCheckpoint,
): Promise<boolean> {
  return fetchOk(`/api/projects/${encodeURIComponent(projectId)}/checkpoints`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cp),
  });
}

export async function deleteCheckpointApi(
  projectId: string,
  cpId: string,
): Promise<boolean> {
  return fetchOk(
    `/api/projects/${encodeURIComponent(projectId)}/checkpoints/${encodeURIComponent(cpId)}`,
    { method: "DELETE" },
  );
}

export async function fetchStylesApi(): Promise<StyleKit[] | null> {
  const data = await fetchJson<unknown>("/api/styles");
  return Array.isArray(data) ? (data as StyleKit[]) : null;
}

export async function saveStyleApi(kit: StyleKit): Promise<boolean> {
  return fetchOk(`/api/styles/${encodeURIComponent(kit.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(kit),
  });
}

export async function fetchSettingsApi(): Promise<StudioSettings | null> {
  const data = await fetchJson<unknown>("/api/settings");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return null;
  }
  return data as StudioSettings;
}

export async function saveSettingsApi(settings: StudioSettings): Promise<boolean> {
  return fetchOk("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
}

export async function fetchChapterMediaApi(
  projectId: string,
  chapterId: string,
  aspect: AspectRatio,
): Promise<ChapterMediaState | null> {
  const params = new URLSearchParams({ aspect });
  return fetchJson<ChapterMediaState>(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/media?${params.toString()}`,
  );
}

export async function saveChapterSourceApi(
  projectId: string,
  chapterId: string,
  aspect: AspectRatio,
  code: string,
): Promise<boolean> {
  const params = new URLSearchParams({ aspect });
  return fetchOk(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/source?${params.toString()}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sourceCode: code }),
    },
  );
}

export async function startRenderJobApi(
  projectId: string,
  chapterId: string,
  body: RenderJobRequest,
): Promise<{ jobId: string } | null> {
  return fetchJson<{ jobId: string }>(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/render`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

export async function startCritiqueJobApi(
  projectId: string,
  chapterId: string,
  body: CritiqueJobRequest,
): Promise<{ jobId: string } | null> {
  return fetchJson<{ jobId: string }>(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/critique`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

export async function startRevertSnapshotApi(
  projectId: string,
  chapterId: string,
  turnId: string,
  body: RevertSnapshotRequest,
): Promise<{ jobId: string } | null> {
  return fetchJson<{ jobId: string }>(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}/snapshots/${encodeURIComponent(turnId)}/revert`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

export async function startGenerateIdeaJobApi(
  body: GenerateIdeaJobRequest,
): Promise<{ jobId: string } | null> {
  return fetchJson<{ jobId: string }>("/api/llm/generate-idea", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function startCreateProjectJobApi(
  body: CreateProjectJobRequest,
): Promise<{ jobId: string } | null> {
  return fetchJson<{ jobId: string }>("/api/projects/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function aggregateProjectsApi(
  body: AggregateProjectRequest,
): Promise<Project> {
  return fetchJsonOrThrow<Project>(
    "/api/projects/aggregate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    15000,
  );
}

export async function deleteChapterApi(
  projectId: string,
  chapterId: string,
): Promise<boolean> {
  return fetchOk(
    `/api/projects/${encodeURIComponent(projectId)}/chapters/${encodeURIComponent(chapterId)}`,
    {
      method: "DELETE",
    },
  );
}

export async function fetchProjectFilesApi(
  projectId: string,
): Promise<ProjectFilesResponse | null> {
  return fetchJson<ProjectFilesResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/files`,
  );
}

export async function fetchProjectFileContentApi(
  projectId: string,
  relPath: string,
): Promise<ProjectFileContentResponse | null> {
  const params = new URLSearchParams({ path: relPath });
  return fetchJson<ProjectFileContentResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/file?${params.toString()}`,
  );
}

export async function saveProjectFileContentApi(
  projectId: string,
  relPath: string,
  content: string,
): Promise<ProjectFileContentResponse | null> {
  const params = new URLSearchParams({ path: relPath });
  return fetchJson<ProjectFileContentResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/file?${params.toString()}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
}

export async function suggestCueLlmApi(
  body: SuggestCueRequest,
): Promise<Record<string, unknown> | null> {
  return fetchJson<Record<string, unknown>>(
    "/api/llm/suggest-cue",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    SUGGEST_CUE_TIMEOUT_MS,
  );
}

export async function designStyleLlmApi(
  body: DesignStyleRequest,
): Promise<DesignStyleResponse> {
  return fetchJsonOrThrow<DesignStyleResponse>(
    "/api/llm/design-style",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    DESIGN_STYLE_TIMEOUT_MS,
  );
}

export async function fetchJobStatusApi(
  jobId: string,
): Promise<JobStatusView | null> {
  return fetchJson<JobStatusView>(`/api/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelJobApi(jobId: string): Promise<boolean> {
  return fetchOk(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
}

function isJobStatusView(val: unknown): val is JobStatusView {
  if (!val || typeof val !== "object" || Array.isArray(val)) return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.jobId === "string" &&
    (obj.status === "running" ||
      obj.status === "done" ||
      obj.status === "error" ||
      obj.status === "cancelled")
  );
}

export function watchJob(
  jobId: string,
  onUpdate: (status: JobStatusView) => void,
): () => void {
  let stopped = false;
  let lastStatus: JobStatusView["status"] = "running";
  let pollTimer: number | null = null;
  let ws: WebSocket | null = null;

  const stopAll = () => {
    stopped = true;
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (ws) {
      const socket = ws;
      ws = null;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }
  };

  const handleUpdate = (view: JobStatusView) => {
    if (stopped) return;
    lastStatus = view.status;
    onUpdate(view);
    if (view.status !== "running") {
      stopAll();
    }
  };

  const startPolling = () => {
    if (stopped || pollTimer !== null || lastStatus !== "running") return;
    const pollOnce = () => {
      if (stopped || lastStatus !== "running") {
        stopAll();
        return;
      }
      void fetchJobStatusApi(jobId).then((status) => {
        if (stopped || !status) return;
        handleUpdate(status);
      });
    };
    pollOnce();
    pollTimer = window.setInterval(pollOnce, 500);
  };

  try {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${protocol}://${window.location.host}/api/ws/jobs/${encodeURIComponent(jobId)}`;
    ws = new WebSocket(wsUrl);

    ws.onmessage = (event) => {
      if (stopped) return;
      try {
        const parsed: unknown = JSON.parse(String(event.data));
        if (isJobStatusView(parsed)) {
          handleUpdate(parsed);
        }
      } catch {
        // Ignore malformed messages and keep listening or fall back on close.
      }
    };

    ws.onerror = () => {
      if (stopped) return;
      startPolling();
    };

    ws.onclose = () => {
      ws = null;
      if (stopped) return;
      if (lastStatus === "running") {
        startPolling();
      }
    };
  } catch {
    startPolling();
  }

  return stopAll;
}
