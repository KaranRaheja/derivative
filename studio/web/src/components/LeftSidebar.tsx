import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderTree,
  History,
  Layers,
  List,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  isCliAccountModel,
  type DiscoveredModelsResponse,
  type LeftSidebarPanel,
  type Project,
  type ProjectKind,
  type StudioSettings,
} from "../types/studio";
import type { ProjectCheckpoint } from "../utils/projectStorage";

export interface LeftSidebarProps {
  open: boolean;
  activePanel: LeftSidebarPanel;
  onSelectPanel: (panel: LeftSidebarPanel) => void;
  onToggleOpen: () => void;
  projects: Project[];
  activeProjectId: string;
  activeBeatId: string;
  activeChapterId: string;
  checkpoints: ProjectCheckpoint[];
  settings: StudioSettings;
  modelsResponse: DiscoveredModelsResponse | null;
  modelsLoading: boolean;
  onNewProject: () => void;
  onNewProjectIn?: (org: { topic?: string; lesson?: string; kind?: ProjectKind }) => void;
  onUpdateProjectOrg?: (
    projectId: string,
    org: { topic: string; lesson: string; kind: ProjectKind },
  ) => void;
  onSelectProject: (id: string) => void;
  onSelectBeat: (projectId: string, beatId: string) => void;
  onSelectChapter: (projectId: string, chapterId: string) => void;
  onAddChapter: (projectId: string) => void;
  onDeleteChapter?: (projectId: string, chapterId: string) => void;
  onCompileProjects?: (opts: {
    projectIds: string[];
    title: string;
    topic?: string;
    lesson?: string;
  }) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onExportProject: (id: string) => void;
  onImportProjectFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onSaveCheckpoint: (name: string) => void;
  onRestoreCheckpoint: (cp: ProjectCheckpoint) => void;
  onDeleteCheckpoint: (cpId: string) => void;
  onLoadSampleProject: () => void;
  onRefreshModels: () => void;
  onOpenSettings: () => void;
}

function formatSavedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function roleBadge(model: string): { text: string; cls: string } {
  if (!model.trim()) {
    return {
      text: "UNSET",
      cls: "bg-[#252526] border-[#383838] text-[#9d9d9d]",
    };
  }
  if (isCliAccountModel(model)) {
    return {
      text: "CLI",
      cls: "bg-[#3fb950]/12 border-[#3fb950]/35 text-[#3fb950]",
    };
  }
  if (model.startsWith("ollama/")) {
    return {
      text: "LOCAL",
      cls: "bg-[#3794ff]/12 border-[#3794ff]/35 text-[#3794ff]",
    };
  }
  return {
    text: "API",
    cls: "bg-[#d29922]/12 border-[#d29922]/35 text-[#d29922]",
  };
}

export function LeftSidebar({
  open,
  activePanel,
  onSelectPanel,
  onToggleOpen,
  projects,
  activeProjectId,
  activeBeatId,
  activeChapterId,
  checkpoints,
  settings,
  modelsResponse,
  modelsLoading,
  onNewProject,
  onNewProjectIn,
  onUpdateProjectOrg,
  onSelectProject,
  onSelectBeat,
  onSelectChapter,
  onAddChapter,
  onDeleteChapter,
  onCompileProjects,
  onDuplicateProject,
  onDeleteProject,
  onExportProject,
  onImportProjectFile,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
  onLoadSampleProject,
  onRefreshModels,
  onOpenSettings,
}: LeftSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [projectViewMode, setProjectViewMode] = useState<"grouped" | "flat">("grouped");
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [editingOrgProjectId, setEditingOrgProjectId] = useState<string | null>(null);
  const [orgDraft, setOrgDraft] = useState<{
    topic: string;
    lesson: string;
    kind: ProjectKind;
  }>({ topic: "", lesson: "", kind: "explainer" });
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});
  const [checkpointName, setCheckpointName] = useState("");
  const [importStatus, setImportStatus] = useState<{ tone: "ok" | "error"; message: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId],
  );

  const { existingTopics, existingLessonsByTopic } = useMemo(() => {
    const topicSet = new Set<string>();
    const lessonSets: Record<string, Set<string>> = {};
    for (const p of projects) {
      const t = (p.topic ?? "").trim();
      const l = (p.lesson ?? "").trim();
      if (t) {
        topicSet.add(t);
        if (l) {
          if (!lessonSets[t]) lessonSets[t] = new Set<string>();
          lessonSets[t].add(l);
        }
      }
    }
    const topics = Array.from(topicSet).sort((a, b) => a.localeCompare(b));
    const lessonsByTopic: Record<string, string[]> = {};
    for (const t of Object.keys(lessonSets)) {
      lessonsByTopic[t] = Array.from(lessonSets[t]).sort((a, b) => a.localeCompare(b));
    }
    return { existingTopics: topics, existingLessonsByTopic: lessonsByTopic };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.topic ?? "").toLowerCase().includes(q) ||
        (p.lesson ?? "").toLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const groupedProjects = useMemo(() => {
    const topicMap = new Map<
      string,
      { direct: Project[]; lessons: Map<string, Project[]> }
    >();
    const uncategorized: Project[] = [];

    for (const proj of filteredProjects) {
      const topic = (proj.topic ?? "").trim();
      const lesson = (proj.lesson ?? "").trim();
      if (!topic) {
        uncategorized.push(proj);
        continue;
      }
      let bucket = topicMap.get(topic);
      if (!bucket) {
        bucket = { direct: [], lessons: new Map<string, Project[]>() };
        topicMap.set(topic, bucket);
      }
      if (!lesson) {
        bucket.direct.push(proj);
      } else {
        const list = bucket.lessons.get(lesson) ?? [];
        list.push(proj);
        bucket.lessons.set(lesson, list);
      }
    }

    const topics = Array.from(topicMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, bucket]) => {
        const lessons = Array.from(bucket.lessons.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([lessonName, items]) => ({ name: lessonName, projects: items }));
        const totalCount =
          bucket.direct.length + lessons.reduce((sum, l) => sum + l.projects.length, 0);
        return { name, lessons, directProjects: bucket.direct, totalCount };
      });

    return { topics, uncategorized };
  }, [filteredProjects]);

  const allHealthy =
    settings.pluginHealth.length > 0 &&
    settings.pluginHealth.every((p) => p.status === "healthy");

  const activeProjectCheckpoints = useMemo(() => {
    if (!activeProject) return [];
    return checkpoints.filter((cp) => cp.projectId === activeProject.id);
  }, [checkpoints, activeProject]);

  const handleRailClick = (panel: LeftSidebarPanel) => {
    if (open && activePanel === panel) {
      onToggleOpen();
    } else {
      onSelectPanel(panel);
      if (!open) onToggleOpen();
    }
  };

  const toggleProjectExpanded = (projectId: string, currentlyExpanded: boolean) => {
    setExpandedProjectIds((prev) => ({
      ...prev,
      [projectId]: !currentlyExpanded,
    }));
  };

  const toggleFolderCollapsed = (folderKey: string) => {
    setCollapsedFolders((prev) => ({
      ...prev,
      [folderKey]: !prev[folderKey],
    }));
  };

  const openOrgEditor = (proj: Project) => {
    if (editingOrgProjectId === proj.id) {
      setEditingOrgProjectId(null);
      return;
    }
    setOrgDraft({
      topic: proj.topic ?? "",
      lesson: proj.lesson ?? "",
      kind: proj.kind ?? "explainer",
    });
    setEditingOrgProjectId(proj.id);
  };

  const saveOrgEditor = (projectId: string) => {
    onUpdateProjectOrg?.(projectId, {
      topic: orgDraft.topic.trim(),
      lesson: orgDraft.lesson.trim(),
      kind: orgDraft.kind,
    });
    setEditingOrgProjectId(null);
  };

  const handleCreateIn = (org: { topic?: string; lesson?: string; kind?: ProjectKind }) => {
    if (onNewProjectIn) {
      onNewProjectIn(org);
    } else {
      onNewProject();
    }
  };

  const renderProjectRow = (proj: Project) => {
    const isActive = proj.id === activeProjectId;
    const isExpanded =
      expandedProjectIds[proj.id] !== undefined
        ? expandedProjectIds[proj.id]
        : isActive;
    const openThreads = proj.threads.filter((t) => !t.dismissed).length;
    const hasStale = proj.beats.some((b) => b.renderStale);
    const projCheckpoints = checkpoints
      .filter((cp) => cp.projectId === proj.id)
      .slice(0, 2);
    const isMultiChapter = proj.chapters.length > 1;
    const beatsToShow = isMultiChapter
      ? proj.beats.filter((b) =>
          isActive && activeChapterId
            ? b.chapterId === activeChapterId
            : b.chapterId === proj.chapters[0]?.id,
        )
      : proj.beats;
    const isEditingOrg = editingOrgProjectId === proj.id;
    const draftTopicLessons = existingLessonsByTopic[orgDraft.topic.trim()] ?? [];
    const lessonDatalistId = `left-sidebar-lessons-${proj.id}`;

    return (
      <div key={proj.id} className="flex flex-col">
        {/* Project Row */}
        <div
          onClick={() => onSelectProject(proj.id)}
          className={`group relative rounded px-1.5 py-1.5 cursor-pointer transition flex flex-col gap-1 ${
            isActive
              ? "bg-[#3794ff]/14 text-[#e5e5e5]"
              : "text-[#cccccc] hover:bg-[#2a2d2e]"
          }`}
        >
          {isActive && (
            <span className="absolute left-0 top-1 bottom-1 w-[2px] rounded-r bg-[#3794ff]" />
          )}
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleProjectExpanded(proj.id, isExpanded);
              }}
              aria-label={isExpanded ? "Collapse project" : "Expand project"}
              className="w-4 h-4 shrink-0 flex items-center justify-center rounded text-[#9d9d9d] hover:text-[#e5e5e5] cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            <span
              className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                openThreads > 0 || hasStale ? "bg-[#d29922]" : "bg-[#3fb950]"
              }`}
              title={
                openThreads > 0
                  ? `${openThreads} open thread(s)`
                  : hasStale
                    ? "Has stale beat renders"
                    : "Ready"
              }
            />
            {proj.kind === "question" && (
              <span
                title="Question"
                className="shrink-0 studio-mono text-[9px] font-bold px-1 py-[1px] rounded bg-[#d29922]/15 border border-[#d29922]/40 text-[#d29922] leading-none"
              >
                Q
              </span>
            )}
            {proj.kind === "lesson" && (
              <span
                title="Lesson"
                className="shrink-0 studio-mono text-[9px] font-bold px-1 py-[1px] rounded bg-[#3794ff]/15 border border-[#3794ff]/40 text-[#3794ff] leading-none"
              >
                L
              </span>
            )}
            <span className="text-[12.5px] font-medium truncate flex-1 min-w-0">
              {proj.title}
            </span>

            {/* Hover action buttons */}
            <div
              className={`${
                isEditingOrg ? "flex" : "hidden group-hover:flex"
              } items-center gap-0.5 shrink-0`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => openOrgEditor(proj)}
                title="Organize / move project"
                aria-label="Organize project"
                className={`p-0.5 rounded hover:bg-[#383838] cursor-pointer ${
                  isEditingOrg
                    ? "text-[#3794ff] bg-[#383838]"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                <FolderInput className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateProject(proj.id)}
                title="Duplicate project"
                aria-label="Duplicate project"
                className="p-0.5 rounded text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#383838] cursor-pointer"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onExportProject(proj.id)}
                title="Export .project.json"
                aria-label="Export project"
                className="p-0.5 rounded text-[#9d9d9d] hover:text-[#3794ff] hover:bg-[#383838] cursor-pointer"
              >
                <Download className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteProject(proj.id)}
                title="Delete project"
                aria-label="Delete project"
                className="p-0.5 rounded text-[#9d9d9d] hover:text-[#f85149] hover:bg-[#383838] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="pl-5 flex items-center gap-1.5 studio-mono text-[10px] text-[#9d9d9d]">
            <span>
              {proj.beats.length} {proj.beats.length === 1 ? "beat" : "beats"}
            </span>
            <span className="px-1 py-[1px] rounded bg-[#252526] border border-[#2b2b2b] text-[#cccccc] leading-none">
              {proj.aspect}
            </span>
            {openThreads > 0 && (
              <span className="px-1.5 py-[1px] rounded-full bg-[#d29922]/15 border border-[#d29922]/40 text-[#d29922] leading-none font-semibold">
                {openThreads}
              </span>
            )}
          </div>
        </div>

        {/* Inline Organize / Move mini-editor */}
        {isEditingOrg && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-1 my-1 p-2 rounded bg-[#181818] border border-[#383838] flex flex-col gap-1.5"
          >
            <div className="flex flex-col gap-1">
              <input
                type="text"
                list="left-sidebar-topics"
                value={orgDraft.topic}
                onChange={(e) =>
                  setOrgDraft((prev) => ({ ...prev, topic: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    saveOrgEditor(proj.id);
                  } else if (e.key === "Escape") {
                    setEditingOrgProjectId(null);
                  }
                }}
                placeholder="Topic (optional)"
                className="w-full h-[24px] px-2 rounded bg-[#141414] border border-[#2b2b2b] focus:border-[#3794ff] focus:outline-none text-[11px] text-[#e5e5e5] placeholder:text-[#6e6e6e]"
              />
              <input
                type="text"
                list={lessonDatalistId}
                value={orgDraft.lesson}
                onChange={(e) =>
                  setOrgDraft((prev) => ({ ...prev, lesson: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    saveOrgEditor(proj.id);
                  } else if (e.key === "Escape") {
                    setEditingOrgProjectId(null);
                  }
                }}
                placeholder="Lesson (optional)"
                className="w-full h-[24px] px-2 rounded bg-[#141414] border border-[#2b2b2b] focus:border-[#3794ff] focus:outline-none text-[11px] text-[#e5e5e5] placeholder:text-[#6e6e6e]"
              />
              <datalist id={lessonDatalistId}>
                {draftTopicLessons.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-3 gap-1 p-0.5 rounded bg-[#141414] border border-[#2b2b2b]">
              {(
                [
                  { id: "explainer", label: "Explainer" },
                  { id: "lesson", label: "Lesson" },
                  { id: "question", label: "Question" },
                ] as const
              ).map((opt) => {
                const active = orgDraft.kind === opt.id;
                const activeCls =
                  opt.id === "question"
                    ? "bg-[#d29922]/18 border-[#d29922]/45 text-[#d29922]"
                    : opt.id === "lesson"
                      ? "bg-[#3794ff]/18 border-[#3794ff]/45 text-[#3794ff]"
                      : "bg-[#2a2d2e] border-[#383838] text-[#e5e5e5]";
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setOrgDraft((prev) => ({ ...prev, kind: opt.id }))
                    }
                    className={`h-[20px] rounded text-[10px] font-medium border transition cursor-pointer ${
                      active
                        ? activeCls
                        : "border-transparent text-[#9d9d9d] hover:text-[#e5e5e5]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => setEditingOrgProjectId(null)}
                className="px-2 py-0.5 rounded text-[10.5px] text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveOrgEditor(proj.id)}
                className="px-2 py-0.5 rounded bg-[#3794ff] hover:bg-[#4ea1ff] text-white text-[10.5px] font-semibold transition cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        )}

        {/* Expanded Tree */}
        {isExpanded && (
          <div className="ml-3 pl-2 border-l border-[#2b2b2b] mt-0.5 mb-1.5 flex flex-col gap-1">
            {/* CHAPTERS group ONLY for multi-chapter projects */}
            {isMultiChapter && (
              <div className="flex flex-col gap-0.5">
                <div className="px-1.5 pt-1 text-[9.5px] font-semibold tracking-[0.08em] uppercase text-[#6e6e6e]">
                  Chapters
                </div>
                {proj.chapters.map((ch) => {
                  const chActive = isActive && ch.id === activeChapterId;
                  return (
                    <div
                      key={ch.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectChapter(proj.id, ch.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectChapter(proj.id, ch.id);
                        }
                      }}
                      className={`group w-full px-1.5 py-1 rounded text-left text-[11.5px] flex items-center gap-1.5 transition cursor-pointer ${
                        chActive
                          ? "bg-[#2a2d2e] text-[#e5e5e5]"
                          : "text-[#9d9d9d] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
                      }`}
                    >
                      <Layers className="w-3 h-3 shrink-0 text-[#3794ff]" />
                      <span className="studio-mono text-[10px] text-[#6e6e6e] shrink-0">
                        {ch.num}
                      </span>
                      <span className="truncate flex-1 min-w-0">{ch.title}</span>
                      {onDeleteChapter && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteChapter(proj.id, ch.id);
                          }}
                          title="Delete chapter"
                          aria-label={`Delete chapter ${ch.num}`}
                          className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded text-[#9d9d9d] hover:text-[#f85149] hover:bg-[#383838] shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* BEATS group (shown directly for single-chapter projects) */}
            <div className="flex flex-col gap-0.5">
              <div className="px-1.5 pt-1 text-[9.5px] font-semibold tracking-[0.08em] uppercase text-[#6e6e6e]">
                Beats
              </div>
              {beatsToShow.length === 0 ? (
                <div className="px-1.5 py-1 text-[11px] text-[#6e6e6e]">
                  No beats yet
                </div>
              ) : (
                beatsToShow.map((beat) => {
                  const beatActive = isActive && beat.id === activeBeatId;
                  return (
                    <button
                      key={beat.id}
                      type="button"
                      onClick={() => onSelectBeat(proj.id, beat.id)}
                      className={`w-full px-1.5 py-1 rounded text-left text-[11.5px] flex items-center gap-1.5 transition cursor-pointer ${
                        beatActive
                          ? "bg-[#2a2d2e] text-[#e5e5e5]"
                          : "text-[#9d9d9d] hover:bg-[#2a2d2e] hover:text-[#e5e5e5]"
                      }`}
                    >
                      <Film
                        className={`w-3 h-3 shrink-0 ${
                          beatActive ? "text-[#3794ff]" : "text-[#6e6e6e]"
                        }`}
                      />
                      <span className="studio-mono text-[10px] text-[#6e6e6e] shrink-0">
                        {beat.num}
                      </span>
                      <span className="truncate flex-1 min-w-0">{beat.title}</span>
                      {beat.renderStale && (
                        <span
                          className="w-[5px] h-[5px] rounded-full bg-[#d29922] shrink-0"
                          title="Render stale"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* + Add Chapter */}
            <button
              type="button"
              onClick={() => onAddChapter(proj.id)}
              className="mt-0.5 px-1.5 py-1 rounded text-left text-[11px] text-[#9d9d9d] hover:text-[#3794ff] hover:bg-[#2a2d2e] flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Chapter</span>
            </button>

            {/* CHECKPOINTS (top 2) */}
            <div className="flex flex-col gap-0.5 pt-0.5">
              <div className="px-1.5 pt-0.5 text-[9.5px] font-semibold tracking-[0.08em] uppercase text-[#6e6e6e]">
                Checkpoints
              </div>
              {projCheckpoints.length === 0 ? (
                <div className="px-1.5 py-0.5 text-[10.5px] text-[#6e6e6e]">
                  No checkpoints
                </div>
              ) : (
                projCheckpoints.map((cp) => (
                  <button
                    key={cp.id}
                    type="button"
                    onClick={() => onRestoreCheckpoint(cp)}
                    title={`Restore "${cp.name}" (${formatSavedTime(cp.savedAt)})`}
                    className="w-full px-1.5 py-1 rounded text-left text-[11px] text-[#9d9d9d] hover:bg-[#2a2d2e] hover:text-[#e5e5e5] flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <History className="w-3 h-3 shrink-0 text-[#6e6e6e]" />
                    <span className="truncate flex-1 min-w-0">{cp.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const res = await onImportProjectFile(file);
    setImportStatus({ tone: res.ok ? "ok" : "error", message: res.message });
    window.setTimeout(() => setImportStatus(null), 4500);
  };

  const handleSaveCheckpointSubmit = () => {
    if (!activeProject) return;
    const hhmm = new Date().toTimeString().slice(0, 5);
    const label = checkpointName.trim() || `${activeProject.title} · ${hhmm}`;
    onSaveCheckpoint(label);
    setCheckpointName("");
  };

  const railItems: Array<{
    id: LeftSidebarPanel;
    label: string;
    icon: typeof Folder;
    badge?: number;
  }> = [
    { id: "projects", label: "Projects", icon: Folder },
    {
      id: "checkpoints",
      label: "Checkpoints",
      icon: History,
      badge: activeProjectCheckpoints.length > 0 ? activeProjectCheckpoints.length : undefined,
    },
    { id: "models", label: "Models & CLI", icon: Cpu },
  ];

  const availableModelCount = modelsResponse
    ? modelsResponse.models.filter((m) => m.available).length
    : settings.cliAccounts.reduce((acc, a) => acc + (a.signedIn ? a.models.length : 0), 0);

  return (
    <aside className="flex h-full shrink-0 select-none z-20">
      {/* 44px Left Activity Rail */}
      <div className="w-[44px] h-full shrink-0 bg-[#181818] border-r border-[#2b2b2b] flex flex-col items-center justify-between py-2">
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
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[#3794ff]" />
                )}
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                {item.badge !== undefined && (
                  <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#252526] border border-[#383838] text-[9px] font-semibold studio-mono text-[#cccccc] flex items-center justify-center leading-none">
                    {item.badge > 9 ? "9+" : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-1 w-full">
          <button
            type="button"
            onClick={onNewProject}
            title="New Project"
            aria-label="New Project"
            className="w-full h-[36px] flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] transition cursor-pointer"
          >
            <Plus className="w-[18px] h-[18px]" strokeWidth={1.85} />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title={allHealthy ? "Settings & Plugin Health (Healthy)" : "Settings & Plugin Health (Check warnings)"}
            aria-label="Settings"
            className="relative w-full h-[36px] flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] transition cursor-pointer"
          >
            <Settings className="w-[18px] h-[18px]" strokeWidth={1.75} />
            <span
              className={`absolute top-2 right-2 w-[7px] h-[7px] rounded-full ring-2 ring-[#181818] ${
                allHealthy ? "bg-[#3fb950]" : "bg-[#d29922]"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Collapsible 252px Sidebar */}
      <div
        className={`h-full bg-[#1f1f1f] overflow-hidden transition-[width] duration-150 ease-out flex flex-col ${
          open ? "w-[252px] border-r border-[#2b2b2b]" : "w-0 border-r-0"
        }`}
      >
        <div className="w-[252px] h-full flex flex-col min-h-0">
          {/* PROJECTS PANEL */}
          {activePanel === "projects" && (
            <>
              <div className="h-[36px] shrink-0 px-2.5 border-b border-[#2b2b2b] flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc] truncate">
                  Projects
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <div
                    role="group"
                    aria-label="Project list layout"
                    className="inline-flex items-center p-0.5 rounded bg-[#141414] border border-[#2b2b2b]"
                  >
                    <button
                      type="button"
                      onClick={() => setProjectViewMode("grouped")}
                      title="Grouped by Topic / Lesson"
                      aria-label="Grouped view"
                      aria-pressed={projectViewMode === "grouped"}
                      className={`w-[20px] h-[18px] rounded-[3px] flex items-center justify-center transition cursor-pointer ${
                        projectViewMode === "grouped"
                          ? "bg-[#2a2d2e] text-[#e5e5e5]"
                          : "text-[#6e6e6e] hover:text-[#cccccc]"
                      }`}
                    >
                      <FolderTree className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProjectViewMode("flat")}
                      title="Flat list"
                      aria-label="Flat view"
                      aria-pressed={projectViewMode === "flat"}
                      className={`w-[20px] h-[18px] rounded-[3px] flex items-center justify-center transition cursor-pointer ${
                        projectViewMode === "flat"
                          ? "bg-[#2a2d2e] text-[#e5e5e5]"
                          : "text-[#6e6e6e] hover:text-[#cccccc]"
                      }`}
                    >
                      <List className="w-3 h-3" />
                    </button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleImportChange}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="Import .project.json"
                    aria-label="Import project"
                    className="w-[22px] h-[22px] flex items-center justify-center rounded text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onNewProject}
                    title="New Project"
                    className="inline-flex items-center gap-0.5 px-1.5 h-[22px] rounded text-[11px] font-medium text-[#e5e5e5] bg-[#252526] border border-[#383838] hover:bg-[#2a2d2e] transition cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>New</span>
                  </button>
                </div>
              </div>

              {importStatus && (
                <div
                  className={`mx-2.5 mt-2 px-2.5 py-1.5 rounded border text-[11px] leading-snug ${
                    importStatus.tone === "ok"
                      ? "bg-[#3fb950]/12 border-[#3fb950]/35 text-[#3fb950]"
                      : "bg-[#f85149]/12 border-[#f85149]/35 text-[#f85149]"
                  }`}
                >
                  {importStatus.message}
                </div>
              )}

              {/* Search Input */}
              <div className="px-2.5 pt-2.5 pb-2 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#6e6e6e] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter projects…"
                    className="w-full h-[26px] pl-7 pr-2 rounded bg-[#1e1e1e] border border-[#2b2b2b] focus:border-[#3794ff] focus:outline-none text-[12px] text-[#e5e5e5] placeholder:text-[#6e6e6e]"
                  />
                </div>
              </div>

              {/* Shared Topic datalist for inline Organize editor */}
              <datalist id="left-sidebar-topics">
                {existingTopics.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>

              {/* Project List & Tree */}
              <div className="flex-1 overflow-y-auto studio-scroll px-1.5 pb-3 min-h-0">
                {projects.length === 0 ? (
                  <div className="mx-1 mt-2 p-3.5 rounded-md bg-[#1e1e1e] border border-dashed border-[#383838] flex flex-col gap-2.5 text-center">
                    <FolderOpen className="w-6 h-6 text-[#6e6e6e] mx-auto" />
                    <div className="space-y-1">
                      <div className="text-[12.5px] font-semibold text-[#e5e5e5]">
                        No projects yet
                      </div>
                      <p className="text-[11px] text-[#9d9d9d] leading-relaxed">
                        Start a blank animation project or explore the sample lesson.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={onNewProject}
                        className="w-full h-[28px] rounded bg-[#3794ff] hover:bg-[#4ea1ff] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Project</span>
                      </button>
                      <button
                        type="button"
                        onClick={onLoadSampleProject}
                        className="w-full h-[28px] rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[#cccccc] hover:text-[#e5e5e5] text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#d29922]" />
                        <span>Load Sample (Question 16)</span>
                      </button>
                    </div>
                  </div>
                ) : filteredProjects.length === 0 ? (
                  <div className="px-3 py-6 text-center text-[11.5px] text-[#9d9d9d]">
                    No projects match &ldquo;{searchQuery}&rdquo;
                  </div>
                ) : projectViewMode === "flat" || groupedProjects.topics.length === 0 ? (
                  <div className="flex flex-col gap-0.5">
                    {filteredProjects.map((proj) => renderProjectRow(proj))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {groupedProjects.topics.map((topicGroup) => {
                      const topicKey = `topic:${topicGroup.name}`;
                      const topicExpanded = !collapsedFolders[topicKey];
                      const topicProjectIds = [
                        ...topicGroup.lessons.flatMap((l) =>
                          l.projects.map((p) => p.id),
                        ),
                        ...topicGroup.directProjects.map((p) => p.id),
                      ];
                      return (
                        <div key={topicKey} className="flex flex-col gap-0.5">
                          <div
                            onClick={() => toggleFolderCollapsed(topicKey)}
                            className="group flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer hover:bg-[#2a2d2e] text-[#cccccc] transition"
                          >
                            <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#6e6e6e]">
                              {topicExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                            </span>
                            {topicExpanded ? (
                              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#3794ff]" />
                            ) : (
                              <Folder className="w-3.5 h-3.5 shrink-0 text-[#3794ff]" />
                            )}
                            <span
                              className="text-[11.5px] font-semibold text-[#e5e5e5] truncate flex-1 min-w-0"
                              title={topicGroup.name}
                            >
                              {topicGroup.name}
                            </span>
                            <span className="studio-mono text-[9.5px] text-[#6e6e6e] px-1 rounded bg-[#252526] shrink-0">
                              {topicGroup.totalCount}
                            </span>
                            {topicProjectIds.length >= 1 && onCompileProjects && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCompileProjects({
                                    projectIds: topicProjectIds,
                                    title: `${topicGroup.name} — Full Lesson`,
                                    topic: topicGroup.name,
                                  });
                                }}
                                title="Compile all items in this Topic into a long video"
                                aria-label={`Compile topic ${topicGroup.name}`}
                                className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded text-[#9d9d9d] hover:text-[#3794ff] hover:bg-[#383838] shrink-0 cursor-pointer"
                              >
                                <Layers className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCreateIn({ topic: topicGroup.name });
                              }}
                              title={`New project in "${topicGroup.name}"`}
                              aria-label={`New project in ${topicGroup.name}`}
                              className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#383838] shrink-0 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          {topicExpanded && (
                            <div className="ml-2.5 pl-1.5 border-l border-[#2b2b2b] flex flex-col gap-0.5">
                              {topicGroup.lessons.map((lessonGroup) => {
                                const lessonKey = `lesson:${topicGroup.name}::${lessonGroup.name}`;
                                const lessonExpanded = !collapsedFolders[lessonKey];
                                const lessonProjectIds = lessonGroup.projects.map(
                                  (p) => p.id,
                                );
                                return (
                                  <div key={lessonKey} className="flex flex-col gap-0.5">
                                    <div
                                      onClick={() => toggleFolderCollapsed(lessonKey)}
                                      className="group flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer hover:bg-[#2a2d2e] text-[#9d9d9d] hover:text-[#e5e5e5] transition"
                                    >
                                      <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#6e6e6e]">
                                        {lessonExpanded ? (
                                          <ChevronDown className="w-3 h-3" />
                                        ) : (
                                          <ChevronRight className="w-3 h-3" />
                                        )}
                                      </span>
                                      {lessonExpanded ? (
                                        <FolderOpen className="w-3 h-3 shrink-0 text-[#d29922]/85" />
                                      ) : (
                                        <Folder className="w-3 h-3 shrink-0 text-[#d29922]/85" />
                                      )}
                                      <span
                                        className="text-[11px] font-medium truncate flex-1 min-w-0"
                                        title={lessonGroup.name}
                                      >
                                        {lessonGroup.name}
                                      </span>
                                      <span className="studio-mono text-[9.5px] text-[#6e6e6e] px-1 rounded bg-[#252526] shrink-0">
                                        {lessonGroup.projects.length}
                                      </span>
                                      {lessonProjectIds.length >= 1 && onCompileProjects && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onCompileProjects({
                                              projectIds: lessonProjectIds,
                                              title: `${lessonGroup.name} — Complete Video`,
                                              topic: topicGroup.name,
                                              lesson: lessonGroup.name,
                                            });
                                          }}
                                          title="Compile all items in this Lesson into a long video"
                                          aria-label={`Compile lesson ${lessonGroup.name}`}
                                          className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded text-[#9d9d9d] hover:text-[#3794ff] hover:bg-[#383838] shrink-0 cursor-pointer"
                                        >
                                          <Layers className="w-3 h-3" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCreateIn({
                                            topic: topicGroup.name,
                                            lesson: lessonGroup.name,
                                            kind: "question",
                                          });
                                        }}
                                        title={`New question in "${lessonGroup.name}"`}
                                        aria-label={`New question in ${lessonGroup.name}`}
                                        className="hidden group-hover:flex w-4 h-4 items-center justify-center rounded text-[#9d9d9d] hover:text-[#d29922] hover:bg-[#383838] shrink-0 cursor-pointer"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>

                                    {lessonExpanded && (
                                      <div className="ml-2 pl-1 border-l border-[#2b2b2b] flex flex-col gap-0.5">
                                        {lessonGroup.projects.map((proj) =>
                                          renderProjectRow(proj),
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}

                              {topicGroup.directProjects.map((proj) =>
                                renderProjectRow(proj),
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {groupedProjects.uncategorized.length > 0 && (
                      <div className="flex flex-col gap-0.5">
                        <div
                          onClick={() => toggleFolderCollapsed("__uncategorized__")}
                          className="flex items-center gap-1 px-1.5 py-1 rounded cursor-pointer hover:bg-[#2a2d2e] text-[#9d9d9d] hover:text-[#cccccc] transition"
                        >
                          <span className="w-3.5 h-3.5 shrink-0 flex items-center justify-center text-[#6e6e6e]">
                            {!collapsedFolders["__uncategorized__"] ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                          </span>
                          {!collapsedFolders["__uncategorized__"] ? (
                            <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#6e6e6e]" />
                          ) : (
                            <Folder className="w-3.5 h-3.5 shrink-0 text-[#6e6e6e]" />
                          )}
                          <span className="text-[11px] font-medium truncate flex-1 min-w-0">
                            Uncategorized
                          </span>
                          <span className="studio-mono text-[9.5px] text-[#6e6e6e] px-1 rounded bg-[#252526] shrink-0">
                            {groupedProjects.uncategorized.length}
                          </span>
                        </div>
                        {!collapsedFolders["__uncategorized__"] && (
                          <div className="ml-2.5 pl-1.5 border-l border-[#2b2b2b] flex flex-col gap-0.5">
                            {groupedProjects.uncategorized.map((proj) =>
                              renderProjectRow(proj),
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* CHECKPOINTS PANEL */}
          {activePanel === "checkpoints" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  Checkpoints
                </span>
                <span className="studio-mono text-[10px] text-[#6e6e6e]">
                  {activeProjectCheckpoints.length} / 20
                </span>
              </div>

              {!activeProject ? (
                <div className="p-4 text-[12px] text-[#9d9d9d] text-center">
                  Open or create a project to manage checkpoints.
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-2.5 border-b border-[#2b2b2b] flex flex-col gap-2 shrink-0">
                    <div className="text-[11px] text-[#9d9d9d] truncate">
                      Project:{" "}
                      <span className="text-[#e5e5e5] font-medium">{activeProject.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={checkpointName}
                        onChange={(e) => setCheckpointName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSaveCheckpointSubmit();
                          }
                        }}
                        placeholder="Checkpoint name…"
                        className="flex-1 min-w-0 h-[26px] px-2 rounded bg-[#1e1e1e] border border-[#2b2b2b] focus:border-[#3794ff] focus:outline-none text-[11.5px] text-[#e5e5e5] placeholder:text-[#6e6e6e]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveCheckpointSubmit}
                        className="h-[26px] px-2.5 rounded bg-[#3794ff] hover:bg-[#4ea1ff] text-white text-[11px] font-semibold shrink-0 transition cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto studio-scroll p-2 flex flex-col gap-1.5 min-h-0">
                    {activeProjectCheckpoints.length === 0 ? (
                      <div className="p-4 rounded bg-[#1e1e1e] border border-dashed border-[#383838] text-center text-[11.5px] text-[#9d9d9d]">
                        No checkpoints saved yet. Save one before major edits or aspect forks.
                      </div>
                    ) : (
                      activeProjectCheckpoints.map((cp) => (
                        <div
                          key={cp.id}
                          className="p-2.5 rounded bg-[#1e1e1e] border border-[#2b2b2b] hover:border-[#383838] flex flex-col gap-2 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-[12px] font-medium text-[#e5e5e5] truncate">
                              {cp.name}
                            </div>
                            <div className="mt-0.5 studio-mono text-[10px] text-[#9d9d9d]">
                              {formatSavedTime(cp.savedAt)} · {cp.chapterCount} ch · {cp.beatCount} beats
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRestoreCheckpoint(cp)}
                              className="px-2 py-0.5 rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[11px] font-medium text-[#e5e5e5] transition cursor-pointer"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCheckpoint(cp.id)}
                              title="Delete checkpoint"
                              aria-label="Delete checkpoint"
                              className="p-1 rounded text-[#9d9d9d] hover:text-[#f85149] hover:bg-[#2a2d2e] transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* MODELS & CLI PANEL */}
          {activePanel === "models" && (
            <>
              <div className="h-[36px] shrink-0 px-3 border-b border-[#2b2b2b] flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#cccccc]">
                  Models &amp; CLI
                </span>
                <button
                  type="button"
                  onClick={onRefreshModels}
                  disabled={modelsLoading}
                  title="Refresh discovered models"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] disabled:opacity-50 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${modelsLoading ? "animate-spin text-[#3794ff]" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto studio-scroll p-2.5 flex flex-col gap-3 min-h-0">
                {/* CLI Accounts Summary */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold tracking-[0.06em] uppercase text-[#6e6e6e]">
                    <span>CLI Accounts</span>
                    <span className="studio-mono font-normal text-[#9d9d9d]">
                      {availableModelCount} models
                    </span>
                  </div>

                  {settings.cliAccounts.length === 0 ? (
                    <div className="p-2.5 rounded bg-[#1e1e1e] border border-[#2b2b2b] text-[11px] text-[#9d9d9d]">
                      No CLI accounts configured.
                    </div>
                  ) : (
                    settings.cliAccounts.map((acc) => {
                      const signedIn = acc.signedIn && acc.enabled;
                      const accModelCount = modelsResponse
                        ? modelsResponse.models.filter((m) => m.provider === acc.id && m.available)
                            .length
                        : acc.models.length;
                      return (
                        <div
                          key={acc.id}
                          className="p-2 rounded bg-[#1e1e1e] border border-[#2b2b2b] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-[6px] h-[6px] rounded-full shrink-0 ${
                                  signedIn
                                    ? "bg-[#3fb950]"
                                    : acc.signedIn
                                      ? "bg-[#d29922]"
                                      : "bg-[#6e6e6e]"
                                }`}
                              />
                              <span className="text-[11.5px] font-medium text-[#e5e5e5] truncate">
                                {acc.name}
                              </span>
                            </div>
                            <div className="mt-0.5 pl-3 studio-mono text-[10px] text-[#9d9d9d] truncate">
                              {acc.signedIn ? `${accModelCount} available` : "Signed out"}
                            </div>
                          </div>
                          <span
                            className={`studio-mono text-[9.5px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                              signedIn
                                ? "bg-[#3fb950]/12 border-[#3fb950]/35 text-[#3fb950]"
                                : acc.signedIn
                                  ? "bg-[#d29922]/12 border-[#d29922]/35 text-[#d29922]"
                                  : "bg-[#252526] border-[#383838] text-[#9d9d9d]"
                            }`}
                          >
                            {signedIn ? "Active" : acc.signedIn ? "Off" : "Out"}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 4-Role Routing Pills */}
                <div className="flex flex-col gap-1.5">
                  <div className="text-[10px] font-semibold tracking-[0.06em] uppercase text-[#6e6e6e]">
                    Role Routing
                  </div>
                  {(
                    [
                      ["Storyboard", settings.modelRouting.storyboard],
                      ["Codegen", settings.modelRouting.codegen],
                      ["Vision QA", settings.modelRouting.visionQa],
                      ["Style", settings.modelRouting.styleDesigner],
                    ] as const
                  ).map(([label, model]) => {
                    const badge = roleBadge(model);
                    return (
                      <div
                        key={label}
                        className="p-2 rounded bg-[#1e1e1e] border border-[#2b2b2b] flex flex-col gap-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-[#9d9d9d]">{label}</span>
                          <span
                            className={`studio-mono text-[9px] font-bold px-1.5 py-[1px] rounded border ${badge.cls}`}
                          >
                            {badge.text}
                          </span>
                        </div>
                        <div className="studio-mono text-[10.5px] text-[#e5e5e5] truncate" title={model}>
                          {model || "Not configured"}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {modelsResponse && modelsResponse.warnings.length > 0 && (
                  <div className="p-2 rounded bg-[#d29922]/10 border border-[#d29922]/35 text-[10.5px] text-[#d29922] leading-snug">
                    {modelsResponse.warnings[0]}
                  </div>
                )}

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="mt-auto w-full h-[30px] rounded bg-[#252526] hover:bg-[#2a2d2e] border border-[#383838] text-[11.5px] font-medium text-[#e5e5e5] flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-[#9d9d9d]" />
                  <span>Manage in Settings</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
