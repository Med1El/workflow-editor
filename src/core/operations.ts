import { childrenOf, descendantsOf } from './tree';
import { createId, type OutlineNode } from './types';

function reindex(
  nodes: OutlineNode[],
  parentId: string | null,
  orderedIds: string[],
): OutlineNode[] {
  const orderById = new Map(orderedIds.map((id, order) => [id, order]));
  return nodes.map((node) =>
    node.parentId === parentId && orderById.has(node.id)
      ? { ...node, order: orderById.get(node.id)! }
      : node,
  );
}

export function insertNode(
  nodes: OutlineNode[],
  parentId: string | null,
  index: number,
  text = '',
  id = createId(),
): OutlineNode[] {
  const siblings = childrenOf(nodes, parentId);
  const orderedIds = siblings.map((node) => node.id);
  orderedIds.splice(Math.max(0, Math.min(index, orderedIds.length)), 0, id);

  const next = [
    ...nodes,
    {
      id,
      parentId,
      order: 0,
      text,
      completed: false,
      checkboxEnabled: false,
    },
  ];
  return reindex(next, parentId, orderedIds);
}

export function addSiblingAfter(
  nodes: OutlineNode[],
  nodeId: string,
  text = '',
  newId = createId(),
): { nodes: OutlineNode[]; id: string } {
  const node = nodes.find((item) => item.id === nodeId);
  if (!node) return { nodes, id: '' };
  const siblings = childrenOf(nodes, node.parentId);
  const index = siblings.findIndex((item) => item.id === nodeId);
  const next = insertNode(nodes, node.parentId, index + 1, text, newId);
  return { nodes: next, id: newId };
}

export function updateNode(
  nodes: OutlineNode[],
  nodeId: string,
  patch: Partial<
    Pick<OutlineNode, 'text' | 'completed' | 'checkboxEnabled'>
  >,
): OutlineNode[] {
  return nodes.map((node) =>
    node.id === nodeId ? { ...node, ...patch } : node,
  );
}

export function removeSubtree(
  nodes: OutlineNode[],
  nodeId: string,
): OutlineNode[] {
  const removeIds = new Set([
    nodeId,
    ...descendantsOf(nodes, nodeId).map((node) => node.id),
  ]);
  const node = nodes.find((item) => item.id === nodeId);
  if (!node) return nodes;
  const remaining = nodes.filter((item) => !removeIds.has(item.id));
  return reindex(
    remaining,
    node.parentId,
    childrenOf(remaining, node.parentId).map((item) => item.id),
  );
}

export function moveNode(
  nodes: OutlineNode[],
  nodeId: string,
  targetId: string,
  position: 'before' | 'after' | 'inside',
): OutlineNode[] {
  const moving = nodes.find((node) => node.id === nodeId);
  const target = nodes.find((node) => node.id === targetId);
  if (!moving || !target || nodeId === targetId) return nodes;

  const forbidden = new Set([
    nodeId,
    ...descendantsOf(nodes, nodeId).map((node) => node.id),
  ]);
  if (forbidden.has(targetId)) return nodes;

  const nextParentId = position === 'inside' ? targetId : target.parentId;
  const remaining = nodes.filter((node) => node.id !== nodeId);
  const destination = childrenOf(remaining, nextParentId);
  let index = destination.length;

  if (position !== 'inside') {
    const targetIndex = destination.findIndex((node) => node.id === targetId);
    if (targetIndex < 0) return nodes;
    index = targetIndex + (position === 'after' ? 1 : 0);
  }

  const orderedIds = destination.map((node) => node.id);
  orderedIds.splice(index, 0, moving.id);
  const moved = [...remaining, { ...moving, parentId: nextParentId }];

  const oldParentIds = childrenOf(moved, moving.parentId).map(
    (node) => node.id,
  );
  return reindex(
    reindex(moved, moving.parentId, oldParentIds),
    nextParentId,
    orderedIds,
  );
}

export function indentNode(nodes: OutlineNode[], nodeId: string): OutlineNode[] {
  const node = nodes.find((item) => item.id === nodeId);
  if (!node) return nodes;
  const siblings = childrenOf(nodes, node.parentId);
  const index = siblings.findIndex((item) => item.id === nodeId);
  const previous = siblings[index - 1];
  return previous ? moveNode(nodes, nodeId, previous.id, 'inside') : nodes;
}

export function outdentNode(
  nodes: OutlineNode[],
  nodeId: string,
): OutlineNode[] {
  const node = nodes.find((item) => item.id === nodeId);
  if (!node?.parentId) return nodes;
  const parent = nodes.find((item) => item.id === node.parentId);
  if (!parent) return nodes;
  return moveNode(nodes, nodeId, parent.id, 'after');
}

export function duplicateSubtree(
  nodes: OutlineNode[],
  nodeId: string,
  replacementIds?: ReadonlyMap<string, string>,
): { nodes: OutlineNode[]; id: string } {
  const source = nodes.find((node) => node.id === nodeId);
  if (!source) return { nodes, id: '' };

  const subtree = [source, ...descendantsOf(nodes, nodeId)];
  const idMap = new Map(
    subtree.map((node) => [
      node.id,
      replacementIds?.get(node.id) ?? createId(),
    ]),
  );
  const parent = source.parentId;
  const siblings = childrenOf(nodes, parent);
  const sourceIndex = siblings.findIndex((node) => node.id === nodeId);
  const clones = subtree.map((node) => ({
    ...node,
    id: idMap.get(node.id)!,
    parentId:
      node.id === source.id
        ? parent
        : idMap.get(node.parentId ?? '') ?? parent,
    order: node.order,
  }));
  const next = [...nodes, ...clones];
  const orderedIds = childrenOf(next, parent).map((node) => node.id);
  const cloneId = idMap.get(nodeId)!;
  orderedIds.splice(orderedIds.indexOf(cloneId), 1);
  orderedIds.splice(sourceIndex + 1, 0, cloneId);

  const ordered = reindex(next, parent, orderedIds);
  for (const clone of clones.slice(1)) {
    const childIds = childrenOf(ordered, clone.parentId).map(
      (node) => node.id,
    );
    reindex(ordered, clone.parentId, childIds);
  }
  return { nodes: ordered, id: cloneId };
}
