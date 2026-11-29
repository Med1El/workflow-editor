import { useCallback, useEffect, useRef, useState } from 'react';
import { createWorkspace, type Workspace } from '../core/types';
import {
  createWorkspaceFile,
  loadWorkspaceFile,
  openWorkspaceFile,
  requestReadWritePermission,
  writeWorkspaceFile,
  type WorkspaceFileHandle,
} from '../storage/fileWorkspace';
import { getLastHandle, storeLastHandle } from '../storage/indexedDb';

export type SaveState = 'local' | 'saved' | 'saving' | 'disconnected' | 'error';
export type SaveMode = 'automatic' | 'manual';

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected storage error occurred.';
}

function storedSaveMode(): SaveMode {
  try {
    return localStorage.getItem('outline-save-mode') === 'manual'
      ? 'manual'
      : 'automatic';
  } catch {
    return 'automatic';
  }
}

function isPickerCancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function useWorkspace() {
  const [workspace, setWorkspace] = useState<Workspace>(() => createWorkspace());
  const [fileHandle, setFileHandle] = useState<WorkspaceFileHandle | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('local');
  const [saveMode, setSaveModeState] = useState<SaveMode>(storedSaveMode);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const fingerprintRef = useRef<string | null>(null);
  const revisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const reportFailure = useCallback((error: unknown) => {
    if (isPickerCancelled(error)) return;
    setSaveState('error');
    setMessage(messageFrom(error));
  }, []);

  const updateWorkspace = useCallback(
    (update: (current: Workspace) => Workspace) => {
      revisionRef.current += 1;
      setDirty(true);
      setMessage('');
      setWorkspace(update);
    },
    [],
  );

  const setSaveMode = useCallback((mode: SaveMode) => {
    setSaveModeState(mode);
    try {
      localStorage.setItem('outline-save-mode', mode);
    } catch (error) {
      setMessage(`Save preference could not be stored: ${messageFrom(error)}`);
    }
  }, []);

  const acceptLoadedFile = useCallback(
    (loaded: Awaited<ReturnType<typeof loadWorkspaceFile>>) => {
      revisionRef.current += 1;
      fingerprintRef.current = loaded.fingerprint;
      setWorkspace(loaded.workspace);
      setFileHandle(loaded.handle);
      setDirty(false);
      setSaveState('saved');
      setMessage('');
      setLoadVersion((version) => version + 1);
    },
    [],
  );

  const openWorkspace = useCallback(async () => {
    try {
      const loaded = await openWorkspaceFile();
      acceptLoadedFile(loaded);
      try {
        await storeLastHandle(loaded.handle);
      } catch (error) {
        setMessage(
          `Workspace opened, but its reconnect handle could not be saved: ${messageFrom(error)}`,
        );
      }
    } catch (error) {
      reportFailure(error);
    }
  }, [acceptLoadedFile, reportFailure]);

  const createFileWorkspace = useCallback(
    async (title: string) => {
      try {
        const loaded = await createWorkspaceFile(createWorkspace(title));
        acceptLoadedFile(loaded);
        try {
          await storeLastHandle(loaded.handle);
        } catch (error) {
          setMessage(
            `Workspace created, but its reconnect handle could not be saved: ${messageFrom(error)}`,
          );
        }
      } catch (error) {
        reportFailure(error);
      }
    },
    [acceptLoadedFile, reportFailure],
  );

  const saveWorkspaceAs = useCallback(async () => {
    const revision = revisionRef.current;
    const snapshot = workspace;
    try {
      const loaded = await createWorkspaceFile(snapshot);
      fingerprintRef.current = loaded.fingerprint;
      setFileHandle(loaded.handle);
      if (revision === revisionRef.current) {
        acceptLoadedFile(loaded);
      } else {
        setDirty(true);
        setSaveState('saved');
        setMessage('Edits made while choosing the file are still unsaved.');
      }
      try {
        await storeLastHandle(loaded.handle);
      } catch (error) {
        setMessage(
          `Workspace saved, but its reconnect handle could not be stored: ${messageFrom(error)}`,
        );
      }
    } catch (error) {
      reportFailure(error);
    }
  }, [acceptLoadedFile, reportFailure, workspace]);

  const reconnect = useCallback(async () => {
    if (!fileHandle) return;
    try {
      const granted = await requestReadWritePermission(fileHandle);
      if (!granted) {
        throw new Error('File access was not granted. Choose Reconnect to try again.');
      }
      const loaded = await loadWorkspaceFile(fileHandle);
      acceptLoadedFile(loaded);
      await storeLastHandle(fileHandle);
    } catch (error) {
      reportFailure(error);
    }
  }, [acceptLoadedFile, fileHandle, reportFailure]);

  useEffect(() => {
    let cancelled = false;
    const restoreLastWorkspace = async () => {
      try {
        const handle = await getLastHandle();
        if (cancelled) return;
        if (!handle) {
          setReady(true);
          return;
        }

        setFileHandle(handle);
        const permission =
          (await handle.queryPermission?.({ mode: 'readwrite' })) ?? 'granted';
        if (cancelled) return;
        if (permission !== 'granted') {
          setSaveState('disconnected');
          setMessage('Reconnect to the selected workspace file to continue.');
          setReady(true);
          return;
        }

        const loaded = await loadWorkspaceFile(handle);
        if (cancelled) return;
        acceptLoadedFile(loaded);
        setReady(true);
      } catch (error) {
        if (!cancelled) {
          reportFailure(error);
          setReady(true);
        }
      }
    };

    void restoreLastWorkspace();
    return () => {
      cancelled = true;
    };
  }, [acceptLoadedFile, reportFailure]);

  const queueSave = useCallback(
    (
      snapshot: Workspace,
      revision: number,
      handle: WorkspaceFileHandle,
    ) => {
      const save = saveQueueRef.current.then(async () => {
        if (revision !== revisionRef.current) {
          setSaveState('saved');
          return;
        }
        try {
          const saved = await writeWorkspaceFile(
            handle,
            snapshot,
            fingerprintRef.current,
          );
          fingerprintRef.current = saved.fingerprint;
          if (revision === revisionRef.current) {
            setDirty(false);
            setSaveState('saved');
            setMessage('');
          } else {
            setSaveState('saved');
          }
        } catch (error) {
          reportFailure(error);
        }
      });
      saveQueueRef.current = save;
      return save;
    },
    [reportFailure],
  );

  useEffect(() => {
    if (!ready || !fileHandle || !dirty || saveMode !== 'automatic') return;
    const revision = revisionRef.current;
    const snapshot = workspace;
    setSaveState('saving');

    const timer = window.setTimeout(() => {
      void queueSave(snapshot, revision, fileHandle);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [dirty, fileHandle, queueSave, ready, saveMode, workspace]);

  const saveWorkspace = useCallback(async () => {
    if (!fileHandle) return;
    setSaveState('saving');
    await queueSave(workspace, revisionRef.current, fileHandle);
  }, [fileHandle, queueSave, workspace]);

  const markLocalWorkspaceSaved = useCallback(() => {
    setDirty(false);
    setSaveState('local');
    setMessage('');
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [dirty]);

  return {
    workspace,
    loadVersion,
    fileName: fileHandle?.name ?? null,
    saveState,
    saveMode,
    dirty,
    message,
    ready,
    updateWorkspace,
    openWorkspace,
    createFileWorkspace,
    saveWorkspace,
    saveWorkspaceAs,
    setSaveMode,
    markLocalWorkspaceSaved,
    reconnect,
    dismissMessage: () => setMessage(''),
  };
}
