import { Injectable } from '@nestjs/common';
import { PrismaRepository } from '@growchief/shared-backend/database/prisma';
import {
  Nodes,
  UpdateWorkflow,
} from '@growchief/shared-both/dto/platforms/update.workflow.dto';
import { randomUUID } from 'crypto';

/** Default settings per node identifier – keeps frontend & backend in sync */
const NODE_DEFAULTS: Record<string, Record<string, unknown>> = {
  delay: { hours: 24 },
  'linkedin-send-connection-request': { message: '' },
  'linkedin-send-message': { message: '' },
  'linkedin-send-followup-message': { message: '' },
  'x-send-message': { message: '' },
  'x-send-followup-message': { message: '' },
  'add-account': {},
};

/**
 * Parsed representation of a WorkflowNodes.data JSON column.
 * Mirrors what the frontend expects so we can guarantee shape on read.
 */
export interface SanitizedNodeData {
  identifier: string;
  label: string;
  account?: {
    id: string;
    name: string;
    platform: string;
    profilePicture?: string;
  } | null;
  settings: Record<string, unknown>;
  [key: string]: unknown;
}

@Injectable()
export class WorkflowsRepository {
  constructor(
    private _workflows: PrismaRepository<'workflows'>,
    private _workflowNodes: PrismaRepository<'workflowNodes'>,
  ) {}

  // ─── Node data helpers ────────────────────────────────────────────────

  /**
   * Safely parse and migrate a raw node `data` JSON string into a
   * well-shaped object the frontend can render without crashing.
   * Handles:
   *  - null / empty / malformed JSON
   *  - missing identifier, label, settings
   *  - stale or partial account objects
   *  - missing default settings fields per identifier
   */
  static sanitizeNodeData(raw: string | null | undefined): SanitizedNodeData {
    let parsed: Record<string, unknown> = {};
    if (raw) {
      try {
        const v = JSON.parse(raw);
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          parsed = v as Record<string, unknown>;
        }
      } catch {
        // malformed JSON – fall through to defaults
      }
    }

    const identifier =
      typeof parsed.identifier === 'string' ? parsed.identifier : 'node';
    const label = typeof parsed.label === 'string' ? parsed.label : '';

    // Normalize account – only keep if it has at least id + platform
    let account: SanitizedNodeData['account'] = null;
    if (
      parsed.account &&
      typeof parsed.account === 'object' &&
      !Array.isArray(parsed.account)
    ) {
      const a = parsed.account as Record<string, unknown>;
      if (typeof a.id === 'string' && typeof a.platform === 'string') {
        account = {
          id: a.id,
          name: typeof a.name === 'string' ? a.name : '',
          platform: a.platform,
          profilePicture:
            typeof a.profilePicture === 'string'
              ? a.profilePicture
              : undefined,
        };
      }
    }

    // Merge default settings for the identifier with stored settings
    const defaults = NODE_DEFAULTS[identifier] || {};
    const stored =
      parsed.settings &&
      typeof parsed.settings === 'object' &&
      !Array.isArray(parsed.settings)
        ? (parsed.settings as Record<string, unknown>)
        : {};
    const settings = { ...defaults, ...stored };

    // Type-specific coercions to fix stale types
    if (identifier === 'delay') {
      const h = settings.hours;
      if (typeof h !== 'number' || Number.isNaN(h)) {
        settings.hours = Number(h) || 24;
      }
    }

    return {
      ...parsed,
      identifier,
      label,
      account,
      settings,
    };
  }

  /**
   * Serialize a SanitizedNodeData (or any data object) back to a JSON
   * string, ensuring it is always valid JSON.
   */
  static serializeNodeData(data: unknown): string {
    try {
      return JSON.stringify(data ?? {});
    } catch {
      return '{}';
    }
  }

  async getWorkflowAccounts(workflowId: string, organizationId?: string) {
    return this._workflowNodes.model.workflowNodes.findFirst({
      where: {
        ...(organizationId ? { organizationId } : {}),
        workflowId,
        type: 'api',
      },
      select: {
        organizationId: true,
        workflow: true,
        children: true,
      },
    });
  }

  async getWorkflowsByOrganization(organizationId: string) {
    return this._workflows.model.workflows.findMany({
      where: {
        organizationId,
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  getInitialNodes(workflowId: string) {
    return this._workflowNodes.model.workflowNodes.findMany({
      where: {
        workflowId,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async getWorkflowById(id: string, organizationId?: string) {
    const workflow = await this._workflows.model.workflows.findFirst({
      where: {
        id,
        ...(organizationId ? { organizationId } : {}),
        deletedAt: null,
      },
      include: {
        nodes: {
          where: {
            deletedAt: null,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!workflow) return null;

    // Sanitize every node's data field so the frontend always receives
    // a well-shaped object (handles legacy / dirty / partial schema).
    return {
      ...workflow,
      nodes: workflow.nodes.map((node) => ({
        ...node,
        data: JSON.stringify(
          WorkflowsRepository.sanitizeNodeData(node.data),
        ),
      })),
    };
  }

  async createWorkflow(organizationId: string, name: string) {
    return this._workflows.model.workflows.create({
      data: {
        name,
        organizationId,
        active: false,
        nodes: {
          create: {
            organizationId,
            parentId: null,
            type: 'api',
            position: JSON.stringify({ x: 0, y: 0 }),
            data: JSON.stringify({}),
          },
        },
      },
      select: {
        id: true,
        name: true,
        active: true,
        createdAt: true,
        updatedAt: true,
        nodes: true,
      },
    });
  }

  /**
   * Arrange nodes in depth-first order starting from the root node.
   * Each node appears exactly once: [root, child1, grandchild1, ..., child2, ...]
   */
  _arrangeNodes(node: Nodes, nodes: Nodes[]): Nodes[] {
    const children = nodes.filter((n) => n.parent === node.id);
    return [node, ...children.flatMap((n) => this._arrangeNodes(n, nodes))];
  }

  async updateWorkflow(
    id: string,
    organizationId: string,
    data: UpdateWorkflow,
  ) {
    // Find root node (the one without a parent)
    const root = data.nodes.find((p) => !p.parent);
    if (!root) {
      throw new Error('Workflow must have a root node (node without parent)');
    }

    const nodes = this._arrangeNodes(root, data.nodes);

    // Validate no orphan references: every node's parent must exist in the list
    const nodeIds = new Set(nodes.map((n) => n.id));
    for (const node of nodes) {
      if (node.parent && !nodeIds.has(node.parent)) {
        // Fix: clear orphan parent reference instead of saving broken data
        node.parent = null as any;
      }
    }

    await this._workflows.model.workflows.update({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      data: {
        name: data.name,
        active: data.active,
      },
    });

    for (const node of nodes) {
      // Sanitize data before persisting to ensure clean schema in DB
      const sanitizedData = WorkflowsRepository.sanitizeNodeData(
        typeof node.data === 'string'
          ? node.data
          : JSON.stringify(node.data),
      );

      await this._workflowNodes.model.workflowNodes.upsert({
        where: {
          id_organizationId_workflowId: {
            id: node.id,
            organizationId,
            workflowId: id,
          },
        },
        create: {
          id: node.id,
          organizationId,
          workflowId: id,
          parentId: node.parent || null,
          type: node.type,
          position: node.position,
          data: JSON.stringify(sanitizedData),
        },
        update: {
          parentId: node.parent || null,
          type: node.type,
          position: node.position,
          data: JSON.stringify(sanitizedData),
        },
      });
    }

    const toDelete = await this._workflowNodes.model.workflowNodes.findMany({
      where: {
        organizationId,
        workflowId: id,
        deletedAt: null,
        id: {
          notIn: nodes.map((n) => n.id),
        },
      },
      select: {
        id: true,
      },
    });

    if (toDelete.length > 0) {
      // First, clear parentId on any nodes that reference deleted nodes
      // so we don't leave dangling parent references
      await this._workflowNodes.model.workflowNodes.updateMany({
        where: {
          workflowId: id,
          organizationId,
          deletedAt: null,
          parentId: {
            in: toDelete.map((n) => n.id),
          },
        },
        data: {
          parentId: null,
        },
      });

      // Then soft-delete the removed nodes
      await this._workflowNodes.model.workflowNodes.updateMany({
        where: {
          id: {
            in: toDelete.map((n) => n.id),
          },
        },
        data: {
          parentId: null,
          deletedAt: new Date(),
        },
      });
    }

    return { toDelete, inserted: true };
  }

  async deleteWorkflow(id: string, organizationId: string) {
    return this._workflows.model.workflows.updateMany({
      where: {
        id,
        organizationId,
        deletedAt: null,
      },
      data: {
        active: false,
        deletedAt: new Date(),
      },
    });
  }

  async getWorkflowsCount(organizationId: string) {
    return this._workflows.model.workflows.count({
      where: {
        organizationId,
        deletedAt: null,
      },
    });
  }

  async getActiveWorkflowsCount(organizationId: string) {
    return this._workflows.model.workflows.count({
      where: {
        organizationId,
        active: true,
        deletedAt: null,
      },
    });
  }

  async changeWorkflowActivity(
    workflowId: string,
    organizationId: string,
    active: boolean,
  ) {
    return this._workflows.model.workflows.update({
      where: {
        id: workflowId,
        organizationId,
        deletedAt: null,
      },
      data: {
        active,
      },
    });
  }

  /**
   * Duplicate an existing workflow with fresh IDs for both the workflow
   * and every node. Parent-child relationships are re-mapped so the
   * topology is preserved but no old IDs leak into the copy.
   */
  async duplicateWorkflow(
    sourceId: string,
    organizationId: string,
    name?: string,
  ) {
    const source = await this.getWorkflowById(sourceId, organizationId);
    if (!source) return null;

    const newWorkflowId = randomUUID();
    // Build a mapping: old node id → new node id
    const idMap = new Map<string, string>();
    for (const node of source.nodes) {
      idMap.set(node.id, randomUUID());
    }

    const newNodes = source.nodes.map((node) => {
      const newId = idMap.get(node.id)!;
      const newParentId = node.parentId
        ? idMap.get(node.parentId) || null
        : null;

      // Sanitize and copy data
      const sanitizedData = WorkflowsRepository.sanitizeNodeData(node.data);

      return {
        id: newId,
        organizationId,
        workflowId: newWorkflowId,
        parentId: newParentId,
        type: node.type,
        position: node.position,
        data: JSON.stringify(sanitizedData),
      };
    });

    return this._workflows.model.workflows.create({
      data: {
        id: newWorkflowId,
        name: name || `${source.name} (copy)`,
        organizationId,
        active: false, // copies always start inactive
        nodes: {
          create: newNodes,
        },
      },
      select: {
        id: true,
        name: true,
        active: true,
        createdAt: true,
        updatedAt: true,
        nodes: true,
      },
    });
  }
}
