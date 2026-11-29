export interface OutlineNode {
  id: string;
  parentId: string | null;
  order: number;
  text: string;
  completed: boolean;
  checkboxEnabled: boolean;
}

export interface Workspace {
  schemaVersion: 1;
  title: string;
  nodes: OutlineNode[];
}

export interface VisibleNode {
  node: OutlineNode;
  level: number;
}

export function createId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex
    .slice(6, 8)
    .join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
}

export function createWorkspace(title = 'My Workspace'): Workspace {
  return {
    schemaVersion: 1,
    title,
    nodes: [],
  };
}

export function validateWorkspace(value: unknown): Workspace {
  if (!value || typeof value !== 'object') {
    throw new Error('The selected file is not a workspace object.');
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.schemaVersion !== 1) {
    throw new Error(
      `Unsupported workspace schema version: ${String(candidate.schemaVersion)}.`,
    );
  }
  if (typeof candidate.title !== 'string' || !Array.isArray(candidate.nodes)) {
    throw new Error('The workspace is missing its title or node collection.');
  }

  const ids = new Set<string>();
  const siblingOrders = new Map<string, Set<number>>();
  const nodes = candidate.nodes.map((item, index): OutlineNode => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Node ${index + 1} is not a valid object.`);
    }

    const node = item as Record<string, unknown>;
    if (
      typeof node.id !== 'string' ||
      node.id.length === 0 ||
      (node.parentId !== null && typeof node.parentId !== 'string') ||
      !Number.isSafeInteger(node.order) ||
      (node.order as number) < 0 ||
      typeof node.text !== 'string' ||
      typeof node.completed !== 'boolean' ||
      (node.checkboxEnabled !== undefined &&
        typeof node.checkboxEnabled !== 'boolean')
    ) {
      throw new Error(`Node ${index + 1} has invalid fields.`);
    }
    if (ids.has(node.id)) {
      throw new Error(`Duplicate node ID: ${node.id}.`);
    }

    ids.add(node.id);
    const parentKey = node.parentId ?? '__root__';
    const usedOrders = siblingOrders.get(parentKey) ?? new Set<number>();
    if (usedOrders.has(node.order as number)) {
      throw new Error(`Duplicate sibling order under ${parentKey}.`);
    }
    usedOrders.add(node.order as number);
    siblingOrders.set(parentKey, usedOrders);

    return {
      id: node.id,
      parentId: node.parentId as string | null,
      order: node.order as number,
      text: node.text,
      completed: node.completed,
      checkboxEnabled: node.checkboxEnabled === true,
    };
  });

  for (const node of nodes) {
    if (node.parentId !== null && !ids.has(node.parentId)) {
      throw new Error(`Node ${node.id} refers to a missing parent.`);
    }
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const state = new Map<string, 'visiting' | 'visited'>();
  const visit = (id: string): void => {
    const current = state.get(id);
    if (current === 'visiting') {
      throw new Error(`Circular hierarchy detected at node ${id}.`);
    }
    if (current === 'visited') return;

    state.set(id, 'visiting');
    const parentId = byId.get(id)?.parentId;
    if (parentId !== null && parentId !== undefined) visit(parentId);
    state.set(id, 'visited');
  };
  for (const node of nodes) visit(node.id);

  return {
    schemaVersion: 1,
    title: candidate.title || 'Untitled workspace',
    nodes,
  };
}
