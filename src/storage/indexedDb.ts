import type { WorkspaceFileHandle } from './fileWorkspace';

const DATABASE_NAME = 'local-outline';
const STORE_NAME = 'workspace-handles';
const LAST_HANDLE_KEY = 'last-workspace';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Could not open workspace metadata.'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = operation(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Workspace metadata operation failed.'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Workspace metadata transaction aborted.'));
    transaction.oncomplete = () => database.close();
  });
}

export function storeLastHandle(
  handle: WorkspaceFileHandle,
): Promise<unknown> {
  return withStore('readwrite', (store) =>
    store.put(handle, LAST_HANDLE_KEY),
  );
}

export function getLastHandle(): Promise<WorkspaceFileHandle | undefined> {
  return withStore('readonly', (store) =>
    store.get(LAST_HANDLE_KEY),
  );
}
