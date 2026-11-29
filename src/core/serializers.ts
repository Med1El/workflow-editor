import { childrenOf } from './tree';
import { createId, type OutlineNode } from './types';
import type { Workspace } from './types';

export function parseMarkdownOutline(markdown: string): OutlineNode[] {
  const nodes: OutlineNode[] = [];
  const stack: Array<{ indent: number; id: string }> = [];
  const orderByParent = new Map<string, number>();
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');

  for (const line of lines) {
    const match = line.match(/^([ \t]*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)$/);
    if (!match) continue;

    const indent = match[1].replace(/\t/g, '  ').length;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const parentId = stack[stack.length - 1]?.id ?? null;
    const parentKey = parentId ?? '__root__';
    const order = orderByParent.get(parentKey) ?? 0;
    const completed = match[2]?.toLowerCase() === 'x';
    const node: OutlineNode = {
      id: createId(),
      parentId,
      order,
      text: match[3].trim(),
      completed,
      checkboxEnabled: match[2] !== undefined,
    };
    orderByParent.set(parentKey, order + 1);
    nodes.push(node);
    stack.push({ indent, id: node.id });
  }

  return nodes;
}

export function parseOpmlOutline(xml: string): OutlineNode[] {
  const document = new DOMParser().parseFromString(xml, 'text/xml');
  if (document.querySelector('parsererror')) {
    throw new Error('This OPML file is malformed.');
  }
  const opml = document.querySelector('opml');
  if (!opml) throw new Error('This file does not contain an OPML document.');

  const nodes: OutlineNode[] = [];
  const appendChildren = (parentElement: Element, parentId: string | null) => {
    const outlines = Array.from(parentElement.children).filter(
      (element) => element.tagName.toLowerCase() === 'outline',
    );
    outlines.forEach((element, order) => {
      const text = element.getAttribute('text') ?? element.getAttribute('title') ?? '';
      const node: OutlineNode = {
        id: createId(),
        parentId,
        order,
        text,
        completed: ['true', '1', 'yes'].includes(
          (element.getAttribute('completed') ??
            element.getAttribute('_completed') ??
            '').toLowerCase(),
        ),
        checkboxEnabled:
          element.hasAttribute('completed') ||
          element.hasAttribute('_completed'),
      };
      nodes.push(node);
      appendChildren(element, node.id);
    });
  };

  const body = opml.querySelector('body');
  if (!body) throw new Error('The OPML document has no body.');
  appendChildren(body, null);
  return nodes;
}

function escapeMarkdown(text: string): string {
  return text.replace(/\r?\n/g, ' ');
}

export function workspaceToMarkdown(workspace: Workspace): string {
  const lines: string[] = [];
  const visit = (parentId: string | null, depth: number) => {
    for (const node of childrenOf(workspace.nodes, parentId)) {
      const checkbox = node.completed ? '[x]' : '[ ]';
      lines.push(`${'  '.repeat(depth)}- ${checkbox} ${escapeMarkdown(node.text)}`);
      visit(node.id, depth + 1);
    }
  };
  visit(null, 0);
  return lines.join('\n');
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function workspaceToOpml(workspace: Workspace): string {
  const render = (parentId: string | null, depth: number): string =>
    childrenOf(workspace.nodes, parentId)
      .map((node) => {
        const indent = '  '.repeat(depth);
        const completed = node.completed ? ' _completed="true"' : '';
        const children = render(node.id, depth + 1);
        return children
          ? `${indent}<outline text="${escapeXml(node.text)}"${completed}>\n${children}\n${indent}</outline>`
          : `${indent}<outline text="${escapeXml(node.text)}"${completed} />`;
      })
      .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>${escapeXml(workspace.title)}</title></head>\n  <body>\n${render(null, 2)}\n  </body>\n</opml>`;
}
