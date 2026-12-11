import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import {
  addSiblingAfter,
  duplicateSubtree,
  indentNode,
  insertNode,
  moveNode,
  outdentNode,
  removeSubtree,
  updateNode,
} from './core/operations';
import { buildSearchTree, type SearchTreeNode } from './core/search';
import {
  ancestorsOf,
  childrenOf,
  descendantsOf,
  getVisibleNodes,
  hasChildren,
} from './core/tree';
import {
  createId,
  validateWorkspace,
  type OutlineNode,
  type VisibleNode,
} from './core/types';
import {
  parseMarkdownOutline,
  parseOpmlOutline,
  workspaceToMarkdown,
  workspaceToOpml,
} from './core/serializers';
import { useWorkspace } from './hooks/useWorkspace';
import { supportsFileSystemAccess } from './storage/fileWorkspace';

type DropPosition = 'before' | 'after' | 'inside';
type EditorRef = (id: string, element: HTMLTextAreaElement | null) => void;

function AppIcon({
  name,
  size = 18,
}: {
  name:
    | 'menu'
    | 'back'
    | 'home'
    | 'search'
    | 'moon'
    | 'sun'
    | 'help'
    | 'chevron'
    | 'maximize'
    | 'minimize';
  size?: number;
}) {
  const paths = {
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    back: <path d="m15 18-6-6 6-6" />,
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    moon: <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.6 9a2.5 2.5 0 1 1 4.7 1.1c-.9 1.1-2.3 1.3-2.3 3" /><path d="M12 17h.01" /></>,
    chevron: <path d="M5 8.5 12 16l7-7.5Z" fill="currentColor" stroke="none" />,
    maximize: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3" /></>,
    minimize: <><path d="M8 3v5H3m13-5v5h5M3 16h5v5m8 0v-5h5" /></>,
  }[name];

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths}
    </svg>
  );
}

interface NodeRowProps {
  row: VisibleNode;
  hasChildren: boolean;
  collapsed: boolean;
  previousId?: string;
  nextId?: string;
  registerEditor: EditorRef;
  onTextChange: (id: string, text: string) => void;
  onToggleComplete: (id: string) => void;
  onToggleCheckbox: (id: string) => void;
  onZoom: (id: string) => void;
  onToggleCollapse: (id: string) => void;
  onIndent: (id: string) => void;
  onOutdent: (id: string) => void;
  onCreateSibling: (id: string, beforeText: string, afterText: string) => void;
  onRemove: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDragOver: (id: string, position: DropPosition) => void;
  onClearDropTarget: () => void;
  onDrop: (id: string, position: DropPosition) => void;
  canDrop: boolean;
  dropPosition?: DropPosition;
  isDragging: boolean;
}

function NodeRow({
  row,
  hasChildren: containsChildren,
  collapsed,
  previousId,
  nextId,
  registerEditor,
  onTextChange,
  onToggleComplete,
  onToggleCheckbox,
  onZoom,
  onToggleCollapse,
  onIndent,
  onOutdent,
  onCreateSibling,
  onRemove,
  onDuplicate,
  onDragStart,
  onDragEnd,
  onDragOver,
  onClearDropTarget,
  onDrop,
  canDrop,
  dropPosition,
  isDragging,
}: NodeRowProps) {
  const { node, level } = row;
  const [menuOpen, setMenuOpen] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = useCallback(() => {
    const textarea = textRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.max(textarea.scrollHeight, 26)}px`;
  }, []);

  const setTextRef: EditorRef = (id, element) => {
    textRef.current = element;
    registerEditor(id, element);
  };

  const moveFocus = (targetId: string | undefined, atEnd: boolean) => {
    if (!targetId) return;
    window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLTextAreaElement>(
        `[data-node-editor="${CSS.escape(targetId)}"]`,
      );
      if (!target) return;
      target.focus();
      const position = atEnd ? target.value.length : 0;
      target.setSelectionRange(position, position);
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const textarea = event.currentTarget;
    if (event.nativeEvent.isComposing) return;

    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      onToggleComplete(node.id);
      return;
    }
    if (event.key === 'Escape') {
      textarea.blur();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      onCreateSibling(
        node.id,
        textarea.value.slice(0, textarea.selectionStart),
        textarea.value.slice(textarea.selectionEnd),
      );
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) onOutdent(node.id);
      else onIndent(node.id);
      return;
    }
    if (event.key === 'Backspace' && textarea.value.length === 0) {
      event.preventDefault();
      onRemove(node.id);
      moveFocus(previousId ?? nextId, Boolean(previousId));
      return;
    }

    const beforeCursor = textarea.value.slice(0, textarea.selectionStart);
    const afterCursor = textarea.value.slice(textarea.selectionEnd);
    if (event.key === 'ArrowUp' && !beforeCursor.includes('\n')) {
      event.preventDefault();
      moveFocus(previousId, true);
    } else if (event.key === 'ArrowDown' && !afterCursor.includes('\n')) {
      event.preventDefault();
      moveFocus(nextId, false);
    }
  };

  const positionForPointer = (event: DragEvent<HTMLDivElement>): DropPosition => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeY = (event.clientY - bounds.top) / bounds.height;
    if (relativeY < 0.25) return 'before';
    if (relativeY > 0.75) return 'after';
    return 'inside';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!canDrop) return;
    event.preventDefault();
    const position = positionForPointer(event);
    event.dataTransfer.dropEffect = 'move';
    onDragOver(node.id, position);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!canDrop) return;
    onDrop(node.id, positionForPointer(event));
  };

  const startDragging = (event: DragEvent<HTMLButtonElement>) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', node.id);
    onDragStart(node.id);
  };

  const finishDragging = () => onDragEnd();

  return (
    <div
      className={[
        'outline-row',
        node.completed ? 'is-completed' : '',
        isDragging ? 'is-dragging' : '',
        dropPosition ? `drop-${dropPosition}` : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--node-level': level } as CSSProperties}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onClearDropTarget();
        }
      }}
    >
      {containsChildren ? (
        <button
          className={`disclosure-button ${collapsed ? 'is-collapsed' : ''}`}
          type="button"
          aria-label={collapsed ? 'Expand children' : 'Collapse children'}
          aria-expanded={!collapsed}
          onClick={() => onToggleCollapse(node.id)}
        >
          <AppIcon name="chevron" size={16} />
        </button>
      ) : (
        <span className="disclosure-spacer" aria-hidden="true" />
      )}
      <button
        className="node-bullet"
        draggable
        type="button"
        aria-label={`Zoom into ${node.text || 'empty item'}`}
        title="Zoom into this item"
        onClick={() => onZoom(node.id)}
        onDragStart={startDragging}
        onDragEnd={finishDragging}
      >
        <span aria-hidden="true" />
      </button>
      {node.checkboxEnabled && (
        <button
          className={`completion-box ${node.completed ? 'checked' : ''}`}
          type="button"
          aria-label={node.completed ? 'Mark incomplete' : 'Mark complete'}
          aria-pressed={node.completed}
          onClick={() => onToggleComplete(node.id)}
        >
          {node.completed ? '✓' : ''}
        </button>
      )}
      <textarea
        ref={(element) => setTextRef(node.id, element)}
        data-node-editor={node.id}
        className="node-text"
        aria-label={`Outline item${node.text ? `: ${node.text}` : ''}`}
        value={node.text}
        rows={1}
        spellCheck
        onChange={(event) => {
          onTextChange(node.id, event.target.value);
          resizeTextarea();
        }}
        onInput={resizeTextarea}
        onKeyDown={handleKeyDown}
      />
      <button
        className="drag-grip"
        draggable
        type="button"
        aria-label={`Drag ${node.text || 'empty item'}`}
        title="Drag to reorganize"
        onDragStart={startDragging}
        onDragEnd={finishDragging}
      >
        <span aria-hidden="true">⠿</span>
      </button>
      <div className="node-actions">
        <button
          className="row-menu-trigger"
          type="button"
          aria-label="Item actions"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true">···</span>
        </button>
        {menuOpen && (
          <div className="row-menu">
            <button type="button" onClick={() => onZoom(node.id)}>
              Zoom into item
            </button>
            <button
              type="button"
              onClick={() => {
                onToggleCheckbox(node.id);
                setMenuOpen(false);
              }}
            >
              {node.checkboxEnabled ? 'Hide completion checkbox' : 'Show completion checkbox'}
            </button>
            <button type="button" onClick={() => onDuplicate(node.id)}>
              Duplicate branch
            </button>
            <button
              className="danger-action"
              type="button"
              onClick={() => onRemove(node.id)}
            >
              Delete branch
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface PendingImport {
  label: string;
  nodes: OutlineNode[];
}

function highlightText(text: string, query: string) {
  const start = text.toLocaleLowerCase().indexOf(query.trim().toLocaleLowerCase());
  if (start < 0 || !query.trim()) return text;
  const end = start + query.trim().length;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

function SearchBranch({
  branch,
  depth,
  query,
  onNavigate,
}: {
  branch: SearchTreeNode;
  depth: number;
  query: string;
  onNavigate: (node: OutlineNode) => void;
}) {
  return (
    <div className="search-branch">
      <button
        className={`search-result ${branch.matched ? 'is-match' : 'is-context'}`}
        type="button"
        style={{ '--search-level': depth } as CSSProperties}
        onClick={() => onNavigate(branch.node)}
      >
        <span className="search-disclosure" aria-hidden="true" />
        <span className="search-result-dot" aria-hidden="true" />
        <span>{branch.matched ? highlightText(branch.node.text, query) : branch.node.text}</span>
      </button>
      {branch.children.map((child) => (
        <SearchBranch
          key={child.node.id}
          branch={child}
          depth={depth + 1}
          query={query}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
}

function App() {
  const {
    workspace,
    loadVersion,
    fileName,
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
    dismissMessage,
  } = useWorkspace();
  const [zoomId, setZoomId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOrigin, setSearchOrigin] = useState<string | null | undefined>(
    undefined,
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('outline-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importError, setImportError] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: DropPosition;
  } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const zoomTitleInput = useRef<HTMLInputElement>(null);
  const editors = useRef(new Map<string, HTMLTextAreaElement>());

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, []);

  useEffect(() => {
    setZoomId(null);
    setCollapsed(new Set());
  }, [loadVersion]);

  const visibleRows = useMemo(
    () => getVisibleNodes(workspace.nodes, collapsed, zoomId),
    [collapsed, workspace.nodes, zoomId],
  );
  const searchTree = useMemo(
    () => buildSearchTree(workspace.nodes, searchQuery),
    [searchQuery, workspace.nodes],
  );
  const zoomNode = workspace.nodes.find((node) => node.id === zoomId) ?? null;
  const breadcrumbNodes = zoomNode
    ? [...ancestorsOf(workspace.nodes, zoomNode.id), zoomNode]
    : [];
  const visibleParent = zoomNode?.id ?? null;

  const registerEditor: EditorRef = (id, element) => {
    if (element) editors.current.set(id, element);
    else editors.current.delete(id);
  };

  const focusEditor = useCallback(
    (id: string, atEnd = false) => {
      window.requestAnimationFrame(() => {
        const editor = editors.current.get(id);
        if (!editor) return;
        editor.focus();
        const position = atEnd ? editor.value.length : 0;
        editor.setSelectionRange(position, position);
      });
    },
    [],
  );

  const changeNodeText = useCallback(
    (id: string, text: string) => {
      updateWorkspace((current) => ({
        ...current,
        nodes: updateNode(current.nodes, id, { text }),
      }));
    },
    [updateWorkspace],
  );

  const addSibling = useCallback(
    (id: string, beforeText: string, afterText: string) => {
      const newId = createId();
      updateWorkspace((current) => {
        const nodes = updateNode(current.nodes, id, { text: beforeText });
        const result = addSiblingAfter(nodes, id, afterText, newId);
        return { ...current, nodes: result.nodes };
      });
      focusEditor(newId);
    },
    [focusEditor, updateWorkspace],
  );

  const addNewNode = useCallback(
    (parentId: string | null) => {
      const newId = createId();
      updateWorkspace((current) => {
        const index = childrenOf(current.nodes, parentId).length;
        const next = insertNode(current.nodes, parentId, index, '', newId);
        return { ...current, nodes: next };
      });
      focusEditor(newId);
    },
    [focusEditor, updateWorkspace],
  );

  const toggleCompletion = (id: string) => {
    updateWorkspace((current) => {
      const node = current.nodes.find((item) => item.id === id);
      if (!node) return current;
      return {
        ...current,
        nodes: updateNode(current.nodes, id, { completed: !node.completed }),
      };
    });
  };

  const toggleCheckbox = (id: string) => {
    updateWorkspace((current) => {
      const node = current.nodes.find((item) => item.id === id);
      if (!node) return current;
      return {
        ...current,
        nodes: updateNode(current.nodes, id, {
          checkboxEnabled: !node.checkboxEnabled,
        }),
      };
    });
  };

  const toggleCollapsed = (id: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const removeNode = (id: string) => {
    const removed = new Set([
      id,
      ...descendantsOf(workspace.nodes, id).map((node) => node.id),
    ]);
    updateWorkspace((current) => ({
      ...current,
      nodes: removeSubtree(current.nodes, id),
    }));
    if (zoomId && removed.has(zoomId)) setZoomId(null);
    setCollapsed((current) => new Set([...current].filter((item) => !removed.has(item))));
  };

  const duplicateNode = (id: string) => {
    const source = workspace.nodes.find((node) => node.id === id);
    if (!source) return;
    const subtree = [
      source,
      ...descendantsOf(workspace.nodes, id),
    ];
    const replacementIds = new Map(
      subtree.map((node) => [node.id, createId()]),
    );
    const duplicateId = replacementIds.get(id);
    updateWorkspace((current) => {
      const result = duplicateSubtree(current.nodes, id, replacementIds);
      return { ...current, nodes: result.nodes };
    });
    if (duplicateId) focusEditor(duplicateId);
  };

  const moveItem = (sourceId: string, targetId: string, position: DropPosition) => {
    updateWorkspace((current) => ({
      ...current,
      nodes: moveNode(current.nodes, sourceId, targetId, position),
    }));
    setDraggedId(null);
    setDropTarget(null);
  };

  const canDropOn = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return false;
    return !descendantsOf(workspace.nodes, draggedId).some(
      (node) => node.id === targetId,
    );
  };

  const startSearch = () => {
    setSearchOrigin(zoomId);
    setSearchOpen(true);
    setSearchQuery('');
    window.setTimeout(() => searchInput.current?.focus(), 0);
  };

  const closeSearch = (restoreView: boolean) => {
    if (restoreView && searchOrigin !== undefined) setZoomId(searchOrigin);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchOrigin(undefined);
  };

  const navigateToSearchResult = (node: OutlineNode) => {
    setZoomId(node.id);
    setCollapsed((current) => {
      const next = new Set(current);
      for (const ancestor of ancestorsOf(workspace.nodes, node.id)) {
        next.delete(ancestor.id);
      }
      next.delete(node.id);
      return next;
    });
    closeSearch(false);
    window.requestAnimationFrame(() => {
      const input = zoomTitleInput.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    });
  };

  const onImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const content = await file.text();
      const extension = file.name.split('.').pop()?.toLowerCase();
      let nodes: OutlineNode[];
      let label = file.name.replace(/\.[^.]+$/, '');

      if (extension === 'md' || extension === 'markdown') {
        nodes = parseMarkdownOutline(content);
      } else if (extension === 'opml') {
        nodes = parseOpmlOutline(content);
      } else if (extension === 'json') {
        const imported = validateWorkspace(JSON.parse(content));
        nodes = imported.nodes;
        label = imported.title;
      } else {
        throw new Error('Choose a Markdown, OPML, or JSON workspace file.');
      }

      if (nodes.length === 0) {
        throw new Error('No outline items were found in this file.');
      }
      setPendingImport({ label: label || 'Imported outline', nodes });
      setImportError('');
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : 'The selected file could not be imported.',
      );
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    const branchId = createId();
    const newIds = new Map(
      pendingImport.nodes.map((node) => [node.id, createId()]),
    );
    const rootOrder = childrenOf(workspace.nodes, null).length;
    const importedNodes = pendingImport.nodes.map((node) => ({
      ...node,
      id: newIds.get(node.id)!,
      parentId: node.parentId ? newIds.get(node.parentId)! : branchId,
    }));

    updateWorkspace((current) => ({
      ...current,
      nodes: [
        ...current.nodes,
        {
          id: branchId,
          parentId: null,
          order: rootOrder,
          text: pendingImport.label,
          completed: false,
          checkboxEnabled: false,
        },
        ...importedNodes,
      ],
    }));
    setPendingImport(null);
    setZoomId(null);
    setImportError('');
  };

  const exportFile = (name: string, content: string, type: string) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportWorkspace = (format: 'json' | 'markdown' | 'opml') => {
    const safeTitle =
      workspace.title.replace(/[<>:"/\\|?*]/g, '').trim() || 'workspace';
    if (format === 'json') {
      exportFile(
        `${safeTitle}.json`,
        `${JSON.stringify(workspace, null, 2)}\n`,
        'application/json',
      );
    } else if (format === 'markdown') {
      exportFile(
        `${safeTitle}.md`,
        workspaceToMarkdown(workspace),
        'text/markdown',
      );
    } else {
      exportFile(
        `${safeTitle}.opml`,
        workspaceToOpml(workspace),
        'text/x-opml',
      );
    }
  };

  const saveCurrentChanges = () => {
    if (fileName) {
      void saveWorkspace();
    } else if (supportsFileSystemAccess()) {
      void saveWorkspaceAs();
    } else {
      exportWorkspace('json');
      markLocalWorkspaceSaved();
    }
  };

  const createWorkspace = async () => {
    if (!supportsFileSystemAccess()) {
      const hasData = workspace.nodes.length > 0;
      if (
        hasData &&
        !window.confirm(
          'Start a blank workspace? Export the current outline first if you need to keep it.',
        )
      ) {
        return;
      }
      updateWorkspace(() => ({
        schemaVersion: 1,
        title: 'My Workspace',
        nodes: [],
      }));
      setZoomId(null);
      return;
    }

    await createFileWorkspace('My Workspace');
    setZoomId(null);
  };

  const changeTitle = (title: string) => {
    updateWorkspace((current) => ({ ...current, title }));
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      setImportError(
        error instanceof Error
          ? `Fullscreen mode could not be changed: ${error.message}`
          : 'Fullscreen mode could not be changed.',
      );
    }
  };

  const saveLabel =
    saveMode === 'manual' &&
    dirty &&
    saveState !== 'saving' &&
    saveState !== 'error' &&
    saveState !== 'disconnected'
    ? 'Unsaved changes'
    : {
        local: 'Local only',
        saved: 'Saved',
        saving: 'Saving…',
        disconnected: 'Reconnect to save',
        error: 'Save error',
      }[saveState];

  if (!ready) {
    return (
      <main className="loading-screen" aria-label="Loading workspace">
        <span className="loading-dot" />
        <span>Opening workspace…</span>
      </main>
    );
  }

  return (
    <div className={`app-shell theme-${theme}`}>
      <div className="app-window">
        <header className="topbar">
          <button
            className="icon-button menu-button"
            type="button"
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <AppIcon name="menu" size={18} />
          </button>
          <button
            className="icon-button back-button"
            type="button"
            aria-label="Go to parent"
            disabled={!zoomNode}
            onClick={() =>
              setZoomId(
                zoomNode?.parentId ??
                  (zoomNode ? null : null),
              )
            }
          >
            <AppIcon name="back" size={20} />
          </button>
          <nav className="breadcrumbs" aria-label="Breadcrumbs">
            <button
              className="breadcrumb-home"
              type="button"
              aria-label="Home"
              onClick={() => setZoomId(null)}
            >
              <AppIcon name="home" size={23} />
            </button>
            {breadcrumbNodes.map((node) => (
              <span className="breadcrumb-item" key={node.id}>
                <span className="breadcrumb-separator" aria-hidden="true">›</span>
                <button type="button" onClick={() => setZoomId(node.id)}>
                  {node.text || 'Untitled item'}
                </button>
              </span>
            ))}
          </nav>
          <div className="topbar-actions">
            {searchOpen ? (
              <div className="search-control">
                <AppIcon name="search" size={17} />
                <input
                  ref={searchInput}
                  value={searchQuery}
                  placeholder="Search"
                  aria-label="Search all items"
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') closeSearch(true);
                  }}
                />
                <button
                  className="close-search"
                  type="button"
                  aria-label={searchQuery ? 'Clear search' : 'Close search'}
                  onClick={() => {
                    if (searchQuery) {
                      setSearchQuery('');
                      if (searchOrigin !== undefined) setZoomId(searchOrigin);
                    } else {
                      closeSearch(true);
                    }
                  }}
                >
                  ×
                </button>
              </div>
            ) : (
              <button
                className="search-trigger"
                type="button"
                aria-label="Search all items"
                title="Search"
                onClick={startSearch}
              >
                <AppIcon name="search" size={17} />
                <span>Search</span>
              </button>
            )}
            <button
              className="icon-button"
              type="button"
              aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
              title={fullscreen ? 'Exit full screen' : 'Full screen'}
              onClick={() => void toggleFullscreen()}
            >
              <AppIcon name={fullscreen ? 'minimize' : 'maximize'} size={17} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label={theme === 'light' ? 'Use dark theme' : 'Use light theme'}
              title={theme === 'light' ? 'Dark theme' : 'Light theme'}
              onClick={() => {
                const next = theme === 'light' ? 'dark' : 'light';
                setTheme(next);
                try {
                  localStorage.setItem('outline-theme', next);
                } catch {
                  setImportError('Theme preference could not be stored in this browser.');
                }
              }}
            >
              <AppIcon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts"
              onClick={() => setHelpOpen(true)}
            >
              <AppIcon name="help" size={17} />
            </button>
            <span className={`save-indicator status-${saveState}`} title={fileName ?? ''}>
              <span className="save-dot" />
              <span>{saveLabel}</span>
            </span>
          </div>
        </header>

        {sidebarOpen && (
          <aside className="sidebar">
            <div className="sidebar-heading">
              <span className="sidebar-mark">O</span>
              <span>Outline</span>
            </div>
            <button
              className={`sidebar-link ${zoomId === null ? 'active' : ''}`}
              type="button"
              onClick={() => {
                setZoomId(null);
                setSidebarOpen(false);
              }}
            >
              <span className="sidebar-icon">⌂</span>
              <span>All items</span>
            </button>
            <div className="sidebar-section-label">Workspace</div>
            <input
              className="sidebar-workspace-name"
              aria-label="Workspace title"
              value={workspace.title}
              onChange={(event) => changeTitle(event.target.value)}
              onBlur={(event) => {
                if (!event.target.value.trim()) changeTitle('My Workspace');
              }}
            />
            <div className="sidebar-roots">
              {childrenOf(workspace.nodes, null).map((node) => (
                <button
                  className={`sidebar-link root-link ${zoomId === node.id ? 'active' : ''}`}
                  key={node.id}
                  type="button"
                  onClick={() => {
                    setZoomId(node.id);
                    setSidebarOpen(false);
                  }}
                >
                  <span className="sidebar-icon">•</span>
                  <span>{node.text || 'Untitled item'}</span>
                </button>
              ))}
            </div>
            <div className="sidebar-bottom">
              {fileName && <span className="sidebar-file-name">{fileName}</span>}
              <button type="button" onClick={() => void openWorkspace()}>
                Open workspace…
              </button>
              <button type="button" onClick={() => void createWorkspace()}>
                New workspace…
              </button>
            </div>
          </aside>
        )}

        <div className="workspace-toolbar">
          <div className="toolbar-file-actions">
            <button type="button" onClick={() => void openWorkspace()}>
              Open
            </button>
            <button type="button" onClick={() => void createWorkspace()}>
              New
            </button>
            <button type="button" onClick={() => importInput.current?.click()}>
              Import
            </button>
            <div className="export-menu">
              <button type="button" onClick={() => exportWorkspace('json')}>
                Export
              </button>
              <div className="export-options">
                <button type="button" onClick={() => exportWorkspace('json')}>Workspace JSON</button>
                <button type="button" onClick={() => exportWorkspace('markdown')}>Markdown</button>
                <button type="button" onClick={() => exportWorkspace('opml')}>OPML</button>
              </div>
            </div>
          </div>
          <div className="toolbar-utility-actions">
            <label className="save-mode-control">
              <span>Save:</span>
              <select
                aria-label="Save mode"
                value={saveMode}
                onChange={(event) =>
                  setSaveMode(event.target.value === 'manual' ? 'manual' : 'automatic')
                }
              >
                <option value="automatic">Automatic</option>
                <option value="manual">Manual</option>
              </select>
            </label>
            {saveMode === 'manual' && (
              <button
                className="manual-save-button"
                type="button"
                disabled={Boolean(fileName) && !dirty}
                onClick={saveCurrentChanges}
              >
                {fileName
                  ? 'Save'
                  : supportsFileSystemAccess()
                    ? 'Save as…'
                    : 'Save JSON'}
              </button>
            )}
            {fileName && saveState === 'disconnected' && (
              <button type="button" onClick={() => void reconnect()}>Reconnect</button>
            )}
          </div>
        </div>

        <input
          ref={importInput}
          className="visually-hidden"
          type="file"
          accept=".md,.markdown,.opml,.json"
          aria-hidden="true"
          tabIndex={-1}
          onChange={onImportFile}
        />

        <main
          className={`workspace-content ${zoomNode ? 'is-zoomed' : ''} ${searchOpen ? 'searching' : ''}`}
        >
          {zoomNode && (
            <div className="workspace-heading">
              <input
                ref={zoomTitleInput}
                className="workspace-title zoom-title"
                aria-label="Zoomed item title"
                value={zoomNode.text}
                onChange={(event) => changeNodeText(zoomNode.id, event.target.value)}
              />
            </div>
          )}

          {message && (
            <div className={`notice ${saveState === 'error' ? 'notice-error' : ''}`} role="status">
              <span>{message}</span>
              {fileName && saveState !== 'saved' && (
                <button type="button" onClick={() => void reconnect()}>Reconnect</button>
              )}
              <button
                className="notice-dismiss"
                type="button"
                aria-label="Dismiss message"
                onClick={dismissMessage}
              >
                ×
              </button>
            </div>
          )}

          {importError && (
            <div className="notice notice-error" role="alert">
              <span>{importError}</span>
              <button className="notice-dismiss" type="button" onClick={() => setImportError('')}>
                ×
              </button>
            </div>
          )}

          {searchOpen ? (
            <section className="search-panel" aria-label="Search results">
              {searchQuery.trim() && searchTree.length === 0 ? (
                <div className="empty-search">No matching items.</div>
              ) : (
                <div className="search-results">
                  {searchTree.map((branch) => (
                    <SearchBranch
                      key={branch.node.id}
                      branch={branch}
                      depth={0}
                      query={searchQuery}
                      onNavigate={navigateToSearchResult}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="outline-list" aria-label="Outline">
              {visibleRows.length === 0 ? (
                <div className="empty-outline">
                  <button
                    className="add-node-button"
                    type="button"
                    aria-label="Add item"
                    onClick={() => addNewNode(visibleParent)}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                </div>
              ) : (
                visibleRows.map((row, index) => {
                  const nodeCanDrop = canDropOn(row.node.id);
                  return (
                    <NodeRow
                      key={row.node.id}
                      row={row}
                      hasChildren={hasChildren(workspace.nodes, row.node.id)}
                      collapsed={collapsed.has(row.node.id)}
                      previousId={visibleRows[index - 1]?.node.id}
                      nextId={visibleRows[index + 1]?.node.id}
                      registerEditor={registerEditor}
                      onTextChange={changeNodeText}
                      onToggleComplete={toggleCompletion}
                      onToggleCheckbox={toggleCheckbox}
                      onZoom={setZoomId}
                      onToggleCollapse={toggleCollapsed}
                      onIndent={(id) =>
                        updateWorkspace((current) => ({
                          ...current,
                          nodes: indentNode(current.nodes, id),
                        }))
                      }
                      onOutdent={(id) =>
                        updateWorkspace((current) => ({
                          ...current,
                          nodes: outdentNode(current.nodes, id),
                        }))
                      }
                      onCreateSibling={addSibling}
                      onRemove={removeNode}
                      onDuplicate={duplicateNode}
                      onDragStart={setDraggedId}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDropTarget(null);
                      }}
                      onDragOver={(id, position) => setDropTarget({ id, position })}
                      onClearDropTarget={() => setDropTarget(null)}
                      onDrop={(id, position) => {
                        if (draggedId) moveItem(draggedId, id, position);
                      }}
                      canDrop={nodeCanDrop}
                      dropPosition={
                        dropTarget?.id === row.node.id
                          ? dropTarget.position
                          : undefined
                      }
                      isDragging={draggedId === row.node.id}
                    />
                  );
                })
              )}
              {visibleRows.length > 0 && (
                <button
                  className="add-node-button"
                  type="button"
                  aria-label="Add item"
                  onClick={() => addNewNode(visibleParent)}
                >
                  <span aria-hidden="true">+</span>
                </button>
              )}
            </section>
          )}
        </main>

        {!supportsFileSystemAccess() && (
          <footer className="compatibility-note">
            Direct file saving requires a Chromium-based browser. Use Import and Export in other browsers.
          </footer>
        )}
      </div>

      {pendingImport && (
        <div className="modal-backdrop" role="presentation">
          <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="import-title">
            <div className="dialog-header">
              <div>
                <h2 id="import-title">Import outline</h2>
                <p>{pendingImport.label} · {pendingImport.nodes.length} items</p>
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label="Close preview"
                onClick={() => setPendingImport(null)}
              >
                ×
              </button>
            </div>
            <div className="import-preview">
              {pendingImport.nodes.slice(0, 9).map((node) => {
                const depth = ancestorsOf(pendingImport.nodes, node.id).length;
                return (
                  <div
                    className="preview-node"
                    key={node.id}
                    style={{ paddingLeft: `${depth * 18 + 10}px` }}
                  >
                    <span className="search-result-dot" />
                    {node.text || 'Untitled item'}
                  </div>
                );
              })}
              {pendingImport.nodes.length > 9 && (
                <div className="preview-more">
                  and {pendingImport.nodes.length - 9} more items
                </div>
              )}
            </div>
            <p className="dialog-help">
              The imported outline will be added as a new top-level branch. Existing items will stay unchanged.
            </p>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" onClick={() => setPendingImport(null)}>
                Cancel
              </button>
              <button className="primary-button" type="button" onClick={confirmImport}>
                Import branch
              </button>
            </div>
          </section>
        </div>
      )}

      {helpOpen && (
        <div className="modal-backdrop" role="presentation">
          <section className="dialog-card shortcuts-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
            <div className="dialog-header">
              <div>
                <h2 id="shortcuts-title">Keyboard shortcuts</h2>
                <p>Keep your hands on the outline.</p>
              </div>
              <button className="icon-button" type="button" aria-label="Close" onClick={() => setHelpOpen(false)}>
                ×
              </button>
            </div>
            <dl className="shortcut-list">
              <div><dt>Enter</dt><dd>Split text and create a sibling below</dd></div>
              <div><dt>Tab</dt><dd>Indent under the previous item</dd></div>
              <div><dt>Shift + Tab</dt><dd>Move one level out</dd></div>
              <div><dt>⌘ / Ctrl + Enter</dt><dd>Toggle completion</dd></div>
              <div><dt>Backspace</dt><dd>Remove an empty item</dd></div>
              <div><dt>Escape</dt><dd>Finish editing</dd></div>
            </dl>
            <div className="dialog-actions">
              <button className="primary-button" type="button" onClick={() => setHelpOpen(false)}>Done</button>
            </div>
          </section>
        </div>
      )}

    </div>
  );
}

export default App;
