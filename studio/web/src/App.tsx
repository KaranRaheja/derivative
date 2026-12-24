import { FolderOpen, Plus, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  aggregateProjectsApi,
  cancelJobApi,
  deleteChapterApi,
  deleteCheckpointApi,
  deleteProjectApi,
  fetchChapterMediaApi,
  fetchCheckpointsApi,
  fetchDiscoveredModelsApi,
  fetchHealthApi,
  fetchLiveUsageApi,
  fetchProjectsApi,
  fetchSettingsApi,
  fetchStylesApi,
  resetSetupApi,
  saveChapterSourceApi,
  saveCheckpointApi,
  saveProjectApi,
  saveProjectFileContentApi,
  saveSettingsApi,
  saveStyleApi,
  startCreateProjectJobApi,
  startCritiqueJobApi,
  startRenderJobApi,
  startRevertSnapshotApi,
  watchJob,
  type AggregateProjectRequest,
  type HealthResponse,
  type JobStatusView,
  type LiveUsageResponse,
} from "./api/studioClient";
import { AddBeatModal } from "./components/AddBeatModal";
import { CueChainPanel } from "./components/CueChainPanel";
import { ExportModal } from "./components/ExportModal";
import { Filmstrip } from "./components/Filmstrip";
import { LeftSidebar } from "./components/LeftSidebar";
import { MarkupStage } from "./components/MarkupStage";
import { NewProjectView, type NewProjectPayload } from "./components/NewProjectView";
import { PlanUsageBar } from "./components/PlanUsageBar";
import { ProjectsModal } from "./components/ProjectsModal";
import { RightSidebar } from "./components/RightSidebar";
import { SettingsModal } from "./components/SettingsModal";
import { SetupWizard } from "./components/SetupWizard";
import { StyleStudioView } from "./components/StyleStudioView";
import { TopBar } from "./components/TopBar";
import { VoiceAudioView } from "./components/VoiceAudioView";
import { WaveformTimeline } from "./components/WaveformTimeline";
import {
  INITIAL_PROJECTS,
  INITIAL_TH1_MARKUP,
  STYLE_KITS,
  UNCONFIGURED_SETTINGS,
  suggestCueAnimation,
} from "./data/mockProjects";
import {
  HANDOFF_MODES,
  isCliAccountModel,
  type ChapterMediaState,
  type CliAccountProvider,
  type CommentThread,
  type Cue,
  type CueDraft,
  type DiscoveredModelsResponse,
  type LeftSidebarPanel,
  type MarkupBundle,
  type MarkupSelection,
  type MarkupTool,
  type ModelRouting,
  type PickingCueState,
  type PipelineJob,
  type Project,
  type ProjectKind,
  type ProjectSourceMode,
  type QaVerdict,
  type RenderMode,
  type RightSidebarPanel,
  type StudioSettings,
  type StyleKit,
  type ViewTab,
  type WordToken,
} from "./types/studio";
import {
  insertNewBeat,
  splitBeatAtWord,
  type InsertBeatInput,
  type SplitBeatInput,
} from "./utils/beatManager";
import {
  attachSummaryOf,
  cloneMarkupBundle,
} from "./utils/markupGeometry";
import {
  getBeatTimingBounds,
  getCueTimes,
  getProjectDuration,
  normalizeMathSpeech,
  reconcileEditedBeat,
} from "./utils/mathNormalizer";
import {
  applyScriptToChapter,
  buildAggregatedProjectOffline,
  buildProjectFromCreateInput,
  serializeProjectNarrationMarkdown,
} from "./utils/scriptParser";
import {
  clearStoredProjects,
  deleteAllCheckpointsForProject,
  deleteProjectCheckpoint,
  downloadProjectFile,
  listCheckpoints,
  loadStoredAppPrefs,
  loadStoredProjects,
  parseImportedProjectFile,
  saveProjectCheckpoint,
  saveStoredAppPrefs,
  saveStoredProjects,
  type ProjectCheckpoint,
} from "./utils/projectStorage";

function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function mergeCliAccounts(
  live: CliAccountProvider[],
  existing: CliAccountProvider[],
): CliAccountProvider[] {
  const enabledById = new Map(existing.map((a) => [a.id, a.enabled]));
  return live.map((acc) => ({
    ...acc,
    enabled: enabledById.has(acc.id) ? (enabledById.get(acc.id) ?? acc.enabled) : acc.enabled,
  }));
}

function fillEmptyRouting(
  current: ModelRouting,
  recommended?: ModelRouting,
): ModelRouting {
  if (!recommended) return current;
  return {
    storyboard: current.storyboard.trim() ? current.storyboard : (recommended.storyboard || ""),
    codegen: current.codegen.trim() ? current.codegen : (recommended.codegen || ""),
    visionQa: current.visionQa.trim() ? current.visionQa : (recommended.visionQa || ""),
    styleDesigner: current.styleDesigner.trim()
      ? current.styleDesigner
      : (recommended.styleDesigner || ""),
  };
}

function getInitialSelectionForProject(project: Project) {
  if (project.id === "proj_q16") {
    const ch = project.chapters.find((c) => c.id === "ch1") ?? project.chapters[0];
    const beat = project.beats.find((b) => b.id === "b2") ?? project.beats[0];
    const cue = project.cues.find((c) => c.id === "c2_1") ?? project.cues.find((c) => c.beatId === beat?.id);
    const hasDefaultBeat = project.beats.some((b) => b.id === "b2");
    return {
      chapterId: ch?.id ?? "",
      beatId: beat?.id ?? "",
      cueId: cue?.id ?? "",
      playhead: hasDefaultBeat ? 4.05 : beat ? getBeatTimingBounds(beat, project.words).start : 0,
    };
  }
  const ch = project.chapters[0];
  const beat = project.beats.find((b) => b.chapterId === ch?.id) ?? project.beats[0];
  const cue = beat ? project.cues.find((c) => c.beatId === beat.id) : undefined;
  return {
    chapterId: ch?.id ?? "",
    beatId: beat?.id ?? "",
    cueId: cue?.id ?? "",
    playhead: beat ? getBeatTimingBounds(beat, project.words).start : 0,
  };
}

export default function App() {
  const [bootProjects] = useState(() => loadStoredProjects());
  const [bootPrefs] = useState(() => loadStoredAppPrefs());

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [styleKits, setStyleKits] = useState<StyleKit[]>(bootPrefs?.styleKits ?? STYLE_KITS);
  const [settings, setSettings] = useState<StudioSettings>(UNCONFIGURED_SETTINGS);

  const [bootChecked, setBootChecked] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [serverHealth, setServerHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [usageLoading, setUsageLoading] = useState(false);
  const [modelsResponse, setModelsResponse] = useState<DiscoveredModelsResponse | null>(null);
  const [modelsLoading, setModelsLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<ViewTab>("new-project");
  const [newProjectInitialOrg, setNewProjectInitialOrg] = useState<{
    topic?: string;
    lesson?: string;
    kind?: ProjectKind;
  } | null>(null);
  const [newProjectInitialMode, setNewProjectInitialMode] =
    useState<ProjectSourceMode | null>(null);
  const [newProjectInitialAggregate, setNewProjectInitialAggregate] = useState<{
    projectIds: string[];
    title?: string;
    topic?: string;
    lesson?: string;
  } | null>(null);
  const [aggregating, setAggregating] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string>("");
  const [activeBeatId, setActiveBeatId] = useState<string>("");
  const [activeCueId, setActiveCueId] = useState<string>("");

  const [playhead, setPlayhead] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopBeat, setLoopBeat] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1.0);
  const [renderMode, setRenderMode] = useState<RenderMode>("rendered");

  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [leftSidebarPanel, setLeftSidebarPanel] = useState<LeftSidebarPanel>("projects");
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false);
  const [rightSidebarPanel, setRightSidebarPanel] = useState<RightSidebarPanel>("script");
  const [filesRefreshKey, setFilesRefreshKey] = useState(0);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectsModalTab, setProjectsModalTab] = useState<"projects" | "checkpoints">("projects");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [lightbox, setLightbox] = useState(false);

  const [checkpoints, setCheckpoints] = useState<ProjectCheckpoint[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const backendConnectedRef = useRef(false);
  const hydratedFromServerRef = useRef(false);
  const allowSettingsAutoSaveRef = useRef(false);
  const projectsRef = useRef<Project[]>(projects);
  const activeProjectIdRef = useRef<string>(activeProjectId);
  const styleKitsRef = useRef<StyleKit[]>(styleKits);
  const settingsRef = useRef<StudioSettings>(settings);

  projectsRef.current = projects;
  activeProjectIdRef.current = activeProjectId;
  styleKitsRef.current = styleKits;
  settingsRef.current = settings;

  // Canvas markup draft + snapshot undo stack
  const [draftMarkup, setDraftMarkup] = useState<MarkupBundle>({ strokes: [], callouts: [] });
  const [undoStack, setUndoStack] = useState<MarkupBundle[]>([]);
  const [selected, setSelected] = useState<MarkupSelection | null>(null);
  const [mkTool, setMkTool] = useState<MarkupTool>("select");
  const [mkColor, setMkColor] = useState<string>("#f06d68");

  // Cue picking & composer state
  const [pickingCue, setPickingCue] = useState<PickingCueState | null>(null);
  const [addBeatModal, setAddBeatModal] = useState<{
    open: boolean;
    mode: "insert" | "split";
    insertAfterBeatId: string | null | "end";
    splitBeatId: string;
  }>({
    open: false,
    mode: "insert",
    insertAfterBeatId: "end",
    splitBeatId: "",
  });
  const [cueDraft, setCueDraft] = useState<CueDraft | null>(null);

  // Async pipeline state (live WS/polling + offline simulation) with Cancel
  const [pipelineJob, setPipelineJob] = useState<PipelineJob | null>(null);
  const pipelineTimersRef = useRef<number[]>([]);
  const activeJobIdRef = useRef<string | null>(null);
  const stopWatchingRef = useRef<(() => void) | null>(null);
  const [chapterMedia, setChapterMedia] = useState<ChapterMediaState | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "success" | "error";
    text: string;
  } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const activeProject = useMemo<Project | null>(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId],
  );
  const activeChapterIdRef = useRef<string>(activeChapterId);
  activeChapterIdRef.current = activeChapterId;

  const activeChapter = useMemo(
    () => activeProject?.chapters.find((c) => c.id === activeChapterId) ?? activeProject?.chapters[0] ?? null,
    [activeProject, activeChapterId],
  );

  const activeStyleKit = useMemo(
    () =>
      styleKits.find((k) => k.id === activeProject?.styleKitId) ??
      styleKits[0] ??
      STYLE_KITS[0],
    [styleKits, activeProject?.styleKitId],
  );

  const chapterBeats = useMemo(() => {
    if (!activeProject) return [];
    const list = activeProject.beats.filter((b) => b.chapterId === activeChapterId);
    return list.length ? list : activeProject.beats;
  }, [activeProject, activeChapterId]);

  const activeBeat = useMemo(
    () => chapterBeats.find((b) => b.id === activeBeatId) ?? chapterBeats[0] ?? null,
    [chapterBeats, activeBeatId],
  );

  const activeBeatIdxInChapter = activeBeat
    ? Math.max(0, chapterBeats.findIndex((b) => b.id === activeBeat.id))
    : 0;
  const nextBeat = activeBeat ? chapterBeats[activeBeatIdxInChapter + 1] : undefined;

  const activeBeatCues = useMemo(
    () =>
      activeProject && activeBeat
        ? activeProject.cues.filter((c) => c.beatId === activeBeat.id)
        : [],
    [activeProject, activeBeat],
  );

  const chapterCues = useMemo(() => {
    if (!activeProject) return [];
    const ids = new Set(chapterBeats.map((b) => b.id));
    return activeProject.cues.filter((c) => ids.has(c.beatId));
  }, [activeProject, chapterBeats]);

  const activeCue = useMemo(
    () =>
      activeProject
        ? (activeProject.cues.find((c) => c.id === activeCueId) ?? activeBeatCues[0])
        : undefined,
    [activeProject, activeCueId, activeBeatCues],
  );

  const openBeatThreads = useMemo(
    () =>
      activeProject && activeBeat
        ? activeProject.threads.filter(
            (t) => !t.dismissed && t.beatId === activeBeat.id,
          )
        : [],
    [activeProject, activeBeat],
  );

  const totalDuration = useMemo(
    () => (activeProject ? getProjectDuration(activeProject) : 0),
    [activeProject],
  );

  const existingTopics = useMemo(() => {
    const seen = new Set<string>();
    for (const p of projects) {
      const t = p.topic?.trim();
      if (t) seen.add(t);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const existingLessonsByTopic = useMemo(() => {
    const map: Record<string, string[]> = {};
    const seen = new Map<string, Set<string>>();
    for (const p of projects) {
      const t = p.topic?.trim();
      const l = p.lesson?.trim();
      if (!t || !l) continue;
      let set = seen.get(t);
      if (!set) {
        set = new Set<string>();
        seen.set(t, set);
      }
      set.add(l);
    }
    for (const [t, set] of seen.entries()) {
      map[t] = Array.from(set).sort((a, b) => a.localeCompare(b));
    }
    return map;
  }, [projects]);

  const updateActiveProject = useCallback(
    (updater: (p: Project) => Project) => {
      if (!activeProjectId) return;
      setProjects((prev) =>
        prev.map((p) => (p.id === activeProjectId ? updater(p) : p)),
      );
    },
    [activeProjectId],
  );

  // Probe studio-server on mount and hydrate from disk when available
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const health = await fetchHealthApi();
      if (cancelled) return;
      if (!health) {
        backendConnectedRef.current = false;
        setBackendConnected(false);
        setServerHealth(null);

        const offlineProjects = bootProjects?.projects ?? [];
        if (offlineProjects.length > 0) {
          const preferred =
            offlineProjects.find((p) => p.id === bootProjects?.activeProjectId) ??
            offlineProjects[0];
          const sel = getInitialSelectionForProject(preferred);
          setProjects(offlineProjects);
          setActiveProjectId(preferred.id);
          setActiveChapterId(sel.chapterId);
          setActiveBeatId(sel.beatId);
          setActiveCueId(sel.cueId);
          setPlayhead(sel.playhead);
          setActiveTab("storyboard");
          setRightSidebarOpen(true);
          setRightSidebarPanel("script");
          setCheckpoints(listCheckpoints(preferred.id));
          setLastSavedAt(bootProjects ? formatClockTime(bootProjects.savedAt) : null);
          setDraftMarkup(
            preferred.id === "proj_q16"
              ? cloneMarkupBundle(INITIAL_TH1_MARKUP)
              : { strokes: [], callouts: [] },
          );
        } else {
          setProjects([]);
          setActiveProjectId("");
          setActiveTab("new-project");
          setRightSidebarOpen(false);
        }

        if (bootPrefs?.settings?.setupCompleted) {
          setSettings({
            ...UNCONFIGURED_SETTINGS,
            ...bootPrefs.settings,
            planUsage: Array.isArray(bootPrefs.settings.planUsage)
              ? bootPrefs.settings.planUsage
              : [],
            cliAccounts: Array.isArray(bootPrefs.settings.cliAccounts)
              ? bootPrefs.settings.cliAccounts
              : [],
            pluginHealth: Array.isArray(bootPrefs.settings.pluginHealth)
              ? bootPrefs.settings.pluginHealth
              : [],
          });
          setSetupOpen(false);
        } else {
          setSettings(UNCONFIGURED_SETTINGS);
          setSetupOpen(true);
        }
        setBootChecked(true);
        return;
      }

      backendConnectedRef.current = true;
      setBackendConnected(true);
      setServerHealth(health);

      const [serverProjects, serverStyles, serverSettings, liveUsage, discoveredModels] =
        await Promise.all([
          fetchProjectsApi(),
          fetchStylesApi(),
          fetchSettingsApi(),
          fetchLiveUsageApi(),
          fetchDiscoveredModelsApi(),
        ]);
      if (cancelled) return;

      if (discoveredModels) {
        setModelsResponse(discoveredModels);
      }

      if (serverProjects && serverProjects.length > 0) {
        setProjects(serverProjects);
        const preferred =
          serverProjects.find((p) => p.id === activeProjectIdRef.current) ??
          serverProjects[0];
        const sel = getInitialSelectionForProject(preferred);
        setActiveProjectId(preferred.id);
        setActiveChapterId(sel.chapterId);
        setActiveBeatId(sel.beatId);
        setActiveCueId(sel.cueId);
        setPlayhead(sel.playhead);
        setActiveTab("storyboard");
        setDraftMarkup(
          preferred.id === "proj_q16"
            ? cloneMarkupBundle(INITIAL_TH1_MARKUP)
            : { strokes: [], callouts: [] },
        );
        setRightSidebarOpen(true);
        setRightSidebarPanel("script");
        setUndoStack([]);
        setSelected(null);
        setIsPlaying(false);
        setLastSavedAt(formatClockTime(new Date().toISOString()));
      } else {
        // CRITICAL: Never auto-seed INITIAL_PROJECTS onto disk when backend returns []
        setProjects([]);
        setActiveProjectId("");
        setActiveChapterId("");
        setActiveBeatId("");
        setActiveCueId("");
        setPlayhead(0);
        setActiveTab("new-project");
        setDraftMarkup({ strokes: [], callouts: [] });
        setRightSidebarOpen(false);
        setUndoStack([]);
        setSelected(null);
        setIsPlaying(false);
      }
      if (cancelled) return;

      if (serverStyles && serverStyles.length > 0) {
        setStyleKits(serverStyles);
      }
      if (cancelled) return;

      // Ignore stale browser localStorage for deciding whether setup is complete
      const serverSetupDone = Boolean(serverSettings && serverSettings.setupCompleted);
      const baseSettings: StudioSettings = serverSetupDone && serverSettings
        ? {
            ...UNCONFIGURED_SETTINGS,
            ...serverSettings,
            planUsage: Array.isArray(serverSettings.planUsage)
              ? serverSettings.planUsage
              : [],
            cliAccounts: Array.isArray(serverSettings.cliAccounts)
              ? serverSettings.cliAccounts
              : [],
            pluginHealth: Array.isArray(serverSettings.pluginHealth)
              ? serverSettings.pluginHealth
              : [],
            modelRouting: serverSettings.modelRouting ?? UNCONFIGURED_SETTINGS.modelRouting,
          }
        : UNCONFIGURED_SETTINGS;

      const mergedSettings: StudioSettings = {
        ...baseSettings,
        setupCompleted: serverSetupDone,
        pluginHealth:
          health.pluginHealth.length > 0 ? health.pluginHealth : baseSettings.pluginHealth,
        cliAccounts: liveUsage
          ? mergeCliAccounts(liveUsage.cliAccounts, baseSettings.cliAccounts)
          : baseSettings.cliAccounts,
        planUsage: liveUsage ? liveUsage.planUsage : baseSettings.planUsage,
        modelRouting: fillEmptyRouting(
          baseSettings.modelRouting,
          discoveredModels?.recommendedRouting,
        ),
      };

      setSettings(mergedSettings);
      setSetupOpen(!serverSetupDone);
      allowSettingsAutoSaveRef.current = serverSetupDone;
      hydratedFromServerRef.current = true;
      setBootChecked(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [bootPrefs, bootProjects]);

  // Auto-save projects (debounced)
  useEffect(() => {
    if (!bootChecked) return;
    const timer = window.setTimeout(() => {
      const savedLocal = saveStoredProjects(projects, activeProjectId);
      if (backendConnectedRef.current && hydratedFromServerRef.current) {
        const current = projects.find((p) => p.id === activeProjectId);
        if (current) {
          void saveProjectApi(current).then((ok) => {
            if (ok || savedLocal) {
              setLastSavedAt(formatClockTime(new Date().toISOString()));
            }
            if (ok) {
              setFilesRefreshKey((k) => k + 1);
            }
          });
          return;
        }
      }
      if (savedLocal && projects.length > 0) {
        setLastSavedAt(formatClockTime(new Date().toISOString()));
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [bootChecked, projects, activeProjectId]);

  // Quietly auto-save global Style Kits & Settings (debounced)
  useEffect(() => {
    if (!bootChecked) return;
    const timer = window.setTimeout(() => {
      if (allowSettingsAutoSaveRef.current) {
        saveStoredAppPrefs(styleKits, settings);
      }
      if (
        backendConnectedRef.current &&
        hydratedFromServerRef.current &&
        allowSettingsAutoSaveRef.current
      ) {
        void saveSettingsApi(settings);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [bootChecked, styleKits, settings]);

  // Keep checkpoints synced to the active project
  useEffect(() => {
    if (!activeProjectId) {
      setCheckpoints([]);
      return;
    }
    setCheckpoints(listCheckpoints(activeProjectId));
    if (!backendConnected) return;
    let cancelled = false;
    void fetchCheckpointsApi(activeProjectId).then((serverCps) => {
      if (!cancelled && serverCps !== null) {
        setCheckpoints(serverCps);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, backendConnected]);

  const handleSaveCheckpoint = useCallback(
    (name: string) => {
      if (!activeProject) return;
      const updated = saveProjectCheckpoint(activeProject, name);
      const savedCp = updated[0];
      if (!savedCp) return;
      setCheckpoints((prev) =>
        [savedCp, ...prev.filter((cp) => cp.id !== savedCp.id)].slice(0, 20),
      );
      if (backendConnectedRef.current && hydratedFromServerRef.current) {
        void saveCheckpointApi(activeProject.id, savedCp);
      }
    },
    [activeProject],
  );

  const handleRestoreCheckpoint = useCallback((cp: ProjectCheckpoint) => {
    const restored = JSON.parse(JSON.stringify(cp.snapshot)) as Project;
    const nextChapterId = restored.chapters[0]?.id ?? "";
    const nextBeat =
      restored.beats.find((b) => b.chapterId === nextChapterId) ?? restored.beats[0];
    const nextCue = nextBeat
      ? restored.cues.find((c) => c.beatId === nextBeat.id)
      : undefined;

    setProjects((prev) => prev.map((p) => (p.id === cp.projectId ? restored : p)));
    if (backendConnectedRef.current && hydratedFromServerRef.current) {
      void saveProjectApi(restored);
    }
    setActiveProjectId(restored.id);
    setActiveChapterId(nextChapterId);
    setActiveBeatId(nextBeat?.id ?? "");
    setActiveCueId(nextCue?.id ?? "");
    setPlayhead(nextBeat ? getBeatTimingBounds(nextBeat, restored.words).start : 0);
    setDraftMarkup({ strokes: [], callouts: [] });
    setIsPlaying(false);
    setSelected(null);
    setUndoStack([]);
    setPickingCue(null);
    setCueDraft(null);
  }, []);

  const handleDeleteCheckpoint = useCallback(
    (checkpointId: string) => {
      if (!activeProject) return;
      setCheckpoints((prev) => prev.filter((cp) => cp.id !== checkpointId));
      deleteProjectCheckpoint(activeProject.id, checkpointId);
      if (backendConnectedRef.current && hydratedFromServerRef.current) {
        void deleteCheckpointApi(activeProject.id, checkpointId);
      }
    },
    [activeProject],
  );

  const handleExportProject = useCallback(
    (projectId: string) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) return;
      const builtInIds = new Set(STYLE_KITS.map((k) => k.id));
      const customKit = !builtInIds.has(proj.styleKitId)
        ? styleKits.find((k) => k.id === proj.styleKitId)
        : undefined;
      downloadProjectFile(proj, customKit);
    },
    [projects, styleKits],
  );

  const handleImportProjectFile = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      try {
        const rawText = await file.text();
        const res = parseImportedProjectFile(rawText);
        if (!res.ok) {
          return { ok: false, message: res.error };
        }
        const customKit = res.payload.customStyleKit;
        if (customKit) {
          setStyleKits((prev) =>
            prev.some((k) => k.id === customKit.id) ? prev : [...prev, customKit],
          );
        }
        const rawProject = JSON.parse(JSON.stringify(res.payload.project)) as Project;
        const idExists = projects.some((p) => p.id === rawProject.id);
        const imported: Project = idExists
          ? { ...rawProject, id: `proj_${Date.now()}` }
          : rawProject;

        setProjects((prev) => [imported, ...prev]);
        if (backendConnectedRef.current && hydratedFromServerRef.current) {
          void saveProjectApi(imported);
        }
        setActiveProjectId(imported.id);
        const nextChapterId = imported.chapters[0]?.id ?? "";
        const nextBeat =
          imported.beats.find((b) => b.chapterId === nextChapterId) ?? imported.beats[0];
        const nextCue = nextBeat
          ? imported.cues.find((c) => c.beatId === nextBeat.id)
          : undefined;
        setActiveChapterId(nextChapterId);
        setActiveBeatId(nextBeat?.id ?? "");
        setActiveCueId(nextCue?.id ?? "");
        setPlayhead(nextBeat ? getBeatTimingBounds(nextBeat, imported.words).start : 0);
        setDraftMarkup({ strokes: [], callouts: [] });
        setIsPlaying(false);
        setRightSidebarOpen(true);
        setRightSidebarPanel("script");
        setSelected(null);
        setUndoStack([]);
        setPickingCue(null);
        setCueDraft(null);
        setActiveTab("storyboard");
        setFilesRefreshKey((k) => k + 1);
        return { ok: true, message: `Imported "${imported.title}"` };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : "Could not read project file.",
        };
      }
    },
    [projects],
  );

  const handleLoadSampleProject = useCallback(() => {
    const existing = projectsRef.current.find((p) => p.id === "proj_q16");
    if (existing) {
      const sel = getInitialSelectionForProject(existing);
      setActiveProjectId(existing.id);
      setActiveChapterId(sel.chapterId);
      setActiveBeatId(sel.beatId);
      setActiveCueId(sel.cueId);
      setPlayhead(sel.playhead);
      setDraftMarkup(cloneMarkupBundle(INITIAL_TH1_MARKUP));
      setRightSidebarOpen(true);
      setRightSidebarPanel("script");
      setSelected(null);
      setUndoStack([]);
      setIsPlaying(false);
      setActiveTab("storyboard");
      return;
    }

    const sample = JSON.parse(JSON.stringify(INITIAL_PROJECTS[0])) as Project;
    sample.updatedAt = "Just now";
    const sel = getInitialSelectionForProject(sample);
    setProjects((prev) => [sample, ...prev]);
    if (backendConnectedRef.current && hydratedFromServerRef.current) {
      void saveProjectApi(sample);
    }
    setActiveProjectId(sample.id);
    setActiveChapterId(sel.chapterId);
    setActiveBeatId(sel.beatId);
    setActiveCueId(sel.cueId);
    setPlayhead(sel.playhead);
    setDraftMarkup(cloneMarkupBundle(INITIAL_TH1_MARKUP));
    setRightSidebarOpen(true);
    setRightSidebarPanel("script");
    setSelected(null);
    setUndoStack([]);
    setIsPlaying(false);
    setPickingCue(null);
    setCueDraft(null);
    setActiveTab("storyboard");
    setFilesRefreshKey((k) => k + 1);
  }, []);

  const handleResetDemoProjects = useCallback(() => {
    clearStoredProjects();
    setProjects(INITIAL_PROJECTS);
    const demoProj = INITIAL_PROJECTS[0];
    setActiveProjectId(demoProj.id);
    setActiveChapterId("ch1");
    setActiveBeatId("b2");
    setActiveCueId("c2_1");
    setPlayhead(4.05);
    setCheckpoints([]);
    setLastSavedAt(null);
    setDraftMarkup(cloneMarkupBundle(INITIAL_TH1_MARKUP));
    setRightSidebarOpen(true);
    setRightSidebarPanel("script");
    setIsPlaying(false);
    setSelected(null);
    setUndoStack([]);
    setPickingCue(null);
    setCueDraft(null);
    setActiveTab("storyboard");
  }, []);

  const showNotice = useCallback(
    (text: string, tone: "info" | "success" | "error" = "info", ms?: number) => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      setStatusNotice({ text, tone });
      noticeTimerRef.current = window.setTimeout(
        () => {
          setStatusNotice(null);
          noticeTimerRef.current = null;
        },
        ms ?? (tone === "error" ? 9000 : 4500),
      );
    },
    [],
  );

  const applyLiveUsage = useCallback((live: LiveUsageResponse) => {
    setSettings((prev) => ({
      ...prev,
      cliAccounts: mergeCliAccounts(live.cliAccounts, prev.cliAccounts),
      planUsage: live.planUsage,
    }));
  }, []);

  const refreshLiveUsage = useCallback(async () => {
    if (!backendConnectedRef.current) return;
    setUsageLoading(true);
    try {
      const live = await fetchLiveUsageApi();
      if (live) {
        applyLiveUsage(live);
      }
    } finally {
      setUsageLoading(false);
    }
  }, [applyLiveUsage]);

  const refreshModels = useCallback(async () => {
    if (!backendConnectedRef.current) return;
    setModelsLoading(true);
    try {
      const res = await fetchDiscoveredModelsApi();
      if (res) {
        setModelsResponse(res);
        setSettings((prev) => ({
          ...prev,
          modelRouting: fillEmptyRouting(prev.modelRouting, res.recommendedRouting),
        }));
      }
    } finally {
      setModelsLoading(false);
    }
  }, []);

  const recheckHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const health = await fetchHealthApi();
      if (!health) {
        backendConnectedRef.current = false;
        setBackendConnected(false);
        setServerHealth(null);
        return;
      }
      backendConnectedRef.current = true;
      setBackendConnected(true);
      setServerHealth(health);
      setSettings((prev) => ({
        ...prev,
        pluginHealth:
          health.pluginHealth.length > 0 ? health.pluginHealth : prev.pluginHealth,
      }));
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const handleCompleteSetup = useCallback(
    async (finalSettings: StudioSettings, action: "blank" | "sample") => {
      const nextSettings: StudioSettings = {
        ...finalSettings,
        setupCompleted: true,
      };
      setSettings(nextSettings);
      saveStoredAppPrefs(styleKitsRef.current, nextSettings);
      if (backendConnectedRef.current) {
        await saveSettingsApi(nextSettings);
      }
      allowSettingsAutoSaveRef.current = true;
      setSetupOpen(false);
      if (action === "sample") {
        handleLoadSampleProject();
      } else {
        setNewProjectInitialOrg(null);
        setNewProjectInitialMode(null);
        setNewProjectInitialAggregate(null);
        setActiveTab("new-project");
        setRightSidebarOpen(false);
      }
    },
    [handleLoadSampleProject],
  );

  const handleRerunSetup = useCallback(() => {
    setSettingsOpen(false);
    allowSettingsAutoSaveRef.current = false;
    void (async () => {
      if (backendConnectedRef.current) {
        try {
          await resetSetupApi();
        } catch (err) {
          showNotice(
            err instanceof Error ? `Setup reset failed: ${err.message}` : "Setup reset failed",
            "error",
          );
        }
      }
      setSettings((prev) => ({
        ...UNCONFIGURED_SETTINGS,
        pluginHealth: prev.pluginHealth,
        cliAccounts: prev.cliAccounts,
        planUsage: prev.planUsage,
        setupCompleted: false,
      }));
      setSetupOpen(true);
    })();
  }, [showNotice]);

  useEffect(() => {
    return () => {
      stopWatchingRef.current?.();
      stopWatchingRef.current = null;
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Fetch chapter media whenever project, chapter, aspect, or backend status changes
  const activeAspect = activeProject?.aspect;
  useEffect(() => {
    if (!backendConnected || !activeProjectId || !activeChapterId || !activeAspect) {
      setChapterMedia(null);
      return;
    }
    let cancelled = false;
    void fetchChapterMediaApi(activeProjectId, activeChapterId, activeAspect).then(
      (media) => {
        if (!cancelled) {
          setChapterMedia(media);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [backendConnected, activeProjectId, activeChapterId, activeAspect]);

  const clearPipelineTimers = useCallback(() => {
    pipelineTimersRef.current.forEach((id) => window.clearTimeout(id));
    pipelineTimersRef.current = [];
  }, []);

  const cancelPipeline = useCallback(() => {
    clearPipelineTimers();
    const jobId = activeJobIdRef.current;
    stopWatchingRef.current?.();
    stopWatchingRef.current = null;
    activeJobIdRef.current = null;
    setPipelineJob(null);
    if (jobId && backendConnectedRef.current) {
      void cancelJobApi(jobId);
      showNotice("Cancelled", "info");
    }
  }, [clearPipelineTimers, showNotice]);

  const startWatchingJob = useCallback(
    (
      jobId: string,
      onDone: (result: Record<string, unknown> | null) => void,
      onError?: (errMsg: string) => void,
    ) => {
      clearPipelineTimers();
      stopWatchingRef.current?.();
      activeJobIdRef.current = jobId;

      const applyView = (view: JobStatusView) => {
        if (view.status === "running") {
          setPipelineJob({
            id: jobId,
            label: view.kind,
            stepIndex: view.stepIndex,
            totalSteps: view.totalSteps,
            stepLabel: view.stepLabel,
            percent: view.percent,
            attempt: view.attempt,
            maxAttempts: view.maxAttempts,
          });
          return;
        }

        if (activeJobIdRef.current === jobId) {
          activeJobIdRef.current = null;
          stopWatchingRef.current = null;
          setPipelineJob(null);
        }

        if (view.status === "done") {
          onDone(view.result);
        } else if (view.status === "error") {
          const msg = view.error || "Pipeline job failed";
          showNotice(msg, "error");
          onError?.(msg);
        } else if (view.status === "cancelled") {
          showNotice("Cancelled", "info");
        }
      };

      stopWatchingRef.current = watchJob(jobId, applyView);
    },
    [clearPipelineTimers, showNotice],
  );

  const handleRenderDraft = useCallback(
    (rangeOnly: boolean) => {
      if (
        !backendConnectedRef.current ||
        !activeProjectId ||
        !activeChapterId ||
        !activeProject ||
        !activeBeat
      ) {
        return;
      }
      const projId = activeProjectId;
      const chId = activeChapterId;
      const beatId = activeBeat.id;
      const bounds = getBeatTimingBounds(activeBeat, activeProject.words);
      const previewRange: [number, number] | undefined = rangeOnly
        ? [bounds.start, bounds.end]
        : undefined;

      setPipelineJob({
        id: "starting",
        label: "render",
        stepIndex: 1,
        totalSteps: 1,
        stepLabel: rangeOnly ? "Starting beat preview…" : "Starting Skia draft…",
        percent: 5,
        attempt: 1,
        maxAttempts: settingsRef.current.retryCap,
      });

      void startRenderJobApi(projId, chId, {
        aspect: activeProject.aspect,
        previewRange,
        model: settingsRef.current.modelRouting.codegen,
        retryCap: settingsRef.current.retryCap,
      }).then((started) => {
        if (!started?.jobId) {
          setPipelineJob(null);
          showNotice("Failed to start render job", "error");
          return;
        }
        startWatchingJob(started.jobId, (result) => {
          if (
            activeProjectIdRef.current === projId &&
            activeChapterIdRef.current === chId &&
            result
          ) {
            setChapterMedia((prev) => ({
              videoUrl:
                typeof result.videoUrl === "string"
                  ? result.videoUrl
                  : (prev?.videoUrl ?? null),
              keyframes: Array.isArray(result.keyframes)
                ? (result.keyframes as Array<{ time: number; url: string }>)
                : (prev?.keyframes ?? []),
              sourceCode:
                typeof result.sourceCode === "string"
                  ? result.sourceCode
                  : (prev?.sourceCode ?? null),
              qaVerdict:
                result.qaVerdict && typeof result.qaVerdict === "object"
                  ? (result.qaVerdict as QaVerdict)
                  : (prev?.qaVerdict ?? null),
              beforeKeyframeUrl: prev?.beforeKeyframeUrl ?? null,
              afterKeyframeUrl: prev?.afterKeyframeUrl ?? null,
            }));
          }
          setProjects((prev) =>
            prev.map((p) =>
              p.id === projId
                ? {
                    ...p,
                    beats: p.beats.map((b) =>
                      rangeOnly ? (b.id === beatId ? { ...b, renderStale: false } : b) : { ...b, renderStale: false },
                    ),
                    updatedAt: "Just now",
                  }
                : p,
            ),
          );
          void refreshLiveUsage();
          setFilesRefreshKey((k) => k + 1);
          showNotice(rangeOnly ? "Beat preview rendered" : "Skia draft rendered", "success");
        });
      });
    },
    [
      activeBeat,
      activeChapterId,
      activeProject,
      activeProjectId,
      refreshLiveUsage,
      showNotice,
      startWatchingJob,
    ],
  );

  const handleSaveAndRenderSource = useCallback(
    (code: string) => {
      if (
        !backendConnectedRef.current ||
        !activeProjectId ||
        !activeChapterId ||
        !activeProject
      ) {
        return;
      }
      const projId = activeProjectId;
      const chId = activeChapterId;
      void saveChapterSourceApi(projId, chId, activeProject.aspect, code).then((ok) => {
        if (!ok) {
          showNotice("Failed to save scene.py", "error");
          return;
        }
        if (activeProjectIdRef.current === projId && activeChapterIdRef.current === chId) {
          setChapterMedia((prev) => ({
            videoUrl: prev?.videoUrl ?? null,
            keyframes: prev?.keyframes ?? [],
            sourceCode: code,
            qaVerdict: prev?.qaVerdict ?? null,
            beforeKeyframeUrl: prev?.beforeKeyframeUrl ?? null,
            afterKeyframeUrl: prev?.afterKeyframeUrl ?? null,
          }));
        }
        setFilesRefreshKey((k) => k + 1);
        handleRenderDraft(false);
      });
    },
    [activeChapterId, activeProject, activeProjectId, handleRenderDraft, showNotice],
  );

  const runPipelineJob = useCallback(
    (label: string, onComplete?: () => void) => {
      clearPipelineTimers();
      const jobId = `job_${Date.now()}`;
      setPipelineJob({
        id: jobId,
        label,
        stepIndex: 1,
        totalSteps: 3,
        stepLabel: `Codegen (${settings.modelRouting.codegen})`,
        percent: 24,
        attempt: 1,
        maxAttempts: settings.retryCap,
      });

      const t1 = window.setTimeout(() => {
        setPipelineJob((cur) =>
          cur && cur.id === jobId
            ? {
                ...cur,
                stepIndex: 2,
                stepLabel: "Draft Render",
                percent: 64,
              }
            : cur,
        );
      }, 450);

      const t2 = window.setTimeout(() => {
        setPipelineJob((cur) =>
          cur && cur.id === jobId
            ? {
                ...cur,
                stepIndex: 3,
                stepLabel: `Vision QA (${settings.modelRouting.visionQa})`,
                percent: 90,
              }
            : cur,
        );
      }, 950);

      const t3 = window.setTimeout(() => {
        setPipelineJob((cur) => (cur && cur.id === jobId ? null : cur));
        const routedModels = [settings.modelRouting.codegen, settings.modelRouting.visionQa];
        const matchedGroupIds = new Set<string>();
        for (const model of routedModels) {
          if (model.startsWith("agy/")) {
            matchedGroupIds.add(/^agy\/gemini/i.test(model) ? "agy_gemini" : "agy_3p");
          } else if (model.startsWith("claude-cli/")) {
            matchedGroupIds.add("claude_cli");
          }
        }
        if (matchedGroupIds.size > 0) {
          setSettings((prev) => ({
            ...prev,
            planUsage: (Array.isArray(prev.planUsage) ? prev.planUsage : []).map((group) => {
              if (!matchedGroupIds.has(group.id) || !group.buckets) return group;
              return {
                ...group,
                buckets: group.buckets.map((b) =>
                  b.window === "5h"
                    ? { ...b, remainingPct: Math.max(0, b.remainingPct - 1) }
                    : b,
                ),
              };
            }),
          }));
        }
        const usesPaidApi =
          (!isCliAccountModel(settings.modelRouting.codegen) &&
            !settings.modelRouting.codegen.startsWith("ollama/")) ||
          (!isCliAccountModel(settings.modelRouting.visionQa) &&
            !settings.modelRouting.visionQa.startsWith("ollama/"));
        updateActiveProject((p) => ({
          ...p,
          spendUsd: usesPaidApi ? +(p.spendUsd + 0.02).toFixed(2) : p.spendUsd,
          updatedAt: "Just now",
        }));
        onComplete?.();
      }, 1450);

      pipelineTimersRef.current = [t1, t2, t3];
    },
    [clearPipelineTimers, settings.modelRouting, settings.retryCap, updateActiveProject],
  );

  // Playback loop
  const lastTsRef = useRef<number>(0);
  useEffect(() => {
    if (!isPlaying || !activeProject || !activeBeat) return;
    lastTsRef.current = 0;
    let rafId = 0;
    const tick = (ts: number) => {
      if (!lastTsRef.current) lastTsRef.current = ts;
      const dt = ((ts - lastTsRef.current) / 1000) * speed;
      lastTsRef.current = ts;

      setPlayhead((prev) => {
        let next = prev + dt;
        if (loopBeat) {
          const bd = getBeatTimingBounds(activeBeat, activeProject.words);
          if (next > bd.end) next = bd.start;
        } else if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }
        const cw = activeProject.words.find((w) => next >= w.start && next <= w.end);
        if (cw && cw.beatId !== activeBeatId) {
          const b = activeProject.beats.find((x) => x.id === cw.beatId);
          if (b) {
            setActiveBeatId(b.id);
            setActiveChapterId(b.chapterId);
          }
        }
        return +next.toFixed(2);
      });

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, loopBeat, activeBeat, activeBeatId, activeProject, totalDuration]);

  // Markup change helper with optional snapshot push
  const handleChangeDraftMarkup = useCallback(
    (next: MarkupBundle, pushHistory = false) => {
      if (pushHistory) {
        setUndoStack((prev) => [...prev.slice(-49), cloneMarkupBundle(draftMarkup)]);
      }
      setDraftMarkup(next);
    },
    [draftMarkup],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (!prev.length) return prev;
      const snap = prev[prev.length - 1];
      setDraftMarkup(snap);
      setSelected(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selected) return;
    const next = cloneMarkupBundle(draftMarkup);
    if (selected.kind === "stroke") next.strokes.splice(selected.idx, 1);
    else next.callouts.splice(selected.idx, 1);
    handleChangeDraftMarkup(next, true);
    setSelected(null);
  }, [selected, draftMarkup, handleChangeDraftMarkup]);

  const handleClearAll = useCallback(() => {
    if (!draftMarkup.strokes.length && !draftMarkup.callouts.length) return;
    handleChangeDraftMarkup({ strokes: [], callouts: [] }, true);
    setSelected(null);
  }, [draftMarkup, handleChangeDraftMarkup]);

  const handleChangeColor = useCallback(
    (color: string) => {
      setMkColor(color);
      if (selected) {
        const next = cloneMarkupBundle(draftMarkup);
        if (selected.kind === "stroke" && next.strokes[selected.idx]) {
          next.strokes[selected.idx].color = color;
          handleChangeDraftMarkup(next, true);
        } else if (selected.kind === "callout" && next.callouts[selected.idx]) {
          next.callouts[selected.idx].color = color;
          handleChangeDraftMarkup(next, true);
        }
      }
    },
    [selected, draftMarkup, handleChangeDraftMarkup],
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setLeftSidebarOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        setRightSidebarOpen((v) => !v);
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        if (pickingCue) {
          setPickingCue(null);
          return;
        }
        if (selected) {
          setSelected(null);
          return;
        }
        if (lightbox) {
          setLightbox(false);
          return;
        }
        if (addBeatModal.open) {
          setAddBeatModal((m) => ({ ...m, open: false }));
          return;
        }
        if (projectsOpen) setProjectsOpen(false);
        if (settingsOpen) setSettingsOpen(false);
        if (exportOpen) setExportOpen(false);
        return;
      }

      if (inInput || activeTab !== "storyboard") return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((v) => !v);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPlayhead((t) => Math.max(0, +(t - 0.25).toFixed(2)));
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setPlayhead((t) => Math.min(totalDuration, +(t + 0.25).toFixed(2)));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selected) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const map: Record<string, MarkupTool> = {
          v: "select",
          p: "draw",
          a: "arrow",
          o: "circle",
          t: "callout",
        };
        const tool = map[e.key.toLowerCase()];
        if (tool) {
          e.preventDefault();
          setMkTool(tool);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    addBeatModal.open,
    exportOpen,
    handleDeleteSelected,
    handleUndo,
    lightbox,
    pickingCue,
    projectsOpen,
    selected,
    settingsOpen,
    totalDuration,
  ]);

  // Project switcher helper
  const selectProject = (id: string) => {
    const found = projects.find((p) => p.id === id);
    if (!found) return;
    setActiveProjectId(found.id);
    setActiveChapterId(found.chapters[0]?.id ?? "");
    const firstBeat = found.beats[0];
    if (firstBeat) {
      setActiveBeatId(firstBeat.id);
      const firstCue = found.cues.find((c) => c.beatId === firstBeat.id);
      setActiveCueId(firstCue?.id ?? "");
      setPlayhead(getBeatTimingBounds(firstBeat, found.words).start);
    }
    setDraftMarkup({ strokes: [], callouts: [] });
    setUndoStack([]);
    setSelected(null);
    setIsPlaying(false);
    setActiveTab("storyboard");
    setRightSidebarOpen(true);
    setRightSidebarPanel("script");
  };

  const handleOpenNewProject = useCallback(() => {
    setNewProjectInitialOrg(null);
    setNewProjectInitialMode(null);
    setNewProjectInitialAggregate(null);
    setActiveTab("new-project");
    setRightSidebarOpen(false);
  }, []);

  const handleOpenNewProjectIn = useCallback(
    (org: { topic?: string; lesson?: string; kind?: ProjectKind }) => {
      setNewProjectInitialOrg(org);
      setNewProjectInitialMode(null);
      setNewProjectInitialAggregate(null);
      setActiveTab("new-project");
      setRightSidebarOpen(false);
    },
    [],
  );

  const handleUpdateProjectOrg = useCallback(
    (projectId: string, org: { topic: string; lesson: string; kind: ProjectKind }) => {
      const existing = projectsRef.current.find((p) => p.id === projectId);
      if (!existing) return;
      const updated: Project = {
        ...existing,
        topic: org.topic.trim() || undefined,
        lesson: org.lesson.trim() || undefined,
        kind: org.kind,
        updatedAt: "Just now",
      };
      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));
      if (backendConnectedRef.current) {
        void saveProjectApi(updated);
      }
      showNotice("Updated project folder", "success");
    },
    [showNotice],
  );

  const handleSelectTab = useCallback((tab: ViewTab) => {
    setActiveTab(tab);
    if (tab === "new-project") {
      setRightSidebarOpen(false);
    }
  }, []);

  const handleSelectProjectChapter = useCallback(
    (projectId: string, chapterId: string) => {
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return;
      if (projectId !== activeProjectIdRef.current) {
        setActiveProjectId(proj.id);
        setDraftMarkup({ strokes: [], callouts: [] });
        setUndoStack([]);
        setSelected(null);
        setIsPlaying(false);
      }
      setActiveChapterId(chapterId);
      const first = proj.beats.find((b) => b.chapterId === chapterId);
      if (first) {
        setActiveBeatId(first.id);
        const c = proj.cues.find((x) => x.beatId === first.id);
        setActiveCueId(c?.id ?? "");
        setPlayhead(getBeatTimingBounds(first, proj.words).start);
      }
      setActiveTab("storyboard");
      setRightSidebarOpen(true);
      setRightSidebarPanel("script");
    },
    [],
  );

  const handleSelectProjectBeat = useCallback(
    (projectId: string, beatId: string) => {
      const proj = projectsRef.current.find((p) => p.id === projectId);
      if (!proj) return;
      if (projectId !== activeProjectIdRef.current) {
        setActiveProjectId(proj.id);
        setDraftMarkup({ strokes: [], callouts: [] });
        setUndoStack([]);
        setSelected(null);
        setIsPlaying(false);
      }
      const beat = proj.beats.find((b) => b.id === beatId);
      if (!beat) return;
      setActiveChapterId(beat.chapterId);
      setActiveBeatId(beat.id);
      const firstCue = proj.cues.find((c) => c.beatId === beat.id);
      if (firstCue) {
        setActiveCueId(firstCue.id);
        setPlayhead(getCueTimes(firstCue, proj.beats, proj.words).start);
      } else {
        setPlayhead(getBeatTimingBounds(beat, proj.words).start);
      }
      setActiveTab("storyboard");
      setRightSidebarOpen(true);
      setRightSidebarPanel("script");
    },
    [],
  );

  const handleAddChapter = useCallback(
    (projectId: string) => {
      const targetProj = projectsRef.current.find((p) => p.id === projectId);
      if (!targetProj) return;
      const nextNum = targetProj.chapters.length + 1;
      const num = String(nextNum);
      const chId = `ch_${Date.now()}`;
      const bId = `b_${Date.now()}`;
      const starterBeat = {
        id: bId,
        chapterId: chId,
        num: String(targetProj.beats.length + 1).padStart(2, "0"),
        title: "Opening Beat",
        text: "Replace this line with narration for the new chapter.",
        voiceSource: "tts" as const,
        activeTakeId: `take_${bId}`,
        takes: [
          {
            id: `take_${bId}`,
            label: "Kokoro TTS",
            source: "tts" as const,
            durationSec: 2.5,
            lufs: -16.0,
            createdAt: "Now",
          },
        ],
        pauseAfter: { kind: "synthetic" as const, durationSec: 0.5, trimOffsetSec: 0 },
        keep: "New canvas",
        handoffMode: "Clean cut" as const,
        renderStale: true,
        approved: false,
        startFrom: { mode: "blank" as const },
        sceneKind: "blank" as const,
      };
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                chapters: [
                  ...p.chapters,
                  { id: chId, num, title: `Chapter ${nextNum}`, rendererId: "skia" },
                ],
                beats: [...p.beats, starterBeat],
                updatedAt: "Just now",
              }
            : p,
        ),
      );
      setActiveProjectId(projectId);
      setActiveChapterId(chId);
      setActiveBeatId(bId);
      setActiveCueId("");
      setPlayhead(0);
      setDraftMarkup({ strokes: [], callouts: [] });
      setUndoStack([]);
      setSelected(null);
      setIsPlaying(false);
      setActiveTab("storyboard");
      setRightSidebarOpen(true);
      setRightSidebarPanel("script");
      setFilesRefreshKey((k) => k + 1);
      showNotice(`Added Chapter ${nextNum}`, "success");
    },
    [showNotice],
  );

  const handleDeleteChapter = useCallback(
    (projectId: string, chapterId: string) => {
      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;
      if (target.chapters.length <= 1) {
        showNotice("A project must keep at least one chapter", "info");
        return;
      }

      const remainingChapters = target.chapters
        .filter((c) => c.id !== chapterId)
        .map((c, idx) => ({ ...c, num: String(idx + 1) }));
      const removedBeatIds = new Set(
        target.beats.filter((b) => b.chapterId === chapterId).map((b) => b.id),
      );

      const updated: Project = {
        ...target,
        chapters: remainingChapters,
        beats: target.beats.filter((b) => !removedBeatIds.has(b.id)),
        words: target.words.filter((w) => !removedBeatIds.has(w.beatId)),
        cues: target.cues.filter(
          (c) =>
            !removedBeatIds.has(c.beatId) &&
            !(c.anchor.kind === "pause_after" && removedBeatIds.has(c.anchor.beatId)),
        ),
        threads: target.threads.filter((t) => !removedBeatIds.has(t.beatId)),
        actions: target.actions.filter((a) => !removedBeatIds.has(a.beatId)),
        updatedAt: "Just now",
      };

      setProjects((prev) => prev.map((p) => (p.id === projectId ? updated : p)));

      if (projectId === activeProjectId && chapterId === activeChapterId) {
        const nextChapter = updated.chapters[0];
        const nextFirstBeat = nextChapter
          ? updated.beats.find((b) => b.chapterId === nextChapter.id)
          : undefined;
        const nextFirstCue = nextFirstBeat
          ? updated.cues.find((c) => c.beatId === nextFirstBeat.id)
          : undefined;
        setActiveChapterId(nextChapter?.id ?? "");
        setActiveBeatId(nextFirstBeat?.id ?? "");
        setActiveCueId(nextFirstCue?.id ?? "");
        setPlayhead(
          nextFirstBeat ? getBeatTimingBounds(nextFirstBeat, updated.words).start : 0,
        );
      }

      if (backendConnectedRef.current) {
        void saveProjectApi(updated).catch((err) => {
          console.error("Failed to save project after deleting chapter:", err);
        });
        void deleteChapterApi(projectId, chapterId).catch((err) => {
          console.error("Failed to delete chapter on backend:", err);
        });
        void saveProjectFileContentApi(
          projectId,
          "script/narration.md",
          serializeProjectNarrationMarkdown(updated),
        ).catch((err) => {
          console.error("Failed to sync script/narration.md:", err);
        });
        setFilesRefreshKey((k) => k + 1);
      }

      showNotice("Deleted chapter", "info");
    },
    [activeChapterId, activeProjectId, showNotice],
  );

  const handleRenameChapter = useCallback(
    (chapterId: string, nextTitle: string) => {
      const trimmed = nextTitle.trim();
      if (!trimmed) return;
      updateActiveProject((p) => ({
        ...p,
        chapters: p.chapters.map((c) =>
          c.id === chapterId ? { ...c, title: trimmed } : c,
        ),
        updatedAt: "Just now",
      }));
    },
    [updateActiveProject],
  );

  const handleApplyChapterScript = useCallback(
    (rawScript: string, mode: "replace" | "append", filename?: string) => {
      if (!activeProject || !activeChapterId) return;
      const { project: updated, firstNewBeatId, addedCount } = applyScriptToChapter(
        activeProject,
        activeChapterId,
        rawScript,
        mode,
      );
      if (addedCount === 0) {
        showNotice("No beats found in script", "info");
        return;
      }

      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setActiveBeatId(firstNewBeatId);
      const firstNewCue = updated.cues.find((c) => c.beatId === firstNewBeatId);
      setActiveCueId(firstNewCue?.id ?? "");
      const firstNewBeat = updated.beats.find((b) => b.id === firstNewBeatId);
      setPlayhead(
        firstNewBeat ? getBeatTimingBounds(firstNewBeat, updated.words).start : 0,
      );

      if (backendConnectedRef.current) {
        void saveProjectApi(updated);
        void saveProjectFileContentApi(
          updated.id,
          "script/narration.md",
          serializeProjectNarrationMarkdown(updated),
        );
        setFilesRefreshKey((k) => k + 1);
      }

      showNotice(
        `Applied ${addedCount} beat${addedCount === 1 ? "" : "s"}${filename ? ` from ${filename}` : ""} to chapter`,
        "success",
      );
    },
    [activeChapterId, activeProject, showNotice],
  );

  const handleCompileProjects = useCallback(
    (opts: { projectIds: string[]; title: string; topic?: string; lesson?: string }) => {
      setNewProjectInitialOrg({
        topic: opts.topic,
        lesson: opts.lesson,
        kind: "lesson",
      });
      setNewProjectInitialMode("aggregate");
      setNewProjectInitialAggregate(opts);
      setActiveTab("new-project");
      setRightSidebarOpen(false);
    },
    [],
  );

  const handleAggregateProjects = useCallback(
    async (req: AggregateProjectRequest) => {
      if (aggregating || req.sources.length === 0) return;
      setAggregating(true);
      try {
        const created = backendConnectedRef.current
          ? await aggregateProjectsApi(req)
          : buildAggregatedProjectOffline(projectsRef.current, {
              title: req.title,
              topic: req.topic,
              lesson: req.lesson,
              kind: req.kind,
              aspect: req.aspect ?? "16:9",
              styleKitId: req.styleKitId ?? styleKits[0]?.id ?? "warm-graph-paper",
              rendererId: req.rendererId ?? "skia",
              sources: req.sources,
              includeIntro: req.includeIntro,
              includeOutro: req.includeOutro,
            });

        const sel = getInitialSelectionForProject(created);
        setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
        setActiveProjectId(created.id);
        setActiveChapterId(sel.chapterId);
        setActiveBeatId(sel.beatId);
        setActiveCueId(sel.cueId);
        setPlayhead(0);
        setDraftMarkup({ strokes: [], callouts: [] });
        setUndoStack([]);
        setSelected(null);
        setIsPlaying(false);
        setNewProjectInitialOrg(null);
        setNewProjectInitialMode(null);
        setNewProjectInitialAggregate(null);
        setActiveTab("storyboard");
        setRightSidebarOpen(true);
        setRightSidebarPanel("script");
        setFilesRefreshKey((k) => k + 1);
        showNotice(
          `Compiled ${created.chapters.length} chapter${created.chapters.length === 1 ? "" : "s"} into "${created.title}"`,
          "success",
        );
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : "Failed to combine lessons",
          "error",
        );
      } finally {
        setAggregating(false);
      }
    },
    [aggregating, showNotice, styleKits],
  );

  const handleDuplicateProject = (id: string) => {
    const src = projects.find((p) => p.id === id);
    if (!src) return;
    const copy: Project = {
      ...JSON.parse(JSON.stringify(src)),
      id: `proj_${Date.now()}`,
      title: `${src.title} Copy`,
      updatedAt: "Just now",
    };
    setProjects((prev) => [copy, ...prev]);
    if (backendConnectedRef.current && hydratedFromServerRef.current) {
      void saveProjectApi(copy);
    }
  };

  const handleDeleteProject = (id: string) => {
    deleteAllCheckpointsForProject(id);
    if (backendConnectedRef.current && hydratedFromServerRef.current) {
      void deleteProjectApi(id);
    }
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (id === activeProjectId) {
        if (next.length > 0) {
          const sel = getInitialSelectionForProject(next[0]);
          setActiveProjectId(next[0].id);
          setActiveChapterId(sel.chapterId);
          setActiveBeatId(sel.beatId);
          setActiveCueId(sel.cueId);
          setPlayhead(sel.playhead);
        } else {
          setActiveProjectId("");
          setActiveChapterId("");
          setActiveBeatId("");
          setActiveCueId("");
          setPlayhead(0);
          setDraftMarkup({ strokes: [], callouts: [] });
          setUndoStack([]);
          setSelected(null);
          setIsPlaying(false);
          setActiveTab("new-project");
          setRightSidebarOpen(false);
        }
      }
      return next;
    });
  };

  const handleSelectChapter = (chapterId: string) => {
    if (!activeProject) return;
    setActiveChapterId(chapterId);
    const first = activeProject.beats.find((b) => b.chapterId === chapterId);
    if (first) {
      setActiveBeatId(first.id);
      const c = activeProject.cues.find((x) => x.beatId === first.id);
      setActiveCueId(c?.id ?? "");
      setPlayhead(getBeatTimingBounds(first, activeProject.words).start);
    }
  };

  const handleSelectBeat = (beatId: string) => {
    if (!activeProject) return;
    setActiveBeatId(beatId);
    const beat = activeProject.beats.find((b) => b.id === beatId);
    if (!beat) return;
    setActiveChapterId(beat.chapterId);
    const firstCue = activeProject.cues.find((c) => c.beatId === beatId);
    if (firstCue) {
      setActiveCueId(firstCue.id);
      setPlayhead(getCueTimes(firstCue, activeProject.beats, activeProject.words).start);
    } else {
      setPlayhead(getBeatTimingBounds(beat, activeProject.words).start);
    }
  };

  const handleCreateThread = (
    message: string,
    annotatedFrameDataUrl?: string | null,
  ) => {
    if (!activeProject || !activeBeat) return;
    const savedBundle = cloneMarkupBundle(draftMarkup);
    const att = attachSummaryOf(savedBundle) || "text comment";
    const tm = activeCue
      ? getCueTimes(activeCue, activeProject.beats, activeProject.words)
      : null;
    const anchorLabel =
      activeCue && tm
        ? activeCue.anchor.kind === "pause_after"
          ? tm.startLabel
          : `"${tm.startLabel}" → "${tm.endLabel}"`
        : `Beat ${activeBeat.num}`;
    const num = activeProject.nextThreadNum;
    const tid = `th_${Date.now()}`;
    const nowTime = new Date().toTimeString().slice(0, 5);
    const projId = activeProjectId;
    const chId = activeChapterId;
    const beatId = activeBeat.id;
    const beatNum = activeBeat.num;

    // Clean markup handoff: move strokes into the new thread & clear draft canvas!
    setUndoStack((prev) => [...prev.slice(-49), savedBundle]);
    setDraftMarkup({ strokes: [], callouts: [] });
    setSelected(null);
    setRightSidebarOpen(true);
    setRightSidebarPanel("threads");

    if (backendConnectedRef.current) {
      updateActiveProject((p) => {
        const newThread: CommentThread = {
          id: tid,
          num,
          beatId,
          cueId: activeCue?.id ?? "",
          frameTimeSec: playhead,
          anchorLabel,
          attachSummary: att,
          dismissed: false,
          markup: savedBundle,
          messages: [
            { role: "user", text: message, timestamp: nowTime },
            {
              role: "llm",
              text: `Queued ${att} @ ${anchorLabel} — running codegen + render + QA…`,
              timestamp: nowTime,
            },
          ],
        };
        return {
          ...p,
          nextThreadNum: num + 1,
          threads: [newThread, ...p.threads],
          beats: p.beats.map((b) =>
            b.id === beatId ? { ...b, renderStale: true } : b,
          ),
          updatedAt: "Just now",
        };
      });

      setPipelineJob({
        id: "starting",
        label: "critique",
        stepIndex: 1,
        totalSteps: 3,
        stepLabel: "Starting critique pipeline…",
        percent: 5,
        attempt: 1,
        maxAttempts: settingsRef.current.retryCap,
      });

      void startCritiqueJobApi(projId, chId, {
        aspect: activeProject.aspect,
        beatId,
        cueId: activeCue?.id,
        threadId: tid,
        threadNum: num,
        frameTimeSec: playhead,
        message,
        markup: savedBundle,
        annotatedFrameDataUrl: annotatedFrameDataUrl ?? undefined,
        codegenModel: settingsRef.current.modelRouting.codegen,
        visionQaModel: settingsRef.current.modelRouting.visionQa,
        retryCap: settingsRef.current.retryCap,
      }).then((started) => {
        if (!started?.jobId) {
          setPipelineJob(null);
          showNotice("Failed to start critique job", "error");
          setProjects((prev) =>
            prev.map((p) =>
              p.id === projId
                ? {
                    ...p,
                    threads: p.threads.map((t) =>
                      t.id === tid
                        ? {
                            ...t,
                            messages: [
                              t.messages[0],
                              {
                                role: "llm",
                                text: "Failed to start critique job on studio-server.",
                                timestamp: new Date().toTimeString().slice(0, 5),
                              },
                            ],
                          }
                        : t,
                    ),
                  }
                : p,
            ),
          );
          return;
        }

        startWatchingJob(
          started.jobId,
          (result) => {
            const qaVerdict =
              result?.qaVerdict && typeof result.qaVerdict === "object"
                ? (result.qaVerdict as QaVerdict)
                : null;
            const snapshotId =
              typeof result?.snapshotId === "string" ? result.snapshotId : undefined;
            const diffText =
              typeof result?.diff === "string" && result.diff.trim()
                ? result.diff
                : `scene.py patch @ Beat ${beatNum} (${anchorLabel})`;
            const costUsd = typeof result?.costUsd === "number" ? result.costUsd : 0;
            const doneTime = new Date().toTimeString().slice(0, 5);

            const replyText = qaVerdict
              ? `${qaVerdict.pass ? "QA PASS" : "QA WARN"}: ${qaVerdict.summary}${
                  qaVerdict.issues.length > 0 ? ` (${qaVerdict.issues.join("; ")})` : ""
                }`
              : `Applied ${att} @ ${anchorLabel}.`;

            if (
              activeProjectIdRef.current === projId &&
              activeChapterIdRef.current === chId &&
              result
            ) {
              setChapterMedia((prev) => ({
                videoUrl:
                  typeof result.videoUrl === "string"
                    ? result.videoUrl
                    : (prev?.videoUrl ?? null),
                keyframes: Array.isArray(result.keyframes)
                  ? (result.keyframes as Array<{ time: number; url: string }>)
                  : (prev?.keyframes ?? []),
                sourceCode:
                  typeof result.updatedSource === "string"
                    ? result.updatedSource
                    : (prev?.sourceCode ?? null),
                qaVerdict: qaVerdict ?? prev?.qaVerdict ?? null,
                beforeKeyframeUrl:
                  typeof result.beforeKeyframeUrl === "string"
                    ? result.beforeKeyframeUrl
                    : (prev?.beforeKeyframeUrl ?? null),
                afterKeyframeUrl:
                  typeof result.afterKeyframeUrl === "string"
                    ? result.afterKeyframeUrl
                    : (prev?.afterKeyframeUrl ?? null),
              }));
            }

            setProjects((prev) =>
              prev.map((p) =>
                p.id === projId
                  ? {
                      ...p,
                      spendUsd: +(p.spendUsd + costUsd).toFixed(4),
                      threads: p.threads.map((t) =>
                        t.id === tid
                          ? {
                              ...t,
                              messages: [
                                t.messages[0],
                                {
                                  role: "llm",
                                  text: replyText,
                                  timestamp: doneTime,
                                },
                              ],
                            }
                          : t,
                      ),
                      actions: [
                        {
                          id: `act_${Date.now()}`,
                          threadId: tid,
                          threadNum: num,
                          beatId,
                          chapterId: chId,
                          snapshotId,
                          title: message.slice(0, 46),
                          diff: diffText,
                          reverted: false,
                          timestamp: doneTime,
                        },
                        ...p.actions,
                      ],
                      beats: p.beats.map((b) =>
                        b.id === beatId ? { ...b, renderStale: false } : b,
                      ),
                      updatedAt: "Just now",
                    }
                  : p,
              ),
            );
            void refreshLiveUsage();
            setFilesRefreshKey((k) => k + 1);
            showNotice(
              qaVerdict?.pass ? "Critique applied & QA passed" : "Critique applied",
              qaVerdict && !qaVerdict.pass ? "info" : "success",
            );
          },
          (errMsg) => {
            const errTime = new Date().toTimeString().slice(0, 5);
            setProjects((prev) =>
              prev.map((p) =>
                p.id === projId
                  ? {
                      ...p,
                      threads: p.threads.map((t) =>
                        t.id === tid
                          ? {
                              ...t,
                              messages: [
                                t.messages[0],
                                {
                                  role: "llm",
                                  text: `Error: ${errMsg}`,
                                  timestamp: errTime,
                                },
                              ],
                            }
                          : t,
                      ),
                    }
                  : p,
              ),
            );
          },
        );
      });
      return;
    }

    updateActiveProject((p) => {
      const newThread: CommentThread = {
        id: tid,
        num,
        beatId,
        cueId: activeCue?.id ?? "",
        frameTimeSec: playhead,
        anchorLabel,
        attachSummary: att,
        dismissed: false,
        markup: savedBundle,
        messages: [
          { role: "user", text: message, timestamp: nowTime },
          {
            role: "llm",
            text: `Queued ${att} @ ${anchorLabel} — running codegen + draft render…`,
            timestamp: nowTime,
          },
        ],
      };
      return {
        ...p,
        nextThreadNum: num + 1,
        threads: [newThread, ...p.threads],
        actions: [
          {
            id: `act_${Date.now()}`,
            threadId: tid,
            threadNum: num,
            beatId,
            title: message.slice(0, 46),
            diff: `scene.py patch @ Beat ${beatNum} (${anchorLabel})`,
            reverted: false,
            timestamp: nowTime,
          },
          ...p.actions,
        ],
        beats: p.beats.map((b) =>
          b.id === beatId ? { ...b, renderStale: true } : b,
        ),
        updatedAt: "Just now",
      };
    });

    runPipelineJob(`Applying Thread #${num}`, () => {
      updateActiveProject((p) => ({
        ...p,
        threads: p.threads.map((t) =>
          t.id === tid
            ? {
                ...t,
                messages: [
                  t.messages[0],
                  {
                    role: "llm",
                    text: `Applied ${att} @ ${anchorLabel} → Skia draft updated in 0.40s (QA PASS).`,
                    timestamp: nowTime,
                  },
                ],
              }
            : t,
        ),
        beats: p.beats.map((b) =>
          b.id === beatId ? { ...b, renderStale: false } : b,
        ),
      }));
    });
  };

  const handleJumpToThread = (thread: CommentThread) => {
    if (!activeProject) return;
    const beat = activeProject.beats.find((b) => b.id === thread.beatId);
    if (beat) {
      setActiveChapterId(beat.chapterId);
      setActiveBeatId(beat.id);
    }
    if (thread.cueId) setActiveCueId(thread.cueId);
    setPlayhead(thread.frameTimeSec);
    setUndoStack((prev) => [...prev.slice(-49), cloneMarkupBundle(draftMarkup)]);
    setDraftMarkup(cloneMarkupBundle(thread.markup));
    setSelected(null);
  };

  const handleReplyThread = (threadId: string, text: string) => {
    if (!activeProject) return;
    const nowTime = new Date().toTimeString().slice(0, 5);
    const th = activeProject.threads.find((t) => t.id === threadId);
    if (!th) return;
    updateActiveProject((p) => ({
      ...p,
      threads: p.threads.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: [
                ...t.messages,
                { role: "user", text, timestamp: nowTime },
                { role: "llm", text: `Applying follow-up to Beat ${p.beats.find((b) => b.id === t.beatId)?.num ?? "?"}…`, timestamp: nowTime },
              ],
            }
          : t,
      ),
      actions: [
        {
          id: `act_${Date.now()}`,
          threadId: th.id,
          threadNum: th.num,
          beatId: th.beatId,
          title: `Follow-up: ${text.slice(0, 38)}`,
          diff: `patch applied to beat ${th.beatId}`,
          reverted: false,
          timestamp: nowTime,
        },
        ...p.actions,
      ],
    }));

    runPipelineJob(`Follow-up on Thread #${th.num}`, () => {
      updateActiveProject((p) => ({
        ...p,
        threads: p.threads.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messages: [
                  ...t.messages.slice(0, -1),
                  {
                    role: "llm",
                    text: `Updated for "${text}" · Skia 0.39s (QA PASS).`,
                    timestamp: nowTime,
                  },
                ],
              }
            : t,
        ),
      }));
    });
  };

  const handleToggleRevertAction = (actionId: string) => {
    if (!activeProject) return;
    const action = activeProject.actions.find((a) => a.id === actionId);
    if (!action) return;

    if (backendConnectedRef.current && action.snapshotId) {
      const projId = activeProjectId;
      const chId = action.chapterId ?? activeChapterId;
      const turnId = action.snapshotId;
      const reapply = action.reverted;

      setPipelineJob({
        id: "starting",
        label: "revert",
        stepIndex: 1,
        totalSteps: 1,
        stepLabel: reapply ? "Reapplying snapshot…" : "Reverting snapshot…",
        percent: 15,
        attempt: 1,
        maxAttempts: 1,
      });

      void startRevertSnapshotApi(projId, chId, turnId, {
        aspect: activeProject.aspect,
        reapply,
      }).then((started) => {
        if (!started?.jobId) {
          setPipelineJob(null);
          showNotice("Failed to start snapshot revert job", "error");
          return;
        }
        startWatchingJob(started.jobId, (result) => {
          const nextReverted =
            typeof result?.reverted === "boolean" ? result.reverted : !reapply;
          if (
            activeProjectIdRef.current === projId &&
            activeChapterIdRef.current === chId &&
            result
          ) {
            setChapterMedia((prev) => ({
              videoUrl:
                typeof result.videoUrl === "string"
                  ? result.videoUrl
                  : (prev?.videoUrl ?? null),
              keyframes: Array.isArray(result.keyframes)
                ? (result.keyframes as Array<{ time: number; url: string }>)
                : (prev?.keyframes ?? []),
              sourceCode:
                typeof result.updatedSource === "string"
                  ? result.updatedSource
                  : (prev?.sourceCode ?? null),
              qaVerdict: prev?.qaVerdict ?? null,
              beforeKeyframeUrl: prev?.beforeKeyframeUrl ?? null,
              afterKeyframeUrl: prev?.afterKeyframeUrl ?? null,
            }));
          }
          setProjects((prev) =>
            prev.map((p) => {
              if (p.id !== projId) return p;
              const target = p.actions.find((a) => a.id === actionId);
              const nextEffects = { ...p.visualEffects };
              if (target?.effectKey) {
                nextEffects[target.effectKey] = !nextReverted;
              }
              return {
                ...p,
                visualEffects: nextEffects,
                actions: p.actions.map((a) =>
                  a.id === actionId ? { ...a, reverted: nextReverted } : a,
                ),
                updatedAt: "Just now",
              };
            }),
          );
          showNotice(
            nextReverted ? "Snapshot reverted" : "Snapshot reapplied",
            "success",
          );
          setFilesRefreshKey((k) => k + 1);
        });
      });
      return;
    }

    updateActiveProject((p) => {
      const target = p.actions.find((a) => a.id === actionId);
      if (!target) return p;
      const nextReverted = !target.reverted;
      const nextEffects = { ...p.visualEffects };
      if (target.effectKey) {
        nextEffects[target.effectKey] = !nextReverted;
      }
      return {
        ...p,
        visualEffects: nextEffects,
        actions: p.actions.map((a) =>
          a.id === actionId ? { ...a, reverted: nextReverted } : a,
        ),
        updatedAt: "Just now",
      };
    });
  };

  // Word click & Pause click (supports cue composer picking & existing cue re-binding)
  const handleWordClick = (word: WordToken) => {
    if (!activeProject) return;
    if (pickingCue) {
      if (!pickingCue.startWordId) {
        setPickingCue({ ...pickingCue, startWordId: word.id });
        return;
      }
      const startId = pickingCue.startWordId;
      const startWord = activeProject.words.find((w) => w.id === startId);
      const startIdx = activeProject.words.findIndex((w) => w.id === startId);
      const endIdx = activeProject.words.findIndex((w) => w.id === word.id);
      const [sw, ew] =
        startIdx <= endIdx
          ? [startWord ?? word, word]
          : [word, startWord ?? word];
      const anchor = {
        kind: "word_span" as const,
        startWordId: sw.id,
        endWordId: ew.id,
        fallbackStartText: sw.displayText,
        fallbackEndText: ew.displayText,
      };

      if (pickingCue.target === "composer") {
        setCueDraft((cur) => {
          if (!cur) return cur;
          if (!cur.action.trim()) {
            const suggestion = suggestCueAnimation({
              prompt: cur.promptText,
              anchorText: `${sw.displayText} ${ew.displayText}`,
            });
            return {
              ...cur,
              beatId: word.beatId,
              anchor,
              presetId: suggestion.presetId,
              targetSymbol: suggestion.targetSymbol,
              action: suggestion.action,
              desc: suggestion.desc,
              color: suggestion.color,
              highlightKey: suggestion.highlightKey,
            };
          }
          return { ...cur, beatId: word.beatId, anchor };
        });
        setActiveBeatId(word.beatId);
        setPickingCue(null);
        return;
      }

      updateActiveProject((p) => ({
        ...p,
        cues: p.cues.map((c) =>
          c.id === pickingCue.cueId
            ? {
                ...c,
                beatId: word.beatId,
                bindingStatus: "bound",
                anchor,
              }
            : c,
        ),
      }));
      setPickingCue(null);
      return;
    }

    setActiveBeatId(word.beatId);
    setPlayhead(word.start);
    const hitCue = activeProject.cues.find(
      (c) =>
        c.anchor.kind === "word_span" &&
        c.bindingStatus === "bound" &&
        activeProject.words.findIndex((x) => x.id === word.id) >=
          activeProject.words.findIndex((x) => x.id === (c.anchor as { startWordId: string }).startWordId) &&
        activeProject.words.findIndex((x) => x.id === word.id) <=
          activeProject.words.findIndex((x) => x.id === (c.anchor as { endWordId: string }).endWordId),
    );
    if (hitCue) setActiveCueId(hitCue.id);
  };

  const handlePauseClick = (beatId: string) => {
    if (!pickingCue) return;
    if (pickingCue.target === "composer") {
      setCueDraft((cur) => {
        if (!cur) return cur;
        const anchor = { kind: "pause_after" as const, beatId };
        if (!cur.action.trim()) {
          const suggestion = suggestCueAnimation({
            prompt: cur.promptText,
            isPause: true,
          });
          return {
            ...cur,
            beatId,
            anchor,
            color: "pause",
            presetId: suggestion.presetId,
            targetSymbol: suggestion.targetSymbol,
            action: suggestion.action,
            desc: suggestion.desc,
            highlightKey: suggestion.highlightKey,
          };
        }
        return { ...cur, beatId, anchor, color: "pause" };
      });
      setActiveBeatId(beatId);
      setPickingCue(null);
      return;
    }

    updateActiveProject((p) => ({
      ...p,
      cues: p.cues.map((c) =>
        c.id === pickingCue.cueId
          ? {
              ...c,
              beatId,
              color: "pause",
              bindingStatus: "bound",
              anchor: { kind: "pause_after", beatId },
            }
          : c,
      ),
    }));
    setPickingCue(null);
  };

  const handleSelectTake = (beatId: string, takeId: string) => {
    updateActiveProject((p) => ({
      ...p,
      beats: p.beats.map((b) => {
        if (b.id !== beatId) return b;
        const tk = b.takes.find((t) => t.id === takeId);
        if (!tk) return b;
        return {
          ...b,
          activeTakeId: tk.id,
          voiceSource: tk.source,
          pauseAfter: {
            ...b.pauseAfter,
            kind: tk.source === "voice" ? "natural" : "synthetic",
          },
          renderStale: true,
        };
      }),
    }));
  };

  const handleSaveRecordedTake = (beatId: string, durationSec: number) => {
    const nowTime = new Date().toTimeString().slice(0, 5);
    updateActiveProject((p) => ({
      ...p,
      beats: p.beats.map((b) => {
        if (b.id !== beatId) return b;
        const voiceCount = b.takes.filter((t) => t.source === "voice").length;
        const newTake = {
          id: `take_${Date.now()}`,
          label: `Take ${voiceCount + 1}`,
          source: "voice" as const,
          durationSec,
          lufs: -16.0,
          createdAt: nowTime,
        };
        return {
          ...b,
          voiceSource: "voice",
          activeTakeId: newTake.id,
          takes: [...b.takes, newTake],
          pauseAfter: { ...b.pauseAfter, kind: "natural" },
          renderStale: true,
        };
      }),
    }));
  };

  const handleCreateProject = (payload: NewProjectPayload) => {
    if (backendConnectedRef.current) {
      setPipelineJob({
        id: "starting",
        label: "create_project",
        stepIndex: 1,
        totalSteps: 3,
        stepLabel:
          payload.sourceMode === "script"
            ? "Parsing script & creating project…"
            : payload.sourceMode === "blank"
              ? "Creating blank project…"
              : "Starting storyboard generation…",
        percent: 8,
        attempt: 1,
        maxAttempts: settingsRef.current.retryCap,
      });

      void startCreateProjectJobApi({
        sourceMode: payload.sourceMode,
        title: payload.title,
        topic: payload.topic,
        lesson: payload.lesson,
        kind: payload.kind,
        prompt: payload.prompt,
        scriptText: payload.scriptText,
        scriptFilename: payload.scriptFilename,
        scriptHandling: payload.scriptHandling,
        audioMode: payload.audioMode,
        aspect: payload.aspect,
        styleKitId: payload.styleKitId,
        rendererId: payload.rendererId,
        generateInitialScene: payload.generateInitialScene,
        assets: payload.assets,
        storyboardModel: settingsRef.current.modelRouting.storyboard,
        codegenModel: settingsRef.current.modelRouting.codegen,
        retryCap: settingsRef.current.retryCap,
      }).then((started) => {
        if (!started?.jobId) {
          setPipelineJob(null);
          showNotice("Failed to start project creation job", "error");
          return;
        }
        setNewProjectInitialOrg(null);
        setNewProjectInitialMode(null);
        setNewProjectInitialAggregate(null);
        startWatchingJob(started.jobId, (result) => {
          const created =
            result?.project && typeof result.project === "object"
              ? (result.project as Project)
              : null;
          if (!created) {
            showNotice("Project creation finished without project payload", "error");
            return;
          }
          const sel = getInitialSelectionForProject(created);
          setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          setActiveProjectId(created.id);
          setActiveChapterId(sel.chapterId);
          setActiveBeatId(sel.beatId);
          setActiveCueId(sel.cueId);
          setPlayhead(sel.playhead);
          setDraftMarkup({ strokes: [], callouts: [] });
          setUndoStack([]);
          setSelected(null);
          setChapterMedia({
            videoUrl: typeof result?.videoUrl === "string" ? result.videoUrl : null,
            keyframes: Array.isArray(result?.keyframes)
              ? (result.keyframes as Array<{ time: number; url: string }>)
              : [],
            sourceCode: typeof result?.sourceCode === "string" ? result.sourceCode : null,
            qaVerdict: null,
            beforeKeyframeUrl: null,
            afterKeyframeUrl: null,
          });
          setFilesRefreshKey((k) => k + 1);
          setActiveTab("storyboard");
          setRightSidebarOpen(true);
          setRightSidebarPanel(payload.sourceMode === "blank" ? "files" : "script");
          void refreshLiveUsage();
          showNotice(`Created "${created.title}"`, "success");
        });
      });
      return;
    }

    const newProj = buildProjectFromCreateInput({
      sourceMode: payload.sourceMode,
      title: payload.title,
      topic: payload.topic,
      lesson: payload.lesson,
      kind: payload.kind,
      prompt: payload.prompt,
      scriptText: payload.scriptText,
      scriptFilename: payload.scriptFilename,
      scriptHandling: payload.scriptHandling,
      audioMode: payload.audioMode,
      aspect: payload.aspect,
      rendererId: payload.rendererId,
      styleKitId: payload.styleKitId,
      assets: payload.assets,
    });
    setNewProjectInitialOrg(null);
    setNewProjectInitialMode(null);
    setNewProjectInitialAggregate(null);
    const sel = getInitialSelectionForProject(newProj);
    setProjects((prev) => [newProj, ...prev]);
    if (backendConnectedRef.current && hydratedFromServerRef.current) {
      void saveProjectApi(newProj);
    }
    setActiveProjectId(newProj.id);
    setActiveChapterId(sel.chapterId);
    setActiveBeatId(sel.beatId);
    setActiveCueId(sel.cueId);
    setPlayhead(sel.playhead);
    setDraftMarkup({ strokes: [], callouts: [] });
    setUndoStack([]);
    setSelected(null);
    setFilesRefreshKey((k) => k + 1);
    setActiveTab("storyboard");
    setRightSidebarOpen(true);
    setRightSidebarPanel(payload.sourceMode === "blank" ? "files" : "script");
    showNotice(`Created "${newProj.title}"`, "success");
  };

  if (!bootChecked) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col items-center justify-center gap-3 bg-[#141414] text-[#e5e5e5]">
        <div className="w-11 h-11 rounded-xl bg-[#e5e5e5] text-[#141414] flex items-center justify-center studio-serif italic text-[26px] font-bold">
          ∂
        </div>
        <div className="studio-mono text-[12px] text-[#9d9d9d]">
          Connecting to Derivative Studio…
        </div>
      </div>
    );
  }

  if (setupOpen) {
    return (
      <SetupWizard
        settings={settings}
        health={serverHealth}
        backendConnected={backendConnected}
        modelsResponse={modelsResponse}
        modelsLoading={modelsLoading}
        usageLoading={usageLoading}
        healthLoading={healthLoading}
        onUpdateSettings={setSettings}
        onApplyLiveUsage={applyLiveUsage}
        onRecheckHealth={recheckHealth}
        onRefreshUsage={refreshLiveUsage}
        onRefreshModels={refreshModels}
        onComplete={handleCompleteSetup}
      />
    );
  }

  const renderEmptyProjectCard = (viewLabel: string) => (
    <main className="flex-1 min-h-0 flex items-center justify-center px-6 py-8 studio-dot-bg">
      <div className="w-full max-w-[560px] rounded-xl bg-[#181818] border border-[#2b2b2b] shadow-[0_24px_64px_rgba(0,0,0,0.55)] p-8 flex flex-col items-center text-center gap-4">
        <div className="w-12 h-12 rounded-xl bg-[#222222] border border-[#383838] flex items-center justify-center text-[#9d9d9d]">
          <FolderOpen className="w-6 h-6" />
        </div>
        <div>
          <h2 className="studio-serif text-[22px] font-bold text-[#e5e5e5]">
            No project open for {viewLabel}
          </h2>
          <p className="text-[13px] text-[#9d9d9d] mt-1.5 leading-relaxed max-w-[420px]">
            Create a new explainer from a script, idea prompt, or blank canvas, load the optional Question 16 sample project, or open an existing project.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
          <button
            type="button"
            onClick={handleOpenNewProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Project →
          </button>
          <button
            type="button"
            onClick={handleLoadSampleProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[#e5e5e5] text-[12.5px] font-semibold transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d29922]" />
            Load Sample Project (Question 16)
          </button>
          <button
            type="button"
            onClick={() => {
              setProjectsModalTab("projects");
              setProjectsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1f1f1f] hover:bg-[#2a2d2e] border border-[#2b2b2b] text-[#cccccc] hover:text-[#e5e5e5] text-[12.5px] font-semibold transition cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Projects
          </button>
        </div>
      </div>
    </main>
  );

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#141414] text-[#e5e5e5]">
      <TopBar
        project={activeProject}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onChangeAspect={(aspect) =>
          updateActiveProject((p) => ({
            ...p,
            aspect,
            beats: p.beats.map((b) => ({ ...b, renderStale: true })),
          }))
        }
        settings={settings}
        backendConnected={backendConnected}
        lastSavedAt={lastSavedAt}
        leftSidebarOpen={leftSidebarOpen}
        onToggleLeftSidebar={() => setLeftSidebarOpen((v) => !v)}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => setRightSidebarOpen((v) => !v)}
        activeBeatTitle={activeBeat?.title ?? null}
        onOpenProjects={() => {
          setProjectsModalTab("projects");
          setProjectsOpen(true);
        }}
        onOpenCheckpoints={() => {
          setLeftSidebarOpen(true);
          setLeftSidebarPanel("checkpoints");
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftSidebar
          open={leftSidebarOpen}
          activePanel={leftSidebarPanel}
          onSelectPanel={setLeftSidebarPanel}
          onToggleOpen={() => setLeftSidebarOpen((v) => !v)}
          projects={projects}
          activeProjectId={activeProjectId}
          activeBeatId={activeBeatId}
          activeChapterId={activeChapterId}
          checkpoints={checkpoints}
          settings={settings}
          modelsResponse={modelsResponse}
          modelsLoading={modelsLoading}
          onNewProject={handleOpenNewProject}
          onNewProjectIn={handleOpenNewProjectIn}
          onUpdateProjectOrg={handleUpdateProjectOrg}
          onSelectProject={selectProject}
          onSelectBeat={handleSelectProjectBeat}
          onSelectChapter={handleSelectProjectChapter}
          onAddChapter={handleAddChapter}
          onDeleteChapter={handleDeleteChapter}
          onCompileProjects={handleCompileProjects}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onExportProject={handleExportProject}
          onImportProjectFile={handleImportProjectFile}
          onSaveCheckpoint={handleSaveCheckpoint}
          onRestoreCheckpoint={handleRestoreCheckpoint}
          onDeleteCheckpoint={handleDeleteCheckpoint}
          onLoadSampleProject={handleLoadSampleProject}
          onRefreshModels={() => {
            void refreshModels();
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {activeTab === "new-project" && (
            <NewProjectView
              onCreateProject={handleCreateProject}
              onLoadSampleProject={handleLoadSampleProject}
              onImportProjectFile={handleImportProjectFile}
              styleKits={styleKits}
              backendConnected={backendConnected}
              pipelineJob={pipelineJob}
              onCancelPipeline={cancelPipeline}
              existingTopics={existingTopics}
              existingLessonsByTopic={existingLessonsByTopic}
              initialOrg={newProjectInitialOrg}
              existingProjects={projects}
              initialMode={newProjectInitialMode}
              initialAggregate={newProjectInitialAggregate}
              onAggregateProjects={handleAggregateProjects}
              aggregating={aggregating}
            />
          )}

          {activeTab === "storyboard" &&
            (!activeProject || !activeBeat ? (
              renderEmptyProjectCard("Storyboard")
            ) : (
              <main className="flex-1 min-h-0 flex flex-col gap-2.5 px-3.5 py-2.5 overflow-hidden studio-dot-bg">
                <Filmstrip
                  chapters={activeProject.chapters}
                  activeChapterId={activeChapterId}
                  onSelectChapter={handleSelectChapter}
                  onAddChapter={() => handleAddChapter(activeProject.id)}
                  onDeleteChapter={(chId) => handleDeleteChapter(activeProject.id, chId)}
                  onRenameChapter={handleRenameChapter}
                  projectAspect={activeProject.aspect}
                  beats={chapterBeats}
                  allBeats={activeProject.beats}
                  words={activeProject.words}
                  activeBeatId={activeBeat.id}
                  threads={activeProject.threads}
                  styleKit={activeStyleKit}
                  visualEffects={activeProject.visualEffects}
                  onSelectBeat={handleSelectBeat}
                  onOpenBeatThreads={(beatId) => {
                    handleSelectBeat(beatId);
                    setRightSidebarOpen(true);
                    setRightSidebarPanel("threads");
                  }}
                  onCycleHandoff={(beatId) =>
                    updateActiveProject((p) => ({
                      ...p,
                      beats: p.beats.map((b) => {
                        if (b.id !== beatId) return b;
                        const idx = HANDOFF_MODES.indexOf(b.handoffMode);
                        return { ...b, handoffMode: HANDOFF_MODES[(idx + 1) % HANDOFF_MODES.length] };
                      }),
                    }))
                  }
                  onOpenAddBeat={(insertAfterBeatId) =>
                    setAddBeatModal({
                      open: true,
                      mode: "insert",
                      insertAfterBeatId,
                      splitBeatId: activeBeat.id,
                    })
                  }
                  onRerenderStale={() => {
                    if (backendConnectedRef.current) {
                      handleRenderDraft(false);
                      return;
                    }
                    runPipelineJob("Re-rendering stale beats", () =>
                      updateActiveProject((p) => ({
                        ...p,
                        beats: p.beats.map((b) => ({ ...b, renderStale: false })),
                      })),
                    );
                  }}
                  pipelineRunning={!!pipelineJob}
                />

                <div className="flex-1 min-h-0 grid grid-cols-[minmax(280px,340px)_1fr] gap-3 overflow-hidden">
                  <CueChainPanel
                    beat={activeBeat}
                    nextBeat={nextBeat}
                    cues={activeBeatCues}
                    allBeats={activeProject.beats}
                    words={activeProject.words}
                    activeCueId={activeCue?.id ?? ""}
                    pickingCue={pickingCue}
                    cueDraft={cueDraft}
                    onSelectCue={(cueId) => {
                      setActiveCueId(cueId);
                      const c = activeProject.cues.find((x) => x.id === cueId);
                      if (c) setPlayhead(getCueTimes(c, activeProject.beats, activeProject.words).start);
                    }}
                    onStartRebind={(cueId) =>
                      setPickingCue({ target: "existing_cue", cueId, startWordId: null })
                    }
                    onOpenNewCue={() => {
                      const bw = activeProject.words.filter((w) => w.beatId === activeBeat.id);
                      const anchor =
                        bw.length > 0
                          ? {
                              kind: "word_span" as const,
                              startWordId: bw[0].id,
                              endWordId: bw[Math.min(2, bw.length - 1)].id,
                              fallbackStartText: bw[0].displayText,
                              fallbackEndText: bw[Math.min(2, bw.length - 1)].displayText,
                            }
                          : null;
                      setCueDraft({
                        editingCueId: null,
                        beatId: activeBeat.id,
                        anchor,
                        color: "gold",
                        promptText: "",
                        presetId: "",
                        targetSymbol: "",
                        action: "",
                        desc: "",
                        highlightKey: "",
                      });
                    }}
                    onOpenEditCue={(cue) =>
                      setCueDraft({
                        editingCueId: cue.id,
                        beatId: cue.beatId,
                        anchor: cue.anchor,
                        color: cue.color,
                        promptText: "",
                        presetId: "",
                        targetSymbol: "",
                        action: cue.action,
                        desc: cue.desc,
                        highlightKey: cue.highlightKey,
                      })
                    }
                    onChangeCueDraft={setCueDraft}
                    onStartPickForComposer={() =>
                      setPickingCue({ target: "composer", cueId: "composer", startWordId: null })
                    }
                    onSaveCueDraft={(draft) => {
                      if (!draft.anchor || !draft.action.trim()) return;
                      if (draft.editingCueId) {
                        const editingId = draft.editingCueId;
                        updateActiveProject((p) => ({
                          ...p,
                          cues: p.cues.map((c) =>
                            c.id === editingId
                              ? {
                                  ...c,
                                  beatId: draft.beatId,
                                  anchor: draft.anchor!,
                                  bindingStatus: "bound",
                                  color: draft.color,
                                  action: draft.action.trim(),
                                  desc: draft.desc.trim(),
                                  highlightKey: draft.highlightKey,
                                }
                              : c,
                          ),
                          beats: p.beats.map((b) =>
                            b.id === draft.beatId ? { ...b, renderStale: true } : b,
                          ),
                          updatedAt: "Just now",
                        }));
                        setActiveCueId(editingId);
                      } else {
                        const newCue: Cue = {
                          id: `c_${Date.now()}`,
                          beatId: draft.beatId,
                          anchor: draft.anchor,
                          bindingStatus: "bound",
                          color: draft.color,
                          action: draft.action.trim(),
                          desc: draft.desc.trim(),
                          highlightKey: draft.highlightKey,
                        };
                        updateActiveProject((p) => ({
                          ...p,
                          cues: [...p.cues, newCue],
                          beats: p.beats.map((b) =>
                            b.id === draft.beatId ? { ...b, renderStale: true } : b,
                          ),
                          updatedAt: "Just now",
                        }));
                        setActiveCueId(newCue.id);
                        setActiveBeatId(draft.beatId);
                      }
                      setCueDraft(null);
                      setPickingCue(null);
                    }}
                    onDeleteCue={(cueId) => {
                      const target = activeProject.cues.find((c) => c.id === cueId);
                      updateActiveProject((p) => ({
                        ...p,
                        cues: p.cues.filter((c) => c.id !== cueId),
                        beats: target
                          ? p.beats.map((b) =>
                              b.id === target.beatId ? { ...b, renderStale: true } : b,
                            )
                          : p.beats,
                        updatedAt: "Just now",
                      }));
                      setCueDraft((cur) => (cur?.editingCueId === cueId ? null : cur));
                      setActiveCueId((cur) => (cur === cueId ? "" : cur));
                    }}
                  />

                  <MarkupStage
                    beat={activeBeat}
                    allBeats={activeProject.beats}
                    words={activeProject.words}
                    activeCue={activeCue}
                    aspect={activeProject.aspect}
                    mode={renderMode}
                    styleKit={activeStyleKit}
                    visualEffects={activeProject.visualEffects}
                    openBeatThreads={openBeatThreads}
                    draftMarkup={draftMarkup}
                    onChangeDraftMarkup={handleChangeDraftMarkup}
                    canUndo={undoStack.length > 0}
                    onUndo={handleUndo}
                    selected={selected}
                    onSelect={setSelected}
                    mkTool={mkTool}
                    onChangeTool={setMkTool}
                    mkColor={mkColor}
                    onChangeColor={handleChangeColor}
                    onDeleteSelected={handleDeleteSelected}
                    onClearAll={handleClearAll}
                    onCreateThread={handleCreateThread}
                    playhead={playhead}
                    renderedVideoUrl={chapterMedia?.videoUrl ?? null}
                    backendConnected={backendConnected}
                    onRenderDraft={handleRenderDraft}
                    isPlaying={isPlaying}
                    loopBeat={loopBeat}
                    speed={speed}
                    onTogglePlay={() => setIsPlaying((v) => !v)}
                    onPrevBeat={() => {
                      const idx = Math.max(0, activeBeatIdxInChapter - 1);
                      handleSelectBeat(chapterBeats[idx].id);
                    }}
                    onNextBeat={() => {
                      const idx = Math.min(chapterBeats.length - 1, activeBeatIdxInChapter + 1);
                      handleSelectBeat(chapterBeats[idx].id);
                    }}
                    onToggleLoop={() => setLoopBeat((v) => !v)}
                    onToggleSpeed={() => setSpeed((s) => (s === 1.0 ? 1.5 : 1.0))}
                    onChangeMode={setRenderMode}
                    pipelineJob={pipelineJob}
                    onCancelPipeline={cancelPipeline}
                    lightbox={lightbox}
                    onChangeLightbox={setLightbox}
                  />
                </div>

                <WaveformTimeline
                  beats={chapterBeats}
                  allBeats={activeProject.beats}
                  cues={chapterCues}
                  words={activeProject.words}
                  duration={totalDuration}
                  playhead={playhead}
                  activeBeatId={activeBeat.id}
                  activeCueId={activeCue?.id ?? ""}
                  onScrubStart={() => {
                    if (isPlaying) setIsPlaying(false);
                  }}
                  onSeek={(t) => {
                    setPlayhead(t);
                    const matchedBeat =
                      chapterBeats.find((b) => {
                        const bd = getBeatTimingBounds(b, activeProject.words);
                        return t >= bd.start && t <= bd.end;
                      }) ??
                      (() => {
                        const hw = activeProject.words.find((w) => t >= w.start && t <= w.end);
                        return hw ? chapterBeats.find((b) => b.id === hw.beatId) : undefined;
                      })();
                    if (matchedBeat && matchedBeat.id !== activeBeatId) {
                      setActiveBeatId(matchedBeat.id);
                    }
                  }}
                  onSelectCue={(c) => {
                    setActiveCueId(c.id);
                    setActiveBeatId(c.beatId);
                    setPlayhead(getCueTimes(c, activeProject.beats, activeProject.words).start);
                  }}
                />
              </main>
            ))}

          {activeTab === "style" &&
            (!activeProject ? (
              renderEmptyProjectCard("Style Studio")
            ) : (
              <StyleStudioView
                styleKits={styleKits}
                activeKitId={activeProject.styleKitId}
                aspect={activeProject.aspect}
                visualEffects={activeProject.visualEffects}
                styleModelName={settings.modelRouting.styleDesigner}
                backendConnected={backendConnected}
                onSelectKit={(id) =>
                  updateActiveProject((p) => ({
                    ...p,
                    styleKitId: id,
                    beats: p.beats.map((b) => ({ ...b, renderStale: true })),
                  }))
                }
                onUpdateKit={(updated) => {
                  setStyleKits((prev) =>
                    prev.map((k) => (k.id === updated.id ? updated : k)),
                  );
                  if (backendConnectedRef.current && hydratedFromServerRef.current) {
                    void saveStyleApi(updated);
                  }
                  updateActiveProject((p) => ({
                    ...p,
                    beats: p.beats.map((b) => ({ ...b, renderStale: true })),
                  }));
                }}
                onCreateKit={(newKit) => {
                  setStyleKits((prev) => [...prev, newKit]);
                  if (backendConnectedRef.current && hydratedFromServerRef.current) {
                    void saveStyleApi(newKit);
                  }
                  updateActiveProject((p) => ({
                    ...p,
                    styleKitId: newKit.id,
                    beats: p.beats.map((b) => ({ ...b, renderStale: true })),
                    updatedAt: "Just now",
                  }));
                }}
              />
            ))}

          {activeTab === "audio" &&
            (!activeProject ? (
              renderEmptyProjectCard("Voice & Audio")
            ) : (
              <VoiceAudioView
                beats={activeProject.beats}
                dict={activeProject.pronunciationDict}
                onSelectTake={handleSelectTake}
                onAddDictEntry={(symbol, spoken) =>
                  updateActiveProject((p) => ({
                    ...p,
                    pronunciationDict: [...p.pronunciationDict, { symbol, spoken }],
                    words: p.words.map((w) =>
                      w.displayText === symbol
                        ? { ...w, spokenText: normalizeMathSpeech(w.displayText, [...p.pronunciationDict, { symbol, spoken }]) }
                        : w,
                    ),
                  }))
                }
                onApplyAudioSwap={() =>
                  updateActiveProject((p) => ({
                    ...p,
                    beats: p.beats.map((b) => ({ ...b, renderStale: true })),
                  }))
                }
              />
            ))}
        </div>

        <RightSidebar
          open={rightSidebarOpen}
          activePanel={rightSidebarPanel}
          onSelectPanel={setRightSidebarPanel}
          onToggleOpen={() => setRightSidebarOpen((v) => !v)}
          project={activeProject}
          activeBeat={activeBeat}
          activeChapterId={activeChapterId}
          chapterBeats={chapterBeats}
          chapterCues={chapterCues}
          playhead={playhead}
          isPlaying={isPlaying}
          pickingCue={pickingCue}
          onCancelPicking={() => setPickingCue(null)}
          onWordClick={handleWordClick}
          onPauseClick={handlePauseClick}
          onSaveBeatText={(beatId, newText) =>
            updateActiveProject((p) => reconcileEditedBeat(p, beatId, newText))
          }
          onUpdatePause={(beatId, nextDuration) =>
            updateActiveProject((p) => ({
              ...p,
              beats: p.beats.map((b) =>
                b.id === beatId
                  ? {
                      ...b,
                      pauseAfter:
                        b.pauseAfter.kind === "natural"
                          ? {
                              ...b.pauseAfter,
                              trimOffsetSec: +(
                                nextDuration - b.pauseAfter.durationSec
                              ).toFixed(2),
                            }
                          : { ...b.pauseAfter, durationSec: nextDuration },
                      renderStale: true,
                    }
                  : b,
              ),
            }))
          }
          onSaveSpokenOverride={(wordId, symbol, spoken) =>
            updateActiveProject((p) => ({
              ...p,
              words: p.words.map((w) =>
                w.id === wordId ? { ...w, spokenOverride: spoken, spokenText: spoken } : w,
              ),
              pronunciationDict: p.pronunciationDict.some((d) => d.symbol === symbol)
                ? p.pronunciationDict.map((d) =>
                    d.symbol === symbol ? { symbol, spoken } : d,
                  )
                : [...p.pronunciationDict, { symbol, spoken }],
            }))
          }
          onSelectTake={handleSelectTake}
          onSaveRecordedTake={handleSaveRecordedTake}
          onOpenSplitBeat={(beatId) =>
            setAddBeatModal({
              open: true,
              mode: "split",
              insertAfterBeatId: beatId,
              splitBeatId: beatId,
            })
          }
          chapterTitle={activeChapter?.title}
          onApplyChapterScript={handleApplyChapterScript}
          onJumpToThread={handleJumpToThread}
          onDismissThread={(tid) =>
            updateActiveProject((p) => ({
              ...p,
              threads: p.threads.map((t) =>
                t.id === tid ? { ...t, dismissed: true } : t,
              ),
            }))
          }
          onReopenThread={(tid) =>
            updateActiveProject((p) => ({
              ...p,
              threads: p.threads.map((t) =>
                t.id === tid ? { ...t, dismissed: false } : t,
              ),
            }))
          }
          onReplyThread={handleReplyThread}
          onToggleRevertAction={handleToggleRevertAction}
          chapterSourceCode={chapterMedia?.sourceCode ?? null}
          qaVerdict={chapterMedia?.qaVerdict ?? null}
          keyframes={chapterMedia?.keyframes ?? []}
          backendConnected={backendConnected}
          filesRefreshKey={filesRefreshKey}
          onSaveAndRenderSource={handleSaveAndRenderSource}
        />
      </div>

      <PlanUsageBar
        planUsage={Array.isArray(settings.planUsage) ? settings.planUsage : []}
        cliAccounts={settings.cliAccounts}
        modelRouting={settings.modelRouting}
        projectSpendUsd={activeProject?.spendUsd ?? 0}
        spendCapUsd={settings.spendCapUsd}
        backendConnected={backendConnected}
        rendererLabel={activeChapter?.rendererId === "manim" ? "Manim CE" : "Skia Animator"}
        leftSidebarOpen={leftSidebarOpen}
        onToggleLeftSidebar={() => setLeftSidebarOpen((v) => !v)}
        rightSidebarOpen={rightSidebarOpen}
        onToggleRightSidebar={() => setRightSidebarOpen((v) => !v)}
        lastSavedAt={lastSavedAt}
        onRefreshUsage={() => {
          void refreshLiveUsage();
        }}
        onOpenAccounts={() => setSettingsOpen(true)}
      />

      {statusNotice && (
        <div
          className={`fixed bottom-11 right-5 z-50 max-w-[440px] px-3.5 py-2 rounded-lg border shadow-2xl flex items-center gap-2.5 studio-mono text-[11.5px] font-semibold ${
            statusNotice.tone === "error"
              ? "bg-[#2b1517]/95 border-[#f85149]/55 text-red-100"
              : statusNotice.tone === "success"
                ? "bg-[#132419]/95 border-[#3fb950]/50 text-emerald-100"
                : "bg-[#1f1f1f]/95 border-[#3794ff]/45 text-[#e5e5e5]"
          }`}
        >
          <span className="min-w-0 break-words leading-snug">{statusNotice.text}</span>
          <button
            onClick={() => setStatusNotice(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0 font-bold"
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      <ProjectsModal
        open={projectsOpen}
        initialTab={projectsModalTab}
        projects={projects}
        activeProjectId={activeProjectId}
        checkpoints={checkpoints}
        lastSavedAt={lastSavedAt}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={selectProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onNewProject={handleOpenNewProject}
        onExportProject={handleExportProject}
        onImportProjectFile={handleImportProjectFile}
        onSaveCheckpoint={handleSaveCheckpoint}
        onRestoreCheckpoint={handleRestoreCheckpoint}
        onDeleteCheckpoint={handleDeleteCheckpoint}
        onLoadSampleProject={handleLoadSampleProject}
        onResetDemoProjects={handleResetDemoProjects}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        backendConnected={backendConnected}
        modelsResponse={modelsResponse}
        modelsLoading={modelsLoading}
        onUpdate={setSettings}
        onApplyLiveUsage={applyLiveUsage}
        onRefreshUsage={refreshLiveUsage}
        onRefreshModels={refreshModels}
        onRecheckHealth={recheckHealth}
        onRerunSetup={handleRerunSetup}
        onClose={() => setSettingsOpen(false)}
      />

      {activeProject && (
        <AddBeatModal
          open={addBeatModal.open}
          initialMode={addBeatModal.mode}
          initialInsertAfterBeatId={addBeatModal.insertAfterBeatId}
          initialSplitBeatId={addBeatModal.splitBeatId}
          chapterBeats={chapterBeats}
          allBeats={activeProject.beats}
          words={activeProject.words}
          activeChapterId={activeChapterId}
          onClose={() => setAddBeatModal((m) => ({ ...m, open: false }))}
          onInsertBeat={(input: InsertBeatInput) => {
            const { project: nextProject, newBeatId } = insertNewBeat(activeProject, input);
            setProjects((prev) =>
              prev.map((p) => (p.id === activeProjectId ? nextProject : p)),
            );
            setActiveBeatId(newBeatId);
            setActiveCueId("");
            const newBeat = nextProject.beats.find((b) => b.id === newBeatId);
            if (newBeat) {
              setPlayhead(getBeatTimingBounds(newBeat, nextProject.words).start);
            }
          }}
          onSplitBeat={(input: SplitBeatInput) => {
            const { project: nextProject, newBeatId } = splitBeatAtWord(activeProject, input);
            setProjects((prev) =>
              prev.map((p) => (p.id === activeProjectId ? nextProject : p)),
            );
            setActiveBeatId(newBeatId);
            const firstCue = nextProject.cues.find((c) => c.beatId === newBeatId);
            setActiveCueId(firstCue?.id ?? "");
            const newBeat = nextProject.beats.find((b) => b.id === newBeatId);
            if (newBeat) {
              setPlayhead(getBeatTimingBounds(newBeat, nextProject.words).start);
            }
          }}
        />
      )}

      {activeProject && (
        <ExportModal
          open={exportOpen}
          aspect={activeProject.aspect}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
