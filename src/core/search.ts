import { ancestorsOf } from './tree';
import type { OutlineNode } from './types';

export interface SearchTreeNode {
  node: OutlineNode;
  matched: boolean;
  children: SearchTreeNode[];
}

export function buildSearchTree(
  nodes: OutlineNode[],
  query: string,
): SearchTreeNode[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [];

  const roots: SearchTreeNode[] = [];
  const byId = new Map<string, SearchTreeNode>();
  const ordered = [...nodes].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );

  for (const node of ordered) {
    if (!node.text.toLocaleLowerCase().includes(normalized)) continue;
    const path = [...ancestorsOf(nodes, node.id), node];
    let branch: SearchTreeNode | undefined;

    for (const pathNode of path) {
      const current =
        byId.get(pathNode.id) ??
        ({
          node: pathNode,
          matched: false,
          children: [],
        } satisfies SearchTreeNode);
      if (!byId.has(pathNode.id)) {
        byId.set(pathNode.id, current);
        if (branch) branch.children.push(current);
        else roots.push(current);
      }
      branch = current;
    }

    const match = byId.get(node.id);
    if (match) match.matched = true;
  }

  const sortTree = (branch: SearchTreeNode): void => {
    branch.children.sort(
      (a, b) =>
        a.node.order - b.node.order || a.node.id.localeCompare(b.node.id),
    );
    branch.children.forEach(sortTree);
  };
  roots.forEach(sortTree);
  return roots;
}
