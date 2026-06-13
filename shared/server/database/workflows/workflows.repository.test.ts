import 'reflect-metadata';
import {
  WorkflowsRepository,
  type SanitizedNodeData,
} from './workflows.repository';
import type { Nodes } from '../../../both/dto/platforms/update.workflow.dto';

// ─── sanitizeNodeData ────────────────────────────────────────────────────

describe('WorkflowsRepository.sanitizeNodeData', () => {
  it('returns defaults for null input', () => {
    const result = WorkflowsRepository.sanitizeNodeData(null);
    expect(result.identifier).toBe('node');
    expect(result.label).toBe('');
    expect(result.settings).toEqual({});
    expect(result.account).toBeNull();
  });

  it('returns defaults for undefined input', () => {
    const result = WorkflowsRepository.sanitizeNodeData(undefined);
    expect(result.identifier).toBe('node');
    expect(result.label).toBe('');
    expect(result.settings).toEqual({});
    expect(result.account).toBeNull();
  });

  it('returns defaults for empty string input', () => {
    const result = WorkflowsRepository.sanitizeNodeData('');
    expect(result.identifier).toBe('node');
    expect(result.label).toBe('');
    expect(result.settings).toEqual({});
    expect(result.account).toBeNull();
  });

  it('returns defaults for malformed JSON', () => {
    const result = WorkflowsRepository.sanitizeNodeData('{bad json}');
    expect(result.identifier).toBe('node');
    expect(result.label).toBe('');
    expect(result.settings).toEqual({});
    expect(result.account).toBeNull();
  });

  it('returns defaults for JSON array (wrong type)', () => {
    const result = WorkflowsRepository.sanitizeNodeData('[1,2,3]');
    expect(result.identifier).toBe('node');
    expect(result.label).toBe('');
    expect(result.settings).toEqual({});
    expect(result.account).toBeNull();
  });

  it('preserves valid identifier and label', () => {
    const data = JSON.stringify({
      identifier: 'delay',
      label: 'Wait step',
      settings: { hours: 12 },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.identifier).toBe('delay');
    expect(result.label).toBe('Wait step');
    expect(result.settings).toEqual({ hours: 12 });
  });

  it('applies default settings for delay node when settings are empty', () => {
    const data = JSON.stringify({
      identifier: 'delay',
      label: 'Delay',
      settings: {},
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.hours).toBe(24);
  });

  it('applies default settings for delay node when settings are missing', () => {
    const data = JSON.stringify({ identifier: 'delay', label: 'Delay' });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.hours).toBe(24);
  });

  it('preserves custom delay hours', () => {
    const data = JSON.stringify({
      identifier: 'delay',
      settings: { hours: 8 },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.hours).toBe(8);
  });

  it('coerces non-numeric delay hours to default', () => {
    const data = JSON.stringify({
      identifier: 'delay',
      settings: { hours: 'not-a-number' },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.hours).toBe(24);
  });

  it('coerces NaN delay hours to default', () => {
    const data = JSON.stringify({
      identifier: 'delay',
      settings: { hours: NaN },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.hours).toBe(24);
  });

  it('applies default message for linkedin-send-message', () => {
    const data = JSON.stringify({
      identifier: 'linkedin-send-message',
      settings: {},
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.message).toBe('');
  });

  it('preserves existing message for linkedin-send-message', () => {
    const data = JSON.stringify({
      identifier: 'linkedin-send-message',
      settings: { message: 'Hello!' },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.message).toBe('Hello!');
  });

  it('applies default message for x-send-message', () => {
    const data = JSON.stringify({
      identifier: 'x-send-message',
      settings: {},
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.settings.message).toBe('');
  });

  it('normalizes a valid account object', () => {
    const data = JSON.stringify({
      identifier: 'add-account',
      account: {
        id: 'bot-123',
        name: 'TestBot',
        platform: 'linkedin',
        profilePicture: 'https://example.com/pic.jpg',
      },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.account).toEqual({
      id: 'bot-123',
      name: 'TestBot',
      platform: 'linkedin',
      profilePicture: 'https://example.com/pic.jpg',
    });
  });

  it('nulls out account with missing id', () => {
    const data = JSON.stringify({
      identifier: 'add-account',
      account: { name: 'TestBot', platform: 'linkedin' },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.account).toBeNull();
  });

  it('nulls out account with missing platform', () => {
    const data = JSON.stringify({
      identifier: 'add-account',
      account: { id: 'bot-123', name: 'TestBot' },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.account).toBeNull();
  });

  it('nulls out non-object account', () => {
    const data = JSON.stringify({
      identifier: 'add-account',
      account: 'not-an-object',
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.account).toBeNull();
  });

  it('preserves extra fields in the output', () => {
    const data = JSON.stringify({
      identifier: 'custom-node',
      label: 'Custom',
      customField: 'hello',
      settings: { a: 1 },
    });
    const result = WorkflowsRepository.sanitizeNodeData(data);
    expect(result.customField).toBe('hello');
    expect(result.settings).toEqual({ a: 1 });
  });
});

// ─── serializeNodeData ───────────────────────────────────────────────────

describe('WorkflowsRepository.serializeNodeData', () => {
  it('serializes a valid object', () => {
    const result = WorkflowsRepository.serializeNodeData({ a: 1 });
    expect(JSON.parse(result)).toEqual({ a: 1 });
  });

  it('returns {} for null input', () => {
    const result = WorkflowsRepository.serializeNodeData(null);
    expect(result).toBe('{}');
  });

  it('returns {} for undefined input', () => {
    const result = WorkflowsRepository.serializeNodeData(undefined);
    expect(result).toBe('{}');
  });

  it('handles circular references gracefully', () => {
    const obj: any = {};
    obj.self = obj;
    const result = WorkflowsRepository.serializeNodeData(obj);
    expect(result).toBe('{}');
  });
});

// ─── _arrangeNodes ───────────────────────────────────────────────────────

describe('WorkflowsRepository._arrangeNodes', () => {
  // Create a minimal instance just for the pure method
  const repo = Object.create(WorkflowsRepository.prototype);

  const makeNode = (id: string, parent?: string): Nodes =>
    ({
      id,
      type: 'default',
      position: '{}',
      data: {} as any,
      parent: parent || null,
    }) as unknown as Nodes;

  it('returns single root node when there are no children', () => {
    const root = makeNode('root');
    const result = repo._arrangeNodes(root, [root]);
    expect(result).toEqual([root]);
    expect(result).toHaveLength(1);
  });

  it('returns root followed by children in depth-first order', () => {
    const root = makeNode('root');
    const child1 = makeNode('c1', 'root');
    const child2 = makeNode('c2', 'root');
    const nodes = [root, child1, child2];
    const result = repo._arrangeNodes(root, nodes);
    expect(result.map((n: Nodes) => n.id)).toEqual(['root', 'c1', 'c2']);
  });

  it('handles deep nesting correctly (depth-first)', () => {
    const root = makeNode('root');
    const a = makeNode('a', 'root');
    const b = makeNode('b', 'root');
    const a1 = makeNode('a1', 'a');
    const a2 = makeNode('a2', 'a');
    const b1 = makeNode('b1', 'b');
    const nodes = [root, a, b, a1, a2, b1];
    const result = repo._arrangeNodes(root, nodes);
    expect(result.map((n: Nodes) => n.id)).toEqual([
      'root',
      'a',
      'a1',
      'a2',
      'b',
      'b1',
    ]);
  });

  it('does NOT produce duplicates (old bug fix)', () => {
    const root = makeNode('root');
    const child = makeNode('child', 'root');
    const grandchild = makeNode('grandchild', 'child');
    const nodes = [root, child, grandchild];
    const result = repo._arrangeNodes(root, nodes);
    const ids = result.map((n: Nodes) => n.id);
    // Every ID should appear exactly once
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['root', 'child', 'grandchild']);
  });

  it('handles diamond-shaped graph without duplicates', () => {
    // root -> a, root -> b, a -> c, b -> c (c has two parents but
    // we treat parent as a single field, so c.parent = 'a' only)
    const root = makeNode('root');
    const a = makeNode('a', 'root');
    const b = makeNode('b', 'root');
    const c = makeNode('c', 'a'); // c's parent is a, not b
    const nodes = [root, a, b, c];
    const result = repo._arrangeNodes(root, nodes);
    const ids = result.map((n: Nodes) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['root', 'a', 'c', 'b']);
  });

  it('includes every reachable node exactly once', () => {
    const root = makeNode('root');
    const nodes = [root];
    // Create a chain: root -> n1 -> n2 -> ... -> n10
    let parentId = 'root';
    for (let i = 1; i <= 10; i++) {
      const n = makeNode(`n${i}`, parentId);
      nodes.push(n);
      parentId = `n${i}`;
    }
    const result = repo._arrangeNodes(root, nodes);
    expect(result).toHaveLength(11);
    expect(new Set(result.map((n: Nodes) => n.id)).size).toBe(11);
  });
});

// ─── sanitizeNodeData roundtrip ──────────────────────────────────────────

describe('sanitizeNodeData roundtrip with serializeNodeData', () => {
  it('preserves data through serialize → sanitize cycle', () => {
    const original: SanitizedNodeData = {
      identifier: 'delay',
      label: 'Wait 8h',
      settings: { hours: 8 },
      account: null,
    };
    const serialized = WorkflowsRepository.serializeNodeData(original);
    const desanitized = WorkflowsRepository.sanitizeNodeData(serialized);
    expect(desanitized.identifier).toBe('delay');
    expect(desanitized.label).toBe('Wait 8h');
    expect(desanitized.settings.hours).toBe(8);
  });

  it('recovers from double-stringified JSON', () => {
    // Simulate a bug where data was stringified twice before saving
    const inner = JSON.stringify({ identifier: 'delay', settings: { hours: 4 } });
    const double = JSON.stringify(inner);
    const result = WorkflowsRepository.sanitizeNodeData(double);
    // The outer parse yields a string, not an object → falls back to defaults.
    // Since identifier defaults to 'node' (unknown), no type-specific settings apply.
    expect(result.identifier).toBe('node');
    expect(result.settings).toEqual({});
  });
});
