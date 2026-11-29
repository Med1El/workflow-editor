import { validateWorkspace, type Workspace } from '../core/types';

interface WritableFile {
  write(data: string): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface WorkspaceFileHandle {
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFile>;
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>;
}

interface FilePickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{
      description: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<WorkspaceFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<WorkspaceFileHandle>;
}

export interface LoadedWorkspaceFile {
  handle: WorkspaceFileHandle;
  workspace: Workspace;
  fingerprint: string;
}

export function supportsFileSystemAccess(): boolean {
  const picker = window as FilePickerWindow;
  return Boolean(picker.showOpenFilePicker && picker.showSaveFilePicker);
}

function fingerprint(bytes: ArrayBuffer): Promise<string> {
  return crypto.subtle.digest('SHA-256', bytes).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
  );
}

async function fileFingerprint(file: File): Promise<string> {
  return fingerprint(await file.arrayBuffer());
}

export async function openWorkspaceFile(): Promise<LoadedWorkspaceFile> {
  const picker = window as FilePickerWindow;
  if (!picker.showOpenFilePicker) {
    throw new Error('This browser does not support opening workspace files directly.');
  }

  const [handle] = await picker.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'Outline workspace',
        accept: { 'application/json': ['.json'] },
      },
    ],
  });
  if (!handle) throw new Error('No workspace file was selected.');
  return loadWorkspaceFile(handle);
}

export async function createWorkspaceFile(
  workspace: Workspace,
): Promise<LoadedWorkspaceFile> {
  const picker = window as FilePickerWindow;
  if (!picker.showSaveFilePicker) {
    throw new Error('This browser does not support creating workspace files directly.');
  }

  const handle = await picker.showSaveFilePicker({
    suggestedName: `${workspace.title.replace(/[<>:"/\\|?*]/g, '').trim() || 'workspace'}.json`,
    types: [
      {
        description: 'Outline workspace',
        accept: { 'application/json': ['.json'] },
      },
    ],
  });
  const existingFile = await handle.getFile();
  if (existingFile.size > 0) {
    throw new Error(
      'That file already contains data. Open it instead, or choose a new filename.',
    );
  }

  const saved = await writeWorkspaceFile(handle, workspace, null);
  return { handle, workspace, fingerprint: saved.fingerprint };
}

export async function loadWorkspaceFile(
  handle: WorkspaceFileHandle,
): Promise<LoadedWorkspaceFile> {
  const file = await handle.getFile();
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Invalid JSON';
    throw new Error(`Could not parse ${handle.name}: ${detail}`);
  }

  return {
    handle,
    workspace: validateWorkspace(parsed),
    fingerprint: await fileFingerprint(file),
  };
}

export async function writeWorkspaceFile(
  handle: WorkspaceFileHandle,
  workspace: Workspace,
  expectedFingerprint: string | null,
): Promise<{ fingerprint: string }> {
  const permission =
    (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  const granted =
    permission === 'granted' ||
    (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted';
  if (!granted) {
    throw new Error(
      'Write permission is unavailable. Reconnect to the workspace file to continue saving.',
    );
  }

  const currentFile = await handle.getFile();
  const currentFingerprint = await fileFingerprint(currentFile);
  if (
    expectedFingerprint !== null &&
    currentFingerprint !== expectedFingerprint
  ) {
    throw new Error(
      'This workspace file changed outside the app. Reload it or export a copy before saving again.',
    );
  }

  const writer = await handle.createWritable();
  try {
    await writer.write(`${JSON.stringify(workspace, null, 2)}\n`);
    await writer.close();
  } catch (error) {
    try {
      await writer.abort?.();
    } catch (abortError) {
      throw new AggregateError(
        [error, abortError],
        'Workspace save failed and the temporary file could not be discarded.',
      );
    }
    throw error;
  }

  const savedFile = await handle.getFile();
  return { fingerprint: await fileFingerprint(savedFile) };
}

export async function requestReadWritePermission(
  handle: WorkspaceFileHandle,
): Promise<boolean> {
  const permission =
    (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
  if (permission === 'granted') return true;
  return (
    (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted'
  );
}
