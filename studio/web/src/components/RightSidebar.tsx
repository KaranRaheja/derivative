import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderTree,
  MessageSquare,
  Play,
  RefreshCw,
  Save,
  Search,
} from "lucide-react";
import {
  fetchProjectFileContentApi,
  fetchProjectFilesApi,
  saveProjectFileContentApi,
} from "../api/studioClient";
import type {
  Beat,
  CommentThread,
  Cue,
  HistoryAction,
  PickingCueState,
  Project,
  ProjectFileContentResponse,
  ProjectFileNode,
  ProjectFilesResponse,
  QaVerdict,
  RightSidebarPanel,
  WordToken,
} from "../types/studio";
import { getCueTimes } from "../utils/mathNormalizer";
import { ScriptPanel } from "./ScriptPanel";

export interface RightSidebarProps {
  open: boolean;
  activePanel: RightSidebarPanel;
  onSelectPanel: (panel: RightSidebarPanel) => void;
  onToggleOpen: () => void;
  project: Project | null;
  activeBeat: Beat | null;
  activeChapterId: string;
  chapterBeats: Beat[];
  chapterCues: Cue[];
  playhead: number;
  isPlaying: boolean;
  pickingCue: PickingCueState | null;
  onCancelPicking: () => void;
  onWordClick: (word: WordToken) => void;
  onPauseClick: (beatId: string) => void;
  onSaveBeatText: (beatId: string, newText: string) => void;
  onUpdatePause: (beatId: string, nextDuration: number) => void;
  onSaveSpokenOverride: (wordId: string, symbol: string, spoken: string) => void;
  onSelectTake: (beatId: string, takeId: string) => void;
  onSaveRecordedTake: (beatId: string, durationSec: number) => void;
  onOpenSplitBeat: (beatId: string) => void;
  chapterTitle?: string;
  onApplyChapterScript?: (
    rawScript: string,
    mode: "replace" | "append",
    filename?: string,
  ) => void;
  onJumpToThread: (thread: CommentThread) => void;
  onDismissThread: (threadId: string) => void;
  onReopenThread: (threadId: string) => void;
  onReplyThread: (threadId: string, text: string) => void;
  onToggleRevertAction: (actionId: string) => void;
  chapterSourceCode?: string | null;
  qaVerdict?: QaVerdict | null;
  keyframes?: Array<{ time: number; url: string }>;
  backendConnected?: boolean;
  filesRefreshKey?: number;
  onSaveAndRenderSource?: (code: string) => void;
}

const EDITABLE_EXTS = new Set(["py", "md", "txt", "json", "toml", "srt", "vtt"]);

function getExt(filePath: string): string {
  const name = filePath.split("/").pop() ?? "";
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

function fileIcon(node: ProjectFileNode) {
  const ext = (node.ext ?? getExt(node.name)).toLowerCase();
  if (ext === "py" || ext === "js" || ext === "ts" || ext === "css" || ext === "toml") {
    return <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[#3794ff]" />;
  }
  if (ext === "json") {
    return <FileJson className="w-3.5 h-3.5 shrink-0 text-[#d29922]" />;
  }
  if (["png", "jpg", "jpeg", "webp", "gif", "svg"].includes(ext)) {
    return <FileImage className="w-3.5 h-3.5 shrink-0 text-[#3fb950]" />;
  }
  if (["mp4", "mov", "webm", "wav", "mp3", "m4a", "flac", "ogg"].includes(ext)) {
    return <FileVideo className="w-3.5 h-3.5 shrink-0 text-[#d29922]" />;
  }
  return <FileText className="w-3.5 h-3.5 shrink-0 text-[#9d9d9d]" />;
}

function filterFileTree(nodes: ProjectFileNode[], query: string): ProjectFileNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: ProjectFileNode[] = [];
  for (const node of nodes) {
    if (node.kind === "dir") {
      const children = filterFileTree(node.children ?? [], q);
      if (node.name.toLowerCase().includes(q) || children.length > 0) {
        out.push({ ...node, children });
      }
    } else if (
      node.name.toLowerCase().includes(q) ||
      node.path.toLowerCase().includes(q)
    ) {
      out.push(node);
    }
  }
  return out;
}

function collectDefaultExpanded(nodes: ProjectFileNode[]): Record<string, boolean> {
  const expanded: Record<string, boolean> = {};
  const defaults = new Set(["script", "chapters", "assets"]);
  const walk = (list: ProjectFileNode[], depth: number) => {
    for (const node of list) {
      if (node.kind !== "dir") continue;
      if (depth === 0 || defaults.has(node.name.toLowerCase())) {
        expanded[node.path] = true;
      }
      if (node.children && depth < 1) {
        walk(node.children, depth + 1);
      }
    }
  };
  walk(nodes, 0);
  return expanded;
}

function buildVirtualTree(
  project: Project,
  activeChapterId: string,
  chapterBeats: Beat[],
  chapterCues: Cue[],
  chapterSourceCode: string | null,
): { files: ProjectFilesResponse; contents: Record<string, ProjectFileContentResponse> } {
  const contents: Record<string, ProjectFileContentResponse> = {};

  const scriptMd = project.beats
    .map((b) => `## Beat ${b.num} — ${b.title}\n\n${b.text}`)
    .join("\n\n");
  contents["script/script.md"] = {
    path: "script/script.md",
    kind: "text",
    mime: "text/markdown",
    size: scriptMd.length,
    editable: true,
    content: scriptMd,
    mediaUrl: null,
  };

  const chapterNodes: ProjectFileNode[] = project.chapters.map((ch) => {
    const chBeats = ch.id === activeChapterId
      ? chapterBeats
      : project.beats.filter((b) => b.chapterId === ch.id);
    const chCues = ch.id === activeChapterId
      ? chapterCues
      : project.cues.filter((c) => chBeats.some((b) => b.id === c.beatId));

    const generatedPy =
      ch.id === activeChapterId && chapterSourceCode !== null
        ? chapterSourceCode
        : [
            `# Chapter ${ch.num} — ${ch.title} (${ch.rendererId})`,
            ...chCues.map((c) => {
              const tm = getCueTimes(c, project.beats, project.words);
              if (c.anchor.kind === "pause_after") {
                return `with ctx.pause_after("${c.anchor.beatId}"):\n    self.play(${c.action.split(" ")[0]})`;
              }
              return `with ctx.word_span("${c.anchor.startWordId}", "${c.anchor.endWordId}"):  # "${tm.startLabel}" -> "${tm.endLabel}"\n    self.play(${c.action.split(" ")[0]})`;
            }),
          ].join("\n\n");

    const scenePath = `chapters/${ch.id}/scene.py`;
    contents[scenePath] = {
      path: scenePath,
      kind: "text",
      mime: "text/x-python",
      size: generatedPy.length,
      editable: true,
      content: generatedPy,
      mediaUrl: null,
    };

    const timelineJson = JSON.stringify(
      {
        chapterId: ch.id,
        aspect: project.aspect,
        beats: chBeats.map((b) => ({ id: b.id, num: b.num, title: b.title })),
        cues: chCues.map((c) => ({ id: c.id, action: c.action, color: c.color })),
      },
      null,
      2,
    );
    const timelinePath = `chapters/${ch.id}/timeline.json`;
    contents[timelinePath] = {
      path: timelinePath,
      kind: "text",
      mime: "application/json",
      size: timelineJson.length,
      editable: true,
      content: timelineJson,
      mediaUrl: null,
    };

    return {
      name: ch.id,
      path: `chapters/${ch.id}`,
      kind: "dir",
      size: null,
      ext: null,
      children: [
        {
          name: "scene.py",
          path: scenePath,
          kind: "file",
          size: generatedPy.length,
          ext: "py",
          children: null,
        },
        {
          name: "timeline.json",
          path: timelinePath,
          kind: "file",
          size: timelineJson.length,
          ext: "json",
          children: null,
        },
      ],
    };
  });

  const assetNodes: ProjectFileNode[] = project.referenceAssets.map((a) => {
    const ext = a.kind === "svg" ? "svg" : getExt(a.name) || "png";
    const assetPath = `assets/${a.name}`;
    contents[assetPath] = {
      path: assetPath,
      kind: a.kind === "svg" ? "text" : "image",
      mime: a.kind === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext}`,
      size: a.previewDataUrl?.length ?? 0,
      editable: false,
      content: null,
      mediaUrl: a.previewDataUrl ?? null,
    };
    return {
      name: a.name,
      path: assetPath,
      kind: "file",
      size: a.previewDataUrl?.length ?? 0,
      ext,
      children: null,
    };
  });

  const projectMeta = JSON.stringify(
    {
      id: project.id,
      slug: project.slug,
      title: project.title,
      aspect: project.aspect,
      styleKitId: project.styleKitId,
      beats: project.beats.length,
      chapters: project.chapters.length,
    },
    null,
    2,
  );
  contents["project.json"] = {
    path: "project.json",
    kind: "text",
    mime: "application/json",
    size: projectMeta.length,
    editable: true,
    content: projectMeta,
    mediaUrl: null,
  };

  const tree: ProjectFileNode[] = [
    {
      name: "assets",
      path: "assets",
      kind: "dir",
      size: null,
      ext: null,
      children: assetNodes,
    },
    {
      name: "chapters",
      path: "chapters",
      kind: "dir",
      size: null,
      ext: null,
      children: chapterNodes,
    },
    {
      name: "script",
      path: "script",
      kind: "dir",
      size: null,
      ext: null,
      children: [
        {
          name: "script.md",
          path: "script/script.md",
          kind: "file",
          size: scriptMd.length,
          ext: "md",
          children: null,
        },
      ],
    },
    {
      name: "project.json",
      path: "project.json",
      kind: "file",
      size: projectMeta.length,
      ext: "json",
      children: null,
    },
  ];

  return {
    files: {
      projectId: project.id,
      rootName: `projects/${project.slug} (local)`,
      tree,
    },
    contents,
  };
}

export function RightSidebar({
  open,
  activePanel,
  onSelectPanel,
  onToggleOpen,
  project,
  activeBeat,
  activeChapterId,
  chapterBeats,
  chapterCues,
  playhead,
  isPlaying,
  pickingCue,
  onCancelPicking,
  onWordClick,
  onPauseClick,
  onSaveBeatText,
  onUpdatePause,
  onSaveSpokenOverride,
  onSelectTake,
  onSaveRecordedTake,
  onOpenSplitBeat,
  chapterTitle,
  onApplyChapterScript,
  onJumpToThread,
  onDismissThread,
  onReopenThread,
  onReplyThread,
  onToggleRevertAction,
  chapterSourceCode = null,
  qaVerdict = null,
  keyframes = [],
  backendConnected = false,
  filesRefreshKey = 0,
  onSaveAndRenderSource,
}: RightSidebarProps) {
  // Threads state
  const [threadScope, setThreadScope] = useState<"all" | "beat">("all");
  const [threadStatus, setThreadStatus] = useState<"open" | "dismissed">("open");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [threadToast, setThreadToast] = useState("");

  // Files explorer state
  const [filesData, setFilesData] = useState<ProjectFilesResponse | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileFilter, setFileFilter] = useState("");
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedContent, setSelectedContent] = useState<ProjectFileContentResponse | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [editorText, setEditorText] = useState("");
  const [editorDirty, setEditorDirty] = useState(false);
  const [fileSaving, setFileSaving] = useState(false);
  const [fileStatusMsg, setFileStatusMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(
    null,
  );
  const [manualRefreshNonce, setManualRefreshNonce] = useState(0);

  const virtualBundle = useMemo(() => {
    if (!project) return null;
    return buildVirtualTree(
      project,
      activeChapterId,
      chapterBeats,
      chapterCues,
      chapterSourceCode,
    );
  }, [project, activeChapterId, chapterBeats, chapterCues, chapterSourceCode]);

  const effectiveFiles = useMemo(() => {
    if (backendConnected && filesData) return filesData;
    return virtualBundle?.files ?? null;
  }, [backendConnected, filesData, virtualBundle]);

  // Fetch file tree when backend connected and project / refresh changes
  useEffect(() => {
    if (!project || !backendConnected) {
      setFilesData(null);
      return;
    }
    let cancelled = false;
    setFilesLoading(true);
    void fetchProjectFilesApi(project.id).then((res) => {
      if (cancelled) return;
      setFilesLoading(false);
      if (res) {
        setFilesData(res);
        setExpandedDirs((prev) => ({
          ...collectDefaultExpanded(res.tree),
          ...prev,
        }));
      } else {
        setFilesData(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [project?.id, backendConnected, filesRefreshKey, manualRefreshNonce]);

  // Auto-expand default dirs for virtual offline tree
  useEffect(() => {
    if (!effectiveFiles) return;
    setExpandedDirs((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      return collectDefaultExpanded(effectiveFiles.tree);
    });
  }, [effectiveFiles]);

  // Reset selected file when switching projects
  useEffect(() => {
    setSelectedPath(null);
    setSelectedContent(null);
    setEditorText("");
    setEditorDirty(false);
    setFileStatusMsg(null);
    setExpandedDirs({});
  }, [project?.id]);

  const loadFile = useCallback(
    async (relPath: string) => {
      if (!project) return;
      setSelectedPath(relPath);
      setFileStatusMsg(null);
      setEditorDirty(false);

      if (backendConnected) {
        setContentLoading(true);
        const res = await fetchProjectFileContentApi(project.id, relPath);
        setContentLoading(false);
        if (res) {
          setSelectedContent(res);
          setEditorText(res.content ?? "");
          return;
        }
      }

      const fallback = virtualBundle?.contents[relPath] ?? null;
      setSelectedContent(fallback);
      setEditorText(fallback?.content ?? "");
    },
    [project, backendConnected, virtualBundle],
  );

  const handleSaveFile = async (andRender = false) => {
    if (!project || !selectedPath) return;
    setFileSaving(true);
    setFileStatusMsg(null);

    if (backendConnected) {
      const saved = await saveProjectFileContentApi(project.id, selectedPath, editorText);
      setFileSaving(false);
      if (saved) {
        setSelectedContent(saved);
        setEditorText(saved.content ?? editorText);
        setEditorDirty(false);
        if (andRender && onSaveAndRenderSource) {
          onSaveAndRenderSource(editorText);
          setFileStatusMsg({ tone: "ok", text: "Saved & triggered render." });
        } else {
          setFileStatusMsg({ tone: "ok", text: "Saved to disk." });
        }
        setManualRefreshNonce((n) => n + 1);
      } else {
        setFileStatusMsg({ tone: "error", text: "Failed to save file." });
      }
      return;
    }

    setFileSaving(false);
    if (andRender && onSaveAndRenderSource) {
      onSaveAndRenderSource(editorText);
      setEditorDirty(false);
      setFileStatusMsg({ tone: "ok", text: "Triggered render." });
    } else {
      setFileStatusMsg({ tone: "error", text: "Offline — connect studio-server to save." });
    }
  };

  // Safe SVG preview URL (when an SVG only has text content and no mediaUrl)
  const svgPreviewUrl = useMemo(() => {
    if (!selectedContent || !selectedPath) return null;
    if (getExt(selectedPath) !== "svg") return null;
    if (selectedContent.mediaUrl) return selectedContent.mediaUrl;
    if (selectedContent.content) {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(selectedContent.content)}`;
    }
    return null;
  }, [selectedContent, selectedPath]);

  const filteredTree = useMemo(() => {
    if (!effectiveFiles) return [];
    return filterFileTree(effectiveFiles.tree, fileFilter);
  }, [effectiveFiles, fileFilter]);

  const openThreadsCount = project ? project.threads.filter((t) => !t.dismissed).length : 0;
  const dismissedThreadsCount = project ? project.threads.filter((t) => t.dismissed).length : 0;
  const qaHealthy = qaVerdict ? qaVerdict.pass : project ? project.visualEffects.nudge3x : true;

  const filteredThreads = useMemo(() => {
    if (!project) return [];
    return project.threads.filter((t) => {
      const matchBeat =
        threadScope === "all" || (activeBeat ? t.beatId === activeBeat.id : true);
      const matchStatus = threadStatus === "open" ? !t.dismissed : t.dismissed;
      return matchBeat && matchStatus;
    });
  }, [project, activeBeat, threadScope, threadStatus]);

  const handleRailClick = (panel: RightSidebarPanel) => {
    if (open && activePanel === panel) {
      onToggleOpen();
    } else {
      onSelectPanel(panel);
      if (!open) onToggleOpen();
    }
  };

  const handleDismiss = (t: CommentThread) => {
    onDismissThread(t.id);
    setThreadToast(`Thread #${t.num} dismissed — edit stays revertible in History.`);
  };

  const submitReply = (tid: string) => {
    const val = (replies[tid] ?? "").trim();
    if (!val) return;
    onReplyThread(tid, val);
    setReplies((prev) => ({ ...prev, [tid]: "" }));
  };

  const renderTreeNodes = (nodes: ProjectFileNode[], depth: number) => {
    return nodes.map((node) => {
      if (node.kind === "dir") {
        const isExpanded = Boolean(fileFilter.trim()) || Boolean(expandedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() =>
                setExpandedDirs((prev) => ({
                  ...prev,
                  [node.path]: !isExpanded,
                }))
              }
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full pr-2 py-[3px] flex items-center gap-1.5 text-left text-[12px] text-[#cccccc] hover:bg-[#2a2d2e] hover:text-[#e5e5e5] rounded transition cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3 shrink-0 text-[#9d9d9d]" />
              ) : (
                <ChevronRight className="w-3 h-3 shrink-0 text-[#9d9d9d]" />
              )}
              {isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#3794ff]" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-[#9d9d9d]" />
              )}
              <span className="truncate flex-1 min-w-0">{node.name}</span>
            </button>
            {isExpanded && node.children && node.children.length > 0 && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const isSelected = selectedPath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => void loadFile(node.path)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          className={`w-full pr-2 py-[3px] flex items-center gap-1.5 text-left text-[12px] rounded transition cursor-pointer ${
            isSelected
              ? "bg-[#3794ff]/14 text-[#e5e5e5]"
              : "text-[#cccccc] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
          }`}
        >
          {fileIcon(node)}
          <span className="truncate flex-1 min-w-0">{node.name}</span>
          {node.size !== null && node.size !== undefined && node.size > 0 && (
            <span className="studio-mono text-[9.5px] text-[#6e6e6e] shrink-0">
              {formatBytes(node.size)}
            </span>
          )}
        </button>
      );
    });
  };

  const selectedExt = selectedPath ? getExt(selectedPath) : "";
  const isSelectedScenePy = Boolean(selectedPath && selectedPath.endsWith("scene.py"));
  const isSelectedEditable = Boolean(
    selectedContent &&
      (selectedContent.editable || EDITABLE_EXTS.has(selectedExt)) &&
      selectedContent.kind === "text" &&
      selectedExt !== "svg",
  );
  const isSelectedAudio = Boolean(
    selectedContent?.mime.startsWith("audio/") ||
      ["wav", "mp3", "m4a", "flac", "ogg"].includes(selectedExt),
  );

  const railItems: Array<{
    id: RightSidebarPanel;
    label: string;
    icon: typeof FileText;
    badge?: number;
    dot?: "healthy" | "warning";
  }> = [
    { id: "script", label: "Script", icon: FileText },
    { id: "files", label: "Files & Folders", icon: FolderTree },
    {
      id: "threads",
      label: "Threads",
      icon: MessageSquare,
      badge: openThreadsCount > 0 ? openThreadsCount : undefined,
    },
    { id: "history", label: "History", icon: Clock },
    {
      id: "qa",
      label: "QA ✓",
      icon: CheckSquare,
      dot: qaHealthy ? "healthy" : "warning",
    },
  ];

  return (
    <aside className="flex h-full shrink-0 select-none z-20">
      {/* Collapsible 390px Secondary Side Bar */}
      <div
        className={`h-full bg-[#1f1f1f] overflow-hidden transition-[width] duration-150 ease-out flex flex-col ${
          open ? "w-[390px] border-l border-[#2b2b2b]" : "w-0 border-l-0"
        }`}
      >
        <div className="w-[390px] h-full flex flex-col min-h-0">
          {/* SCRIPT PANEL */}
          {activePanel === "script" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  Script &amp; Pauses
                </span>
                {activeBeat && (
                  <span className="studio-mono text-[10px] text-[#9d9d9d] truncate">
                    Beat {activeBeat.num}
                  </span>
                )}
              </div>

              {!project || !activeBeat ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
                  <FileText className="w-7 h-7 text-[#6e6e6e]" />
                  <div className="text-[13px] font-medium text-[#e5e5e5]">No active script</div>
                  <p className="text-[11.5px] text-[#9d9d9d] max-w-[240px]">
                    Open or generate a project to inspect and edit word-synced narration beats.
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col bg-[#1f1f1f] [&>section]:flex-1 [&>section]:min-h-0 [&>section]:rounded-none [&>section]:bg-[#1f1f1f] [&>section]:border-0 [&>section]:shadow-none [&>section]:p-3">
                  <ScriptPanel
                    beats={chapterBeats}
                    words={project.words}
                    cues={chapterCues}
                    dict={project.pronunciationDict}
                    activeBeatId={activeBeat.id}
                    playhead={playhead}
                    isPlaying={isPlaying}
                    pickingCue={pickingCue}
                    onCancelPicking={onCancelPicking}
                    onWordClick={onWordClick}
                    onPauseClick={onPauseClick}
                    onSaveBeatText={onSaveBeatText}
                    onUpdatePause={onUpdatePause}
                    onSaveSpokenOverride={onSaveSpokenOverride}
                    onSelectTake={onSelectTake}
                    onSaveRecordedTake={onSaveRecordedTake}
                    onOpenSplitBeat={onOpenSplitBeat}
                    chapterTitle={
                      chapterTitle ??
                      project.chapters.find((c) => c.id === activeChapterId)?.title
                    }
                    onApplyChapterScript={onApplyChapterScript}
                  />
                </div>
              )}
            </>
          )}

          {/* FILES & FOLDERS EXPLORER */}
          {activePanel === "files" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc] truncate">
                  {effectiveFiles?.rootName ?? "Files & Folders"}
                </span>
                <button
                  type="button"
                  onClick={() => setManualRefreshNonce((n) => n + 1)}
                  disabled={!project || filesLoading}
                  title="Refresh file tree"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] disabled:opacity-45 transition cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${filesLoading ? "animate-spin text-[#3794ff]" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>

              {!project ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
                  <FolderTree className="w-7 h-7 text-[#6e6e6e]" />
                  <div className="text-[13px] font-medium text-[#e5e5e5]">No project open</div>
                  <p className="text-[11.5px] text-[#9d9d9d]">
                    Select a project to browse its folders, scripts, source files, and media.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Search / Filter */}
                  <div className="px-2.5 pt-2 pb-1.5 shrink-0 border-b border-[#2b2b2b]">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#6e6e6e] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={fileFilter}
                        onChange={(e) => setFileFilter(e.target.value)}
                        placeholder="Filter files…"
                        className="w-full h-[26px] pl-7 pr-2 rounded bg-[#1e1e1e] border border-[#2b2b2b] focus:border-[#3794ff] focus:outline-none text-[12px] text-[#e5e5e5] placeholder:text-[#6e6e6e]"
                      />
                    </div>
                  </div>

                  {/* Top Half: Tree */}
                  <div className="h-[46%] min-h-[140px] overflow-y-auto studio-scroll px-1.5 py-1.5 border-b border-[#2b2b2b]">
                    {filteredTree.length === 0 ? (
                      <div className="px-3 py-5 text-center text-[11.5px] text-[#9d9d9d]">
                        {fileFilter.trim()
                          ? `No files match "${fileFilter}".`
                          : "No files found in project directory."}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-[1px]">
                        {renderTreeNodes(filteredTree, 0)}
                      </div>
                    )}
                  </div>

                  {/* Bottom Half: Inline File Preview / Editor */}
                  <div className="flex-1 min-h-0 flex flex-col bg-[#181818]">
                    <div className="h-[32px] shrink-0 px-2.5 border-b border-[#2b2b2b] flex items-center justify-between gap-2 bg-[#1f1f1f]">
                      <span
                        className="studio-mono text-[10.5px] text-[#cccccc] truncate"
                        title={selectedPath ?? undefined}
                      >
                        {selectedPath ?? "Select a file to preview"}
                        {editorDirty && <span className="ml-1 text-[#d29922]">●</span>}
                      </span>

                      {selectedPath && (isSelectedEditable || isSelectedScenePy) && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleSaveFile(false)}
                            disabled={fileSaving || !backendConnected}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[10.5px] font-medium text-[#e5e5e5] disabled:opacity-45 transition cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                          {isSelectedScenePy && (
                            <button
                              type="button"
                              onClick={() => void handleSaveFile(true)}
                              disabled={fileSaving || !onSaveAndRenderSource}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3794ff] hover:bg-[#4ea1ff] text-[10.5px] font-semibold text-white disabled:opacity-45 transition cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5" />
                              <span>Save &amp; Render</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {fileStatusMsg && (
                      <div
                        className={`px-2.5 py-1 text-[10.5px] border-b border-[#2b2b2b] ${
                          fileStatusMsg.tone === "ok"
                            ? "bg-[#3fb950]/12 text-[#3fb950]"
                            : "bg-[#f85149]/12 text-[#f85149]"
                        }`}
                      >
                        {fileStatusMsg.text}
                      </div>
                    )}

                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      {!selectedPath ? (
                        <div className="flex-1 flex items-center justify-center p-4 text-center text-[11.5px] text-[#6e6e6e]">
                          Click any file above to inspect or edit it inline.
                        </div>
                      ) : contentLoading ? (
                        <div className="flex-1 flex items-center justify-center p-4 text-[11.5px] text-[#9d9d9d]">
                          Loading {selectedPath}…
                        </div>
                      ) : !selectedContent ? (
                        <div className="flex-1 flex items-center justify-center p-4 text-center text-[11.5px] text-[#9d9d9d]">
                          Preview unavailable for this file.
                        </div>
                      ) : svgPreviewUrl ? (
                        <div className="flex-1 overflow-auto studio-scroll p-3 flex flex-col gap-2">
                          <div className="flex-1 min-h-[140px] rounded border border-[#2b2b2b] bg-[#1e1e1e] flex items-center justify-center p-3 overflow-hidden">
                            <img
                              src={svgPreviewUrl}
                              alt={selectedPath}
                              className="max-w-full max-h-full object-contain"
                            />
                          </div>
                          <div className="studio-mono text-[10px] text-[#9d9d9d] flex items-center justify-between">
                            <span>{selectedContent.mime}</span>
                            <span>{formatBytes(selectedContent.size)}</span>
                          </div>
                        </div>
                      ) : selectedContent.kind === "image" && selectedContent.mediaUrl ? (
                        <div className="flex-1 overflow-auto studio-scroll p-3 flex flex-col gap-2">
                          <div className="flex-1 min-h-[140px] rounded border border-[#2b2b2b] bg-[#1e1e1e] flex items-center justify-center p-2 overflow-hidden">
                            <img
                              src={selectedContent.mediaUrl}
                              alt={selectedPath}
                              className="max-w-full max-h-full object-contain rounded"
                            />
                          </div>
                          <div className="studio-mono text-[10px] text-[#9d9d9d] flex items-center justify-between">
                            <span>{selectedContent.mime}</span>
                            <span>{formatBytes(selectedContent.size)}</span>
                          </div>
                        </div>
                      ) : selectedContent.kind === "media" && selectedContent.mediaUrl ? (
                        <div className="flex-1 overflow-auto studio-scroll p-3 flex flex-col gap-3">
                          <div className="rounded border border-[#2b2b2b] bg-[#1e1e1e] p-2.5 flex items-center justify-center">
                            {isSelectedAudio ? (
                              <audio
                                src={selectedContent.mediaUrl}
                                controls
                                className="w-full"
                              />
                            ) : (
                              <video
                                src={selectedContent.mediaUrl}
                                controls
                                className="w-full max-h-[220px] rounded bg-black"
                              />
                            )}
                          </div>
                          <div className="studio-mono text-[10.5px] text-[#9d9d9d] flex items-center justify-between px-0.5">
                            <span>{selectedContent.mime}</span>
                            <span>{formatBytes(selectedContent.size)}</span>
                          </div>
                        </div>
                      ) : isSelectedEditable ? (
                        <textarea
                          value={editorText}
                          onChange={(e) => {
                            setEditorText(e.target.value);
                            setEditorDirty(true);
                          }}
                          spellCheck={false}
                          className="flex-1 min-h-0 w-full p-2.5 bg-[#1e1e1e] text-[#e5e5e5] studio-mono font-mono text-[11px] leading-relaxed outline-none resize-none whitespace-pre overflow-auto studio-scroll select-text"
                        />
                      ) : selectedContent.content !== null &&
                        selectedContent.content !== undefined ? (
                        <pre className="flex-1 min-h-0 m-0 p-2.5 bg-[#1e1e1e] text-[#cccccc] studio-mono font-mono text-[11px] leading-relaxed overflow-auto studio-scroll whitespace-pre select-text">
                          {selectedContent.content}
                        </pre>
                      ) : (
                        <div className="flex-1 flex flex-col items-center justify-center p-4 text-center gap-1.5 text-[11.5px] text-[#9d9d9d]">
                          <span>Binary file ({selectedContent.mime})</span>
                          <span className="studio-mono text-[10.5px] text-[#6e6e6e]">
                            {formatBytes(selectedContent.size)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* THREADS PANEL */}
          {activePanel === "threads" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  Comment Threads
                </span>
                <span className="studio-mono text-[10px] text-[#d29922]">
                  {openThreadsCount} open
                </span>
              </div>

              {!project ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
                  <MessageSquare className="w-7 h-7 text-[#6e6e6e]" />
                  <div className="text-[13px] font-medium text-[#e5e5e5]">No project open</div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
                    <div className="inline-flex p-0.5 rounded bg-[#181818] border border-[#2b2b2b]">
                      {(["beat", "all"] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => setThreadScope(sc)}
                          className={`px-2 py-1 rounded-[3px] text-[11px] font-medium transition cursor-pointer ${
                            threadScope === sc
                              ? "bg-[#2a2d2e] text-[#e5e5e5]"
                              : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                          }`}
                        >
                          {sc === "beat" ? "This Beat" : "All Beats"}
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex p-0.5 rounded bg-[#181818] border border-[#2b2b2b]">
                      <button
                        type="button"
                        onClick={() => setThreadStatus("open")}
                        className={`px-2 py-1 rounded-[3px] text-[11px] font-medium transition cursor-pointer ${
                          threadStatus === "open"
                            ? "bg-[#2a2d2e] text-[#e5e5e5]"
                            : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                        }`}
                      >
                        Open ({openThreadsCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setThreadStatus("dismissed")}
                        className={`px-2 py-1 rounded-[3px] text-[11px] font-medium transition cursor-pointer ${
                          threadStatus === "dismissed"
                            ? "bg-[#2a2d2e] text-[#e5e5e5]"
                            : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                        }`}
                      >
                        Dismissed ({dismissedThreadsCount})
                      </button>
                    </div>
                  </div>

                  {threadToast && (
                    <div className="px-2.5 py-2 rounded bg-[#3fb950]/12 border border-[#3fb950]/35 text-[#3fb950] text-[11px] font-medium flex items-center justify-between gap-2 shrink-0">
                      <span className="leading-snug">{threadToast}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setThreadToast("");
                          onSelectPanel("history");
                        }}
                        className="px-2 py-0.5 rounded bg-[#1e1e1e] border border-[#3fb950]/40 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        View History
                      </button>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto studio-scroll flex flex-col gap-2 pr-0.5 min-h-0">
                    {filteredThreads.length === 0 ? (
                      <div className="p-5 text-center text-[#9d9d9d] text-[12px]">
                        No {threadStatus} threads here. Applied edits remain revertible in{" "}
                        <strong className="text-[#e5e5e5]">History</strong>.
                      </div>
                    ) : (
                      filteredThreads.map((t) => {
                        const beat = project.beats.find((b) => b.id === t.beatId);
                        const isActiveBeatThread = activeBeat && t.beatId === activeBeat.id;
                        return (
                          <div
                            key={t.id}
                            className={`p-2.5 rounded-md bg-[#1e1e1e] border flex flex-col gap-2 ${
                              t.dismissed
                                ? "border-[#2b2b2b] border-dashed opacity-75"
                                : isActiveBeatThread
                                  ? "border-[#d29922]/55"
                                  : "border-[#2b2b2b]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span className="studio-mono text-[10.5px] font-bold text-[#d29922]">
                                  #{t.num}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onJumpToThread(t)}
                                  title="Jump to beat & reload saved markup"
                                  className="studio-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#3794ff]/14 border border-[#3794ff]/35 text-[#3794ff] hover:bg-[#3794ff]/25 cursor-pointer"
                                >
                                  Beat {beat?.num ?? "?"} · {t.anchorLabel}
                                </button>
                              </div>
                              {t.dismissed ? (
                                <button
                                  type="button"
                                  onClick={() => onReopenThread(t.id)}
                                  className="px-2 py-0.5 rounded bg-[#252526] border border-[#383838] text-[10.5px] font-medium text-[#cccccc] hover:text-[#e5e5e5] cursor-pointer"
                                >
                                  Reopen
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleDismiss(t)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3fb950]/12 border border-[#3fb950]/40 text-[#3fb950] text-[10.5px] font-semibold cursor-pointer"
                                >
                                  <Check className="w-2.5 h-2.5" />
                                  <span>Dismiss</span>
                                </button>
                              )}
                            </div>

                            {t.attachSummary && (
                              <div className="studio-mono text-[10px] text-[#6e6e6e]">
                                {t.attachSummary}
                              </div>
                            )}

                            {t.messages.map((m, i) => (
                              <div
                                key={i}
                                className={`px-2 py-1.5 rounded text-[11.5px] leading-snug select-text ${
                                  m.role === "user"
                                    ? "bg-[#d29922]/10 border border-[#d29922]/25 text-[#e5e5e5]"
                                    : "bg-[#252526] border border-[#2b2b2b] text-[#cccccc]"
                                }`}
                              >
                                {m.role === "llm" && (
                                  <strong className="text-[#e5e5e5]">LLM: </strong>
                                )}
                                {m.text}
                              </div>
                            ))}

                            {t.dismissed ? (
                              <div className="studio-mono text-[10px] text-[#6e6e6e]">
                                Dismissed · edit stays revertible in History
                              </div>
                            ) : (
                              <div className="flex gap-1.5 pt-0.5">
                                <input
                                  value={replies[t.id] ?? ""}
                                  onChange={(e) =>
                                    setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") submitReply(t.id);
                                  }}
                                  placeholder={`Reply in thread #${t.num}…`}
                                  className="flex-1 min-w-0 h-[26px] rounded border border-[#383838] bg-[#181818] px-2 text-[11.5px] text-[#e5e5e5] placeholder:text-[#6e6e6e] outline-none focus:border-[#3794ff]"
                                />
                                <button
                                  type="button"
                                  onClick={() => submitReply(t.id)}
                                  className="h-[26px] px-2.5 rounded bg-[#3794ff]/14 border border-[#3794ff]/45 text-[#3794ff] text-[11px] font-semibold hover:bg-[#3794ff]/25 cursor-pointer"
                                >
                                  Reply
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* HISTORY PANEL */}
          {activePanel === "history" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  History &amp; Snapshots
                </span>
                <span className="studio-mono text-[10px] text-[#9d9d9d]">
                  {project?.actions.length ?? 0}
                </span>
              </div>

              {!project ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
                  <Clock className="w-7 h-7 text-[#6e6e6e]" />
                  <div className="text-[13px] font-medium text-[#e5e5e5]">No project open</div>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto studio-scroll p-2.5 flex flex-col gap-2 min-h-0">
                  {project.actions.length === 0 ? (
                    <div className="p-5 text-center text-[12px] text-[#9d9d9d]">
                      No applied edits yet. Changes stay permanently revertible here even after threads are dismissed.
                    </div>
                  ) : (
                    project.actions.map((a: HistoryAction) => {
                      const th = project.threads.find((t) => t.id === a.threadId);
                      const beat = project.beats.find((b) => b.id === a.beatId);
                      return (
                        <div
                          key={a.id}
                          className={`p-2.5 rounded-md bg-[#1e1e1e] border border-[#2b2b2b] flex flex-col gap-1.5 ${
                            a.reverted ? "opacity-55" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-[12px] font-semibold leading-snug ${
                                a.reverted ? "line-through text-[#9d9d9d]" : "text-[#e5e5e5]"
                              }`}
                            >
                              {a.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => onToggleRevertAction(a.id)}
                              className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer shrink-0 transition ${
                                a.reverted
                                  ? "border-[#d29922]/45 bg-[#d29922]/12 text-[#d29922]"
                                  : "border-[#383838] bg-[#252526] text-[#cccccc] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
                              }`}
                            >
                              {a.reverted ? "Re-apply" : "Revert"}
                            </button>
                          </div>
                          <div className="studio-mono text-[10.5px] text-[#3fb950] bg-[#141414] px-2 py-1 rounded border border-[#2b2b2b] select-text">
                            {a.diff}
                          </div>
                          <div className="flex items-center gap-2 studio-mono text-[10px] text-[#9d9d9d] flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded border font-semibold ${
                                th && th.dismissed
                                  ? "bg-[#252526] border-[#383838] text-[#9d9d9d]"
                                  : th
                                    ? "bg-[#d29922]/12 border-[#d29922]/35 text-[#d29922]"
                                    : "bg-[#3794ff]/12 border-[#3794ff]/35 text-[#3794ff]"
                              }`}
                            >
                              {th
                                ? `Thread #${th.num} · ${th.dismissed ? "Dismissed" : "Open"}`
                                : "Direct edit"}
                            </span>
                            <span>
                              Beat {beat?.num ?? "?"} · {a.timestamp}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </>
          )}

          {/* QA VERDICT PANEL */}
          {activePanel === "qa" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  Vision QA
                </span>
                <span
                  className={`studio-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                    qaHealthy
                      ? "bg-[#3fb950]/12 border-[#3fb950]/35 text-[#3fb950]"
                      : "bg-[#d29922]/12 border-[#d29922]/35 text-[#d29922]"
                  }`}
                >
                  {qaHealthy ? "PASS" : "WARN"}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto studio-scroll p-3 flex flex-col gap-3 min-h-0">
                {qaVerdict ? (
                  <>
                    <div
                      className={`p-3 rounded-md border text-[12px] flex flex-col gap-1.5 ${
                        qaVerdict.pass
                          ? "bg-[#3fb950]/10 border-[#3fb950]/35 text-[#e5e5e5]"
                          : "bg-[#d29922]/10 border-[#d29922]/35 text-[#e5e5e5]"
                      }`}
                    >
                      <span
                        className={`studio-mono text-[10px] font-bold uppercase tracking-wider ${
                          qaVerdict.pass ? "text-[#3fb950]" : "text-[#d29922]"
                        }`}
                      >
                        {qaVerdict.pass ? "✓ PASS" : "⚠ ISSUES FOUND"}
                      </span>
                      <p className="leading-snug text-[#cccccc]">{qaVerdict.summary}</p>
                    </div>

                    {qaVerdict.issues.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6e6e6e]">
                          Issues ({qaVerdict.issues.length})
                        </div>
                        <ul className="m-0 pl-4 flex flex-col gap-1 text-[11.5px] text-[#cccccc] list-disc">
                          {qaVerdict.issues.map((issue, idx) => (
                            <li key={idx} className="leading-snug">
                              {issue}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <div
                    className={`p-3 rounded-md border text-[12px] leading-snug ${
                      qaHealthy
                        ? "bg-[#3fb950]/10 border-[#3fb950]/35 text-[#cccccc]"
                        : "bg-[#d29922]/10 border-[#d29922]/35 text-[#cccccc]"
                    }`}
                  >
                    {qaHealthy
                      ? `0 overlaps or clipping warnings detected across ${chapterCues.length} cues.`
                      : "⚠ Label overlap warning: '3x' sits close to chord BC (reverted snapshot)."}
                  </div>
                )}

                {keyframes.length > 0 && (
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#6e6e6e]">
                      Keyframes ({keyframes.length})
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {keyframes.map((kf, idx) => (
                        <div
                          key={`${kf.url}-${idx}`}
                          className="rounded border border-[#2b2b2b] bg-[#1e1e1e] overflow-hidden flex flex-col"
                        >
                          <img
                            src={kf.url}
                            alt={`Keyframe ${formatSec(kf.time)}`}
                            className="w-full aspect-video object-cover bg-[#141414]"
                          />
                          <div className="px-1.5 py-1 studio-mono text-[9.5px] text-[#9d9d9d] border-t border-[#2b2b2b]">
                            t = {formatSec(kf.time)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* 44px Right Activity Rail */}
      <div className="w-[44px] h-full shrink-0 bg-[#181818] border-l border-[#2b2b2b] flex flex-col items-center justify-between py-2">
        <div className="flex flex-col items-center gap-1 w-full">
          {railItems.map((item) => {
            const Icon = item.icon;
            const isActive = open && activePanel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleRailClick(item.id)}
                title={item.label}
                aria-label={item.label}
                className={`relative w-full h-[38px] flex items-center justify-center transition cursor-pointer ${
                  isActive
                    ? "text-[#e5e5e5]"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                {isActive && (
                  <span className="absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-l bg-[#3794ff]" />
                )}
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                {item.badge !== undefined && (
                  <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#d29922] text-[#141414] text-[9px] font-bold studio-mono flex items-center justify-center leading-none">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                )}
                {item.dot && (
                  <span
                    className={`absolute top-2 right-2 w-[7px] h-[7px] rounded-full ring-2 ring-[#181818] ${
                      item.dot === "healthy" ? "bg-[#3fb950]" : "bg-[#d29922]"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleOpen}
          title={open ? "Collapse right sidebar (⌘\\)" : "Expand right sidebar (⌘\\)"}
          aria-label={open ? "Collapse right sidebar" : "Expand right sidebar"}
          className="w-full h-[36px] flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] transition cursor-pointer"
        >
          {open ? (
            <ChevronRight className="w-[17px] h-[17px]" strokeWidth={1.75} />
          ) : (
            <ChevronLeft className="w-[17px] h-[17px]" strokeWidth={1.75} />
          )}
        </button>
      </div>
    </aside>
  );
}
