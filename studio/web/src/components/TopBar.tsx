import {
  ArrowLeft,
  ChevronRight,
  PanelLeft,
  PanelRight,
  Save,
  Settings,
} from "lucide-react";
import type {
  AspectRatio,
  Project,
  StudioSettings,
  ViewTab,
} from "../types/studio";

export interface TopBarProps {
  project: Project | null;
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  onChangeAspect: (aspect: AspectRatio) => void;
  settings: StudioSettings;
  backendConnected: boolean;
  onOpenProjects: () => void;
  onOpenCheckpoints: () => void;
  lastSavedAt: string | null;
  onOpenSettings: () => void;
  onOpenExport: () => void;
  leftSidebarOpen: boolean;
  onToggleLeftSidebar: () => void;
  rightSidebarOpen: boolean;
  onToggleRightSidebar: () => void;
  activeBeatTitle?: string | null;
}

const MODE_TABS: Array<{ id: Exclude<ViewTab, "new-project">; label: string }> = [
  { id: "storyboard", label: "Storyboard" },
  { id: "style", label: "Style Studio" },
  { id: "audio", label: "Voice & Audio" },
];

export function TopBar({
  project,
  activeTab,
  onSelectTab,
  onChangeAspect,
  settings,
  backendConnected,
  onOpenProjects,
  onOpenCheckpoints,
  lastSavedAt,
  onOpenSettings,
  onOpenExport,
  leftSidebarOpen,
  onToggleLeftSidebar,
  rightSidebarOpen,
  onToggleRightSidebar,
  activeBeatTitle = null,
}: TopBarProps) {
  const aspect = project?.aspect ?? "16:9";
  const allHealthy =
    settings.pluginHealth.length > 0 &&
    settings.pluginHealth.every((p) => p.status === "healthy");
  const isNewProject = activeTab === "new-project";
  const topic = project?.topic?.trim() ?? "";
  const lesson = project?.lesson?.trim() ?? "";

  return (
    <header className="h-[42px] shrink-0 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-2.5 border-b border-[#2b2b2b] bg-[#181818] select-none z-30">
      {/* Left: Left Sidebar toggle + ∂ mark + Breadcrumb */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onToggleLeftSidebar}
          title={leftSidebarOpen ? "Hide Left Sidebar (⌘B)" : "Show Left Sidebar (⌘B)"}
          aria-label={leftSidebarOpen ? "Hide Left Sidebar" : "Show Left Sidebar"}
          className={`w-[28px] h-[28px] rounded flex items-center justify-center shrink-0 transition cursor-pointer ${
            leftSidebarOpen
              ? "text-[#e5e5e5] bg-[#2a2d2e]"
              : "text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e]"
          }`}
        >
          <PanelLeft className="w-4 h-4" strokeWidth={1.75} />
        </button>

        <div
          className="w-[24px] h-[24px] rounded-[5px] bg-[#e5e5e5] text-[#141414] flex items-center justify-center studio-serif italic text-[16px] font-bold shrink-0"
          title="Derivative Studio"
        >
          ∂
        </div>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1 min-w-0 text-[12px] ml-0.5"
        >
          {isNewProject ? (
            <>
              <button
                type="button"
                onClick={onOpenProjects}
                className="px-1.5 py-0.5 rounded text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition truncate cursor-pointer"
              >
                Projects
              </button>
              <ChevronRight className="w-3 h-3 text-[#6e6e6e] shrink-0" />
              <span className="px-1 text-[#e5e5e5] font-medium truncate">
                New Project
              </span>
            </>
          ) : (
            <>
              {topic && (
                <>
                  <span
                    title={topic}
                    className="hidden xl:inline px-1 text-[#9d9d9d] truncate max-w-[140px] 2xl:max-w-[170px]"
                  >
                    {topic}
                  </span>
                  <ChevronRight className="hidden xl:block w-3 h-3 text-[#6e6e6e] shrink-0" />
                </>
              )}
              {lesson && (
                <>
                  <span
                    title={lesson}
                    className={`${
                      topic ? "hidden 2xl:inline" : "hidden xl:inline"
                    } px-1 text-[#9d9d9d] truncate max-w-[140px] 2xl:max-w-[170px]`}
                  >
                    {lesson}
                  </span>
                  <ChevronRight
                    className={`${
                      topic ? "hidden 2xl:block" : "hidden xl:block"
                    } w-3 h-3 text-[#6e6e6e] shrink-0`}
                  />
                </>
              )}
              <button
                type="button"
                onClick={onOpenProjects}
                title={project ? project.title : "Switch or manage projects"}
                className="px-1.5 py-0.5 rounded text-[#cccccc] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] font-medium transition truncate max-w-[180px] min-w-0 cursor-pointer"
              >
                {project ? project.title : "Projects"}
              </button>
              {activeBeatTitle && (
                <>
                  <ChevronRight className="w-3 h-3 text-[#6e6e6e] shrink-0" />
                  <span
                    title={activeBeatTitle}
                    className="px-1 text-[#9d9d9d] truncate max-w-[160px] min-w-0"
                  >
                    {activeBeatTitle}
                  </span>
                </>
              )}
            </>
          )}
        </nav>
      </div>

      {/* Center: Mode Pills (or New Project header pill) */}
      {isNewProject ? (
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-3 h-[26px] rounded bg-[#252526] border border-[#383838] text-[12px] font-medium text-[#e5e5e5] whitespace-nowrap">
            New Project
          </span>
          {project && (
            <button
              type="button"
              onClick={() => onSelectTab("storyboard")}
              className="inline-flex items-center gap-1 px-2.5 h-[26px] rounded text-[12px] font-medium text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e] transition whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span className="max-w-[180px] truncate">Back to {project.title}</span>
            </button>
          )}
        </div>
      ) : (
        <nav
          aria-label="Workspace mode"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#141414] border border-[#2b2b2b]"
        >
          {MODE_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`relative px-3 h-[24px] rounded-[4px] text-[12px] font-medium whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "bg-[#252526] text-[#e5e5e5]"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5]"
                }`}
              >
                {t.label}
                {active && (
                  <span className="absolute left-2 right-2 -bottom-[3px] h-[2px] rounded-full bg-[#3794ff]" />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Right: Aspect toggle, Save status, Settings, Export, Right Sidebar toggle */}
      <div className="flex items-center justify-end gap-1.5">
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded bg-[#141414] border border-[#2b2b2b]">
          {(["16:9", "9:16"] as AspectRatio[]).map((asp) => (
            <button
              key={asp}
              type="button"
              disabled={!project}
              onClick={() => onChangeAspect(asp)}
              className={`px-2 h-[22px] rounded-[3px] text-[11px] font-medium studio-mono transition ${
                !project
                  ? "text-[#6e6e6e] cursor-not-allowed"
                  : aspect === asp
                    ? "bg-[#2a2d2e] text-[#e5e5e5] cursor-pointer"
                    : "text-[#9d9d9d] hover:text-[#e5e5e5] cursor-pointer"
              }`}
            >
              {asp}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenCheckpoints}
          disabled={!project}
          title={
            !project
              ? "Open or create a project to manage checkpoints"
              : backendConnected
                ? lastSavedAt
                  ? `Saved to disk at ${lastSavedAt} · Manage checkpoints`
                  : "Connected to studio-server · Manage checkpoints"
                : lastSavedAt
                  ? `Saved in browser at ${lastSavedAt} (local)`
                  : "Saved in browser (studio-server offline)"
          }
          className={`inline-flex items-center gap-1.5 h-[26px] px-2 rounded bg-[#252526] border border-[#2b2b2b] text-[11.5px] font-medium whitespace-nowrap transition ${
            project
              ? "hover:bg-[#2a2d2e] hover:border-[#383838] text-[#cccccc] hover:text-[#e5e5e5] cursor-pointer"
              : "text-[#6e6e6e] opacity-60 cursor-not-allowed"
          }`}
        >
          <Save className="w-3 h-3 text-[#9d9d9d] shrink-0" />
          <span
            className={`w-[6px] h-[6px] rounded-full shrink-0 ${
              backendConnected ? "bg-[#3fb950]" : "bg-[#3794ff]"
            }`}
          />
          <span className="hidden lg:inline">{backendConnected ? "Saved" : "Local"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={allHealthy ? "Settings & Plugin Health (Healthy)" : "Settings & Plugin Health"}
          aria-label="Settings"
          className="relative w-[26px] h-[26px] rounded bg-[#252526] border border-[#2b2b2b] hover:bg-[#2a2d2e] hover:border-[#383838] flex items-center justify-center text-[#9d9d9d] hover:text-[#e5e5e5] transition cursor-pointer shrink-0"
        >
          <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span
            className={`w-[6px] h-[6px] rounded-full absolute top-1 right-1 ring-1 ring-[#252526] ${
              allHealthy ? "bg-[#3fb950]" : "bg-[#d29922]"
            }`}
          />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          disabled={!project}
          className={`h-[26px] px-3 rounded text-[12px] font-semibold whitespace-nowrap transition ${
            project
              ? "bg-[#3794ff] hover:bg-[#4ea1ff] text-white cursor-pointer"
              : "bg-[#252526] text-[#6e6e6e] border border-[#2b2b2b] cursor-not-allowed"
          }`}
        >
          Export
        </button>

        <button
          type="button"
          onClick={onToggleRightSidebar}
          title={rightSidebarOpen ? "Hide Right Sidebar (⌘\\)" : "Show Right Sidebar (⌘\\)"}
          aria-label={rightSidebarOpen ? "Hide Right Sidebar" : "Show Right Sidebar"}
          className={`w-[28px] h-[28px] rounded flex items-center justify-center shrink-0 transition cursor-pointer ${
            rightSidebarOpen
              ? "text-[#e5e5e5] bg-[#2a2d2e]"
              : "text-[#9d9d9d] hover:text-[#e5e5e5] hover:bg-[#2a2d2e]"
          }`}
        >
          <PanelRight className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
