import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Copy,
  Download,
  FolderOpen,
  History,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Project } from "../types/studio";
import type { ProjectCheckpoint } from "../utils/projectStorage";

interface ProjectsModalProps {
  open: boolean;
  initialTab: "projects" | "checkpoints";
  projects: Project[];
  activeProjectId: string;
  checkpoints: ProjectCheckpoint[];
  lastSavedAt: string | null;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onExportProject: (projectId: string) => void;
  onImportProjectFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onSaveCheckpoint: (name: string) => void;
  onRestoreCheckpoint: (checkpoint: ProjectCheckpoint) => void;
  onDeleteCheckpoint: (checkpointId: string) => void;
  onLoadSampleProject: () => void;
  onResetDemoProjects: () => void;
}

type ModalTab = "projects" | "checkpoints";

interface StatusBanner {
  tone: "ok" | "error";
  message: string;
}

function formatSavedTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ProjectsModal({
  open,
  initialTab,
  projects,
  activeProjectId,
  checkpoints,
  lastSavedAt,
  onClose,
  onSelectProject,
  onDuplicateProject,
  onDeleteProject,
  onNewProject,
  onExportProject,
  onImportProjectFile,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
  onLoadSampleProject,
  onResetDemoProjects,
}: ProjectsModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [checkpointName, setCheckpointName] = useState("");
  const [status, setStatus] = useState<StatusBanner | null>(null);
  const prevOpenRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setTab(initialTab);
      setStatus(null);
      setCheckpointName("");
    } else if (!open && prevOpenRef.current) {
      setStatus(null);
    }
    prevOpenRef.current = open;
  }, [open, initialTab]);

  if (!open) return null;

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;
  const activeProjectTitle = activeProject?.title ?? "No Project";

  const handleSaveCheckpoint = () => {
    if (!activeProject) return;
    const now = new Date();
    const hhmm = now.toTimeString().slice(0, 5);
    const label = checkpointName.trim() || `${activeProjectTitle} · ${hhmm}`;
    onSaveCheckpoint(label);
    setCheckpointName("");
    setStatus({ tone: "ok", message: `Saved checkpoint "${label}".` });
  };

  const handleExport = (projectId: string) => {
    const target = projects.find((p) => p.id === projectId);
    onExportProject(projectId);
    setStatus({
      tone: "ok",
      message: `Exported "${target?.title ?? "project"}" as .project.json.`,
    });
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const result = await onImportProjectFile(file);
    if (result.ok) {
      setStatus({ tone: "ok", message: result.message });
    } else {
      setStatus({ tone: "error", message: result.message });
    }
  };

  const handleResetDemo = () => {
    onResetDemoProjects();
    setStatus({ tone: "ok", message: "Reset to demo projects and cleared checkpoints." });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[820px] rounded-2xl bg-[#181818] border border-[#363636] shadow-[0_32px_90px_rgba(0,0,0,0.75)] p-6 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#2b2b2b] pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderOpen className="w-5 h-5 text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="studio-serif text-[20px] font-bold leading-tight">Projects</h2>
              <p className="text-[12px] text-[#9d9d9d] truncate">
                Auto-saved locally{lastSavedAt ? ` at ${lastSavedAt}` : ""} ·{" "}
                <span className="studio-mono text-[#cccccc]">projects/&lt;slug&gt;/</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-[#252526] hover:bg-[#2b2b2b] border border-[#333333] hover:border-[#4a4a4a] text-[#cccccc] text-[12px] font-semibold whitespace-nowrap transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-300" />
              Import .project.json
            </button>
            <button
              type="button"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold whitespace-nowrap transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Project
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#252526] border border-[#333333] text-[#9d9d9d] hover:text-white cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-tab pill switcher */}
        <div className="flex items-center">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#141414] border border-[#2b2b2b] max-w-full">
            <button
              type="button"
              onClick={() => {
                setTab("projects");
                setStatus(null);
              }}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap transition cursor-pointer ${
                tab === "projects"
                  ? "bg-[#2b2b2b] text-[#e5e5e5]"
                  : "text-[#9d9d9d] hover:text-[#e5e5e5]"
              }`}
            >
              All Projects ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("checkpoints");
                setStatus(null);
              }}
              className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold truncate max-w-[360px] transition cursor-pointer ${
                tab === "checkpoints"
                  ? "bg-[#2b2b2b] text-[#e5e5e5]"
                  : "text-[#9d9d9d] hover:text-[#e5e5e5]"
              }`}
            >
              Checkpoints · {activeProjectTitle} ({checkpoints.length})
            </button>
          </div>
        </div>

        {/* Inline status/error banner */}
        {status && (
          <div
            className={`px-3.5 py-2 rounded-xl border text-[12px] ${
              status.tone === "ok"
                ? "bg-emerald-400/10 border-emerald-400/35 text-emerald-200"
                : "bg-red-400/10 border-red-400/35 text-red-200"
            }`}
          >
            {status.message}
          </div>
        )}

        {tab === "projects" ? (
          <div className="flex flex-col gap-3">
            {projects.length === 0 ? (
              <div className="py-10 px-6 rounded-xl bg-[#181818]/80 border border-dashed border-[#333333] flex flex-col items-center text-center gap-3">
                <FolderOpen className="w-8 h-8 text-[#707070]" />
                <div>
                  <div className="text-[15px] font-bold text-[#e5e5e5]">
                    No projects yet
                  </div>
                  <p className="text-[12.5px] text-[#9d9d9d] mt-1 max-w-[420px]">
                    Start from a blank idea prompt, import a{" "}
                    <span className="studio-mono text-[#cccccc]">.project.json</span> file, or
                    load the optional Question 16 sample project.
                  </p>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onNewProject();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Idea
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSampleProject();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#222222] hover:bg-[#2d2d2d] border border-[#454545] text-[#cccccc] text-[12.5px] font-semibold transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    Load Sample Project (Question 16)
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 max-h-[390px] overflow-y-auto studio-scroll pr-1">
                {projects.map((p) => {
                  const active = p.id === activeProjectId;
                  const openThreads = p.threads.filter((t) => !t.dismissed).length;
                  const staleBeats = p.beats.filter((b) => b.renderStale).length;
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        onSelectProject(p.id);
                        onClose();
                      }}
                      className={`p-4 rounded-xl border transition cursor-pointer flex flex-col gap-3 ${
                        active
                          ? "bg-[#222222] border-blue-400/70 shadow-[0_0_0_1px_rgba(96,165,250,0.2)]"
                          : "bg-[#1f1f1f] border-[#2b2b2b] hover:border-[#484848]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="studio-serif text-[16px] font-bold truncate">
                            {p.title}
                          </div>
                          <div className="text-[12px] text-[#9d9d9d] truncate">
                            {p.subtitle}
                          </div>
                        </div>
                        <span className="studio-mono text-[10.5px] px-2 py-0.5 rounded-full bg-[#181818] border border-[#333333] text-[#cccccc] shrink-0">
                          {p.aspect}
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-2 studio-mono text-[10.5px] text-[#9d9d9d]">
                        <span>{p.chapters.length} ch</span>
                        <span>·</span>
                        <span>{p.beats.length} beats</span>
                        <span>·</span>
                        <span>${p.spendUsd.toFixed(2)}</span>
                        {openThreads > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-200">
                            {openThreads} open
                          </span>
                        )}
                        {staleBeats > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-orange-400/15 border border-orange-400/40 text-orange-200">
                            {staleBeats} stale
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-[#2b2b2b]">
                        <span className="text-[11px] text-[#858585]">
                          Updated {p.updatedAt}
                        </span>
                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleExport(p.id)}
                            title="Export .project.json"
                            className="p-1.5 rounded-md bg-[#181818] border border-[#333333] text-[#9d9d9d] hover:text-blue-300 hover:border-blue-400/40 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(p.id)}
                            title="Duplicate project"
                            className="p-1.5 rounded-md bg-[#181818] border border-[#333333] text-[#9d9d9d] hover:text-white cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(p.id)}
                            title="Delete project"
                            className="p-1.5 rounded-md bg-[#181818] border border-[#333333] text-[#9d9d9d] hover:text-red-300 hover:border-red-400/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2a2d2e] flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onLoadSampleProject();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f1f1f] border border-[#333333] hover:border-blue-400/50 text-[12px] font-medium text-[#cccccc] hover:text-white transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Load Sample Project (Question 16)
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f1f1f] border border-[#333333] hover:border-amber-400/50 text-[12px] font-medium text-[#9d9d9d] hover:text-amber-200 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Projects
              </button>
            </div>
          </div>
        ) : !activeProject ? (
          <div className="py-10 px-4 rounded-xl bg-[#181818]/70 border border-dashed border-[#333333] text-center text-[12.5px] text-[#9d9d9d]">
            No project is currently open. Create or load a project to manage checkpoints.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="px-3.5 py-2.5 rounded-xl bg-[#181818] border border-[#2b2b2b] text-[12px] text-[#9d9d9d]">
              Checkpoints snapshot &ldquo;
              <span className="text-[#cccccc] font-medium">
                {activeProject?.title ?? "this project"}
              </span>
              &rdquo; only — other projects, Style Kits, and Settings stay untouched.
            </div>

            {/* Save Checkpoint row */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                value={checkpointName}
                onChange={(e) => setCheckpointName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveCheckpoint();
                  }
                }}
                placeholder="Checkpoint name (e.g. Before 9:16 fork)…"
                className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-[#141414] border border-[#333333] focus:border-blue-400/70 focus:outline-none text-[13px] text-[#e5e5e5] placeholder:text-[#7a7a7a]"
              />
              <button
                type="button"
                onClick={handleSaveCheckpoint}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#e5e5e5] hover:bg-white text-[#141414] text-[12.5px] font-bold whitespace-nowrap transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Checkpoint
              </button>
              <button
                type="button"
                onClick={() => handleExport(activeProjectId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1f1f1f] hover:bg-[#2a2d2e] border border-[#333333] hover:border-[#4a4a4a] text-[12.5px] font-semibold text-[#cccccc] whitespace-nowrap transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-blue-300" />
                Export Project
              </button>
            </div>

            {/* Project checkpoints list */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9d9d9d]">
                  <History className="w-3.5 h-3.5" />
                  Saved Checkpoints
                </div>
                <span className="studio-mono text-[10.5px] text-[#858585]">
                  {checkpoints.length} / 20
                </span>
              </div>

              {checkpoints.length === 0 ? (
                <div className="py-10 px-4 rounded-xl bg-[#181818]/70 border border-dashed border-[#333333] text-center text-[12.5px] text-[#9d9d9d]">
                  No checkpoints saved for this project yet. Save one above before big edits or
                  aspect ratio forks.
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-h-[270px] overflow-y-auto studio-scroll pr-1">
                  {checkpoints.map((cp) => (
                    <div
                      key={cp.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-[#1f1f1f] border border-[#2b2b2b] hover:border-[#454545] transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-semibold text-[#e5e5e5] truncate">
                          {cp.name}
                        </div>
                        <div className="flex items-center flex-wrap gap-2 mt-0.5 studio-mono text-[10.5px] text-[#9d9d9d]">
                          <span>{formatSavedTimestamp(cp.savedAt)}</span>
                          <span>·</span>
                          <span>
                            {cp.chapterCount} ch · {cp.beatCount} beats
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreCheckpoint(cp);
                            onClose();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#2b2b2b] hover:bg-[#3a3a3a] border border-[#454545] text-[12px] font-semibold text-[#e5e5e5] transition cursor-pointer"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCheckpoint(cp.id);
                            setStatus({ tone: "ok", message: `Deleted checkpoint "${cp.name}".` });
                          }}
                          title="Delete checkpoint"
                          className="p-1.5 rounded-lg bg-[#181818] border border-[#333333] text-[#9d9d9d] hover:text-red-300 hover:border-red-400/40 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
