import type { Project, StudioSettings, StyleKit } from "../types/studio";

export interface ProjectCheckpoint {
  id: string;
  projectId: string;
  name: string;
  savedAt: string;
  beatCount: number;
  chapterCount: number;
  snapshot: Project;
}

export interface ProjectFilePayload {
  schemaVersion: 1;
  kind: "derivative-project";
  exportedAt: string;
  project: Project;
  customStyleKit?: StyleKit;
}

export interface StoredProjectsState {
  schemaVersion: 1;
  savedAt: string;
  projects: Project[];
  activeProjectId: string;
}

export interface StoredAppPrefs {
  schemaVersion: 1;
  styleKits: StyleKit[];
  settings: StudioSettings;
}

export const PROJECTS_KEY = "derivative-studio:projects:v1";
export const PREFS_KEY = "derivative-studio:app-prefs:v1";
export const CHECKPOINTS_KEY = "derivative-studio:checkpoints:v1";
const MAX_CHECKPOINTS_PER_PROJECT = 20;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidStyleKit(raw: unknown): raw is StyleKit {
  if (!isRecord(raw)) return false;
  return typeof raw.id === "string" && typeof raw.name === "string";
}

function cloneProject(project: Project): Project {
  return JSON.parse(JSON.stringify(project)) as Project;
}

function slugifyFileName(input?: string): string {
  const cleaned = (input ?? "derivative-project")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "derivative-project";
}

export function isValidProject(raw: unknown): raw is Project {
  if (!isRecord(raw)) return false;
  return (
    typeof raw.id === "string" &&
    typeof raw.title === "string" &&
    Array.isArray(raw.chapters) &&
    raw.chapters.length > 0 &&
    Array.isArray(raw.beats) &&
    Array.isArray(raw.words) &&
    Array.isArray(raw.cues) &&
    Array.isArray(raw.threads) &&
    Array.isArray(raw.actions)
  );
}

export function loadStoredProjects(): StoredProjectsState | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const rawText = window.localStorage.getItem(PROJECTS_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || parsed.schemaVersion !== 1) return null;
    if (!Array.isArray(parsed.projects) || parsed.projects.length === 0) return null;
    if (!parsed.projects.every(isValidProject)) return null;

    const savedAt =
      typeof parsed.savedAt === "string" && parsed.savedAt.trim().length > 0
        ? parsed.savedAt
        : new Date().toISOString();
    const activeProjectId =
      typeof parsed.activeProjectId === "string" ? parsed.activeProjectId : parsed.projects[0].id;

    return {
      schemaVersion: 1,
      savedAt,
      projects: parsed.projects,
      activeProjectId,
    };
  } catch {
    return null;
  }
}

export function saveStoredProjects(projects: Project[], activeProjectId: string): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const state: StoredProjectsState = {
      schemaVersion: 1,
      savedAt: new Date().toISOString(),
      projects,
      activeProjectId,
    };
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredAppPrefs(): StoredAppPrefs | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const rawText = window.localStorage.getItem(PREFS_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || parsed.schemaVersion !== 1) return null;
    if (!Array.isArray(parsed.styleKits) || parsed.styleKits.length === 0) return null;
    if (!parsed.styleKits.every(isValidStyleKit)) return null;
    if (!isRecord(parsed.settings)) return null;
    if (!isRecord(parsed.settings.modelRouting)) return null;
    if (!Array.isArray(parsed.settings.cliAccounts)) return null;
    // Backward compatibility: older stored prefs may predate `planUsage`.
    // Do not reject settings when it is absent; callers fall back to INITIAL_SETTINGS.planUsage.

    return {
      schemaVersion: 1,
      styleKits: parsed.styleKits,
      settings: parsed.settings as unknown as StudioSettings,
    };
  } catch {
    return null;
  }
}

export function saveStoredAppPrefs(styleKits: StyleKit[], settings: StudioSettings): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const prefs: StoredAppPrefs = {
      schemaVersion: 1,
      styleKits,
      settings,
    };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredProjects(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(PROJECTS_KEY);
    window.localStorage.removeItem(CHECKPOINTS_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function validateCheckpoint(raw: unknown): ProjectCheckpoint | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id) return null;
  if (typeof raw.projectId !== "string" || !raw.projectId) return null;
  if (typeof raw.name !== "string" || !raw.name.trim()) return null;
  if (!isValidProject(raw.snapshot)) return null;

  return {
    id: raw.id,
    projectId: raw.projectId,
    name: raw.name.trim(),
    savedAt:
      typeof raw.savedAt === "string" && raw.savedAt.trim().length > 0
        ? raw.savedAt
        : new Date().toISOString(),
    beatCount:
      typeof raw.beatCount === "number" && Number.isFinite(raw.beatCount)
        ? raw.beatCount
        : raw.snapshot.beats.length,
    chapterCount:
      typeof raw.chapterCount === "number" && Number.isFinite(raw.chapterCount)
        ? raw.chapterCount
        : raw.snapshot.chapters.length,
    snapshot: raw.snapshot,
  };
}

function readCheckpointsMap(): Record<string, ProjectCheckpoint[]> {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const rawText = window.localStorage.getItem(CHECKPOINTS_KEY);
    if (!rawText) return {};
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed)) return {};

    const result: Record<string, ProjectCheckpoint[]> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      const valid: ProjectCheckpoint[] = [];
      for (const item of value) {
        const cp = validateCheckpoint(item);
        if (cp) valid.push(cp);
      }
      if (valid.length > 0) {
        result[key] = valid;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeCheckpointsMap(map: Record<string, ProjectCheckpoint[]>): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(CHECKPOINTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function listCheckpoints(projectId: string): ProjectCheckpoint[] {
  try {
    const map = readCheckpointsMap();
    return map[projectId] ?? [];
  } catch {
    return [];
  }
}

export function saveProjectCheckpoint(project: Project, name: string): ProjectCheckpoint[] {
  try {
    const map = readCheckpointsMap();
    const existing = map[project.id] ?? [];
    const now = new Date();
    const hhmm = now.toTimeString().slice(0, 5);
    const snapshot = cloneProject(project);
    const checkpoint: ProjectCheckpoint = {
      id: `cp_${Date.now()}`,
      projectId: project.id,
      name: name.trim() || `${project.title} · ${hhmm}`,
      savedAt: now.toISOString(),
      beatCount: snapshot.beats.length,
      chapterCount: snapshot.chapters.length,
      snapshot,
    };
    const updated = [checkpoint, ...existing].slice(0, MAX_CHECKPOINTS_PER_PROJECT);
    map[project.id] = updated;
    writeCheckpointsMap(map);
    return updated;
  } catch {
    return [];
  }
}

export function deleteProjectCheckpoint(
  projectId: string,
  checkpointId: string,
): ProjectCheckpoint[] {
  try {
    const map = readCheckpointsMap();
    const updated = (map[projectId] ?? []).filter((cp) => cp.id !== checkpointId);
    if (updated.length > 0) {
      map[projectId] = updated;
    } else {
      delete map[projectId];
    }
    writeCheckpointsMap(map);
    return updated;
  } catch {
    return [];
  }
}

export function deleteAllCheckpointsForProject(projectId: string): void {
  try {
    const map = readCheckpointsMap();
    if (!(projectId in map)) return;
    delete map[projectId];
    writeCheckpointsMap(map);
  } catch {
    // Ignore storage errors
  }
}

export function downloadProjectFile(project: Project, customStyleKit?: StyleKit): void {
  try {
    const safeSlug = slugifyFileName(project.slug || project.title);
    const payload: ProjectFilePayload = {
      schemaVersion: 1,
      kind: "derivative-project",
      exportedAt: new Date().toISOString(),
      project: cloneProject(project),
      ...(customStyleKit ? { customStyleKit } : {}),
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeSlug}.project.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Ignore download errors
  }
}

export function parseImportedProjectFile(
  rawText: string,
): { ok: true; payload: ProjectFilePayload } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed)) {
      return {
        ok: false,
        error: "Invalid project file. Expected a Derivative Studio .project.json object.",
      };
    }
    if (parsed.schemaVersion !== 1 || parsed.kind !== "derivative-project") {
      return {
        ok: false,
        error:
          "Invalid project file. Expected schemaVersion 1 with kind \"derivative-project\".",
      };
    }
    if (!isValidProject(parsed.project)) {
      return {
        ok: false,
        error: "Invalid project file. The project payload is missing required fields.",
      };
    }
    if (parsed.customStyleKit !== undefined && !isValidStyleKit(parsed.customStyleKit)) {
      return {
        ok: false,
        error: "Invalid project file. The embedded customStyleKit is malformed.",
      };
    }

    const exportedAt =
      typeof parsed.exportedAt === "string" && parsed.exportedAt.trim().length > 0
        ? parsed.exportedAt
        : new Date().toISOString();

    const payload: ProjectFilePayload = {
      schemaVersion: 1,
      kind: "derivative-project",
      exportedAt,
      project: parsed.project,
      ...(parsed.customStyleKit !== undefined
        ? { customStyleKit: parsed.customStyleKit }
        : {}),
    };

    return { ok: true, payload };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Could not parse JSON: ${err.message}`
          : "Could not parse project JSON file.",
    };
  }
}
