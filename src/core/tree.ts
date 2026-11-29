import type { OutlineNode, VisibleNode } from './types';

export function childrenOf(
  nodes: OutlineNode[],
  parentId: string | null,
): OutlineNode[] {
  return nodes
    .filter((node) => node.parentId === parentId)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function ancestorsOf(
  nodes: OutlineNode[],
  nodeId: string,
): OutlineNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const result: OutlineNode[] = [];
  let current = byId.get(nodeId);

  while (current?.parentId) {
    const parent = byId.get(current.parentId);
    if (!parent) break;
    result.unshift(parent);
    current = parent;
  }
  return result;
}

export function descendantsOf(
  nodes: OutlineNode[],
  nodeId: string,
): OutlineNode[] {
  const result: OutlineNode[] = [];
  const stack = [...childrenOf(nodes, nodeId)];
  while (stack.length > 0) {
    const node = stack.shift();
    if (!node) continue;
    result.push(node);
    stack.unshift(...childrenOf(nodes, node.id));
  }
  return result;
}

export function getVisibleNodes(
  nodes: OutlineNode[],
  collapsed: ReadonlySet<string>,
  zoomId: string | null,
): VisibleNode[] {
  const visible: VisibleNode[] = [];
  const visit = (parentId: string | null, level: number): void => {
    for (const node of childrenOf(nodes, parentId)) {
      visible.push({ node, level });
      if (!collapsed.has(node.id)) visit(node.id, level + 1);
    }
  };

  visit(zoomId, 0);
  return visible;
}

export function hasChildren(nodes: OutlineNode[], nodeId: string): boolean {
  return nodes.some((node) => node.parentId === nodeId);
}
