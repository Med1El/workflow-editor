# Outline

A minimalist, local-first outliner inspired by Workflowy. The workspace is a versioned JSON file stored on the user's device; there is no backend, account system, or cloud sync.

try at: https://med1el.github.io/workflow-editor/

## Run locally

```sh
npm install
npm run dev
```

Open the localhost URL printed by Vite. Choose **New** or **Open** to bind the editor to a JSON workspace file. Select **Automatic** to save changes after a short debounce, or **Manual** to save only when you click **Save**. If no file is open, Manual offers **Save as…** (or a JSON download in browsers without File System Access). The browser warns before closing the tab when changes are still unsaved.

## Deploy to GitHub Pages

1. Push the repository to GitHub.
2. In **Settings → Pages**, select **GitHub Actions** as the build and deployment source.
3. Push to `main` or run the **Deploy to GitHub Pages** workflow manually.

Vite derives the Pages base path from `GITHUB_REPOSITORY`, so project pages are served below the repository name.

## Browser and storage support

The File System Access API is currently available in Chromium-based browsers on secure origins (HTTPS or localhost). In those browsers, workspace JSON handles are remembered in IndexedDB and the app can reopen the selected file after permission is granted again.

Firefox and Safari can still edit an in-memory workspace and import/export JSON, Markdown, and OPML files, but do not get direct file autosaving. A browser without IndexedDB or File System Access API support cannot persist the workspace file handle; Manual save downloads a JSON copy instead.

The editor validates loaded workspaces before use, reports corrupted files without replacing them, serializes writes to prevent stale saves, and checks a file fingerprint before overwriting it to detect external changes. If a save fails, the current in-memory outline remains available for export.

## Included interactions

- Inline editing, sibling creation, indentation, outdenting, completion, deletion, and branch duplication.
- Expand/collapse, zoom breadcrumbs, global hierarchical search, and visual before/after/inside drag-and-drop.
- Markdown and OPML import previews; JSON, Markdown, and OPML exports.
- Light and dark themes, responsive layout, and keyboard navigation.

Deleting an item removes its complete descendant branch. Moving an item preserves its node ID.
