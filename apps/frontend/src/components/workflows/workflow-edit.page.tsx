import { type FC, useCallback, useEffect, useRef, useState } from "react";
import {
  ReactFlow,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  Background,
  MarkerType,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import useLocalStorage from "use-local-storage";
import {
  useMenu,
  WorkflowMenu,
} from "@growchief/frontend/components/workflows/workflow.menu.tsx";
import { WorkflowNode } from "@growchief/frontend/components/workflows/workflow.node.tsx";
import { useNavigate, useParams } from "react-router";
import {
  useWorkflowById,
  useWorkflowsRequest,
} from "@growchief/frontend/requests/workflows.request.ts";
import type { WorkflowNodes, Workflows } from "@prisma/client";
import { FitWorkflow } from "@growchief/frontend/components/workflows/fit.workflow.tsx";
import clsx from "clsx";
import { timer } from "@growchief/shared-both/utils/timer.ts";
import {
  closeMenuEmitter,
  selectedEmitter,
} from "@growchief/frontend/components/workflows/workflow.node.wrapper.tsx";
import { WorkflowApi } from "@growchief/frontend/components/workflows/workflow.api.tsx";
import { Input } from "@growchief/frontend/components/ui/input.tsx";
import { Button } from "@growchief/frontend/components/ui/button.tsx";
import { PlatformsGroupsAndOptionsWrapper } from "@growchief/frontend/components/workflows/platforms.groups.and.options.tsx";
import { refs, clearAllRefs } from "@growchief/frontend/components/workflows/nodes/high.order.node.tsx";
import { useToaster } from "@growchief/frontend/utils/use.toaster.tsx";
import { Select } from "@growchief/frontend/components/ui/select.tsx";
import { useDecisionModal } from "@growchief/frontend/utils/use.decision.modal.tsx";
import { useModals } from "@growchief/frontend/utils/store.ts";
import { GetCodeComponent } from "@growchief/frontend/components/workflows/get.code.component.tsx";

/**
 * Safely parse a node's JSON data string, applying defaults so the
 * rendering pipeline never encounters missing identifier / label / settings.
 */
function safeParseNodeData(raw: string | null | undefined): Record<string, any> {
  let parsed: Record<string, any> = {};
  if (raw) {
    try {
      const v = JSON.parse(raw);
      if (v && typeof v === "object" && !Array.isArray(v)) {
        parsed = v;
      }
    } catch {
      // malformed JSON – fall through to defaults
    }
  }
  return {
    ...parsed,
    identifier:
      typeof parsed.identifier === "string" ? parsed.identifier : "node",
    label: typeof parsed.label === "string" ? parsed.label : "",
    settings:
      parsed.settings && typeof parsed.settings === "object"
        ? parsed.settings
        : {},
    account:
      parsed.account &&
      typeof parsed.account === "object" &&
      typeof parsed.account.id === "string"
        ? parsed.account
        : null,
  };
}

/**
 * Safely parse a position JSON string, defaulting to {x: 0, y: 0}.
 */
function safeParsePosition(
  raw: string | null | undefined,
): { x: number; y: number } {
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v.x === "number" && typeof v.y === "number") {
      return { x: v.x, y: v.y };
    }
  } catch {
    // fall through
  }
  return { x: 0, y: 0 };
}

export const WorkflowEditPageData: FC = () => {
  const params = useParams();
  const push = useNavigate();
  const { data, isLoading } = useWorkflowById(params.id || "");
  const [load, setLoad] = useState(false);

  useEffect(() => {
    setLoad(true);

    return () => {
      setLoad(false);
    };
  }, []);

  useEffect(() => {
    if (!isLoading && !data) {
      push(`/workflows`);
    }
  }, [isLoading, data]);

  if (isLoading) {
    return (
      <div className="flex-1 relative bg-innerBackground rounded-b-[8px]" />
    );
  }

  if (!data || !load) {
    return (
      <div className="flex-1 relative bg-innerBackground rounded-b-[8px]" />
    );
  }

  return (
    <ReactFlowProvider>
      <PlatformsGroupsAndOptionsWrapper>
        <WorkflowEditPage workflow={data!} />
      </PlatformsGroupsAndOptionsWrapper>
    </ReactFlowProvider>
  );
};

export const WorkflowEditPage: FC<{
  workflow: Workflows & { nodes: WorkflowNodes[] };
}> = ({ workflow }) => {
  const [pageName, setPageName] = useState(workflow.name || "");
  const [state, setState] = useState(workflow.active ? "active" : "inactive");
  const { getNodes, getEdges } = useReactFlow();
  const toaster = useToaster();
  const workflowRequest = useWorkflowsRequest();
  const decisionModal = useDecisionModal();
  const modals = useModals();

  // Clean up module-level refs when the editor unmounts so stale
  // callbacks from this workflow don't leak into the next one.
  useEffect(() => {
    return () => {
      clearAllRefs();
    };
  }, []);

  const getActive = useCallback(() => {
    if (state === "active") {
      return true;
    }

    if (workflow.nodes.length === 1 && state === "inactive") {
      return decisionModal.open({
        label: "Not active",
        description: "This workflow is not active. Do you want to active it?",
        approveLabel: "Activate",
        cancelLabel: "Cancel",
      });
    }

    return state === "active";
  }, [state]);

  const save = useCallback(async () => {
    const nodes = getNodes();
    if (nodes.length === 1) {
      toaster.show("Workflow must have at least one node", "warning");
      return;
    }
    if (
      nodes.some(
        (p) => p?.data?.identifier === "add-account" && !p.data.account,
      )
    ) {
      toaster.show(
        "Please select an account for all Add accounts nodes",
        "warning",
      );
      return;
    }

    // Collect validated settings from every registered node
    const mapper = {} as Record<string, any>;
    for (const [key, value] of Object.entries(refs)) {
      const getValues = await value();
      if (!getValues) {
        toaster.show("Some of the settings are not filled", "warning");
        return;
      }

      mapper[key] = getValues;
    }

    const active = await getActive();

    const edges = getEdges();
    const newData = {
      name: pageName,
      active,
      nodes: nodes.map((p) => {
        // Build clean data: start from known fields, merge node data,
        // then override settings with freshly validated values from mapper.
        const nodeData: Record<string, any> = {
          identifier: p.data.identifier || "node",
          label: p.data.label || "",
        };

        // Preserve account information if present
        if (p.data.account) {
          nodeData.account = p.data.account;
        }

        // Use validated settings from refs if available, otherwise keep
        // existing settings (e.g. for the root API node which has no form).
        if (mapper[p.id] !== undefined) {
          nodeData.settings = mapper[p.id];
        } else if (p.data.settings) {
          nodeData.settings = p.data.settings;
        } else {
          nodeData.settings = {};
        }

        return {
          id: p.id,
          type: p.type,
          data: nodeData,
          position: JSON.stringify(p.position),
          parent: edges.find((f) => f.target === p.id)?.source || null,
        };
      }),
    };

    await workflowRequest.updateWorkflow(workflow.id, newData);
    toaster.show("Workflow saved successfully", "success");
    setState(active ? "active" : "inactive");
  }, [pageName, state]);

  const getCode = useCallback(() => {
    modals.show({
      label: "Workflow Code",
      component: (close) => <GetCodeComponent id={workflow.id} close={close} />,
    });
  }, []);

  return (
    <div className="flex flex-1 flex-col">
      <div className="bg-innerBackground items-end gap-[20px] flex pt-[10px] text-[12px] px-[20px] pb-[10px]">
        <div className="flex flex-1 flex-col gap-2">
          <div>Workflow Name</div>
          <Input
            value={pageName}
            onChange={(event) => setPageName(event.target.value)}
          />
        </div>
        <div>
          <div>State</div>
          <Select
            value={state}
            onChange={(event) => setState(event.target.value)}
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>
        <div>
          <Button onClick={save}>Save</Button>
        </div>
        <div>
          <Button onClick={getCode}>Get Code</Button>
        </div>
      </div>
      <WorkflowEditPageInner workflow={workflow!} />
    </div>
  );
};

export const WorkflowEditPageInner: FC<{
  workflow: Workflows & { nodes: WorkflowNodes[] };
}> = ({ workflow }) => {
  const [mode] = useLocalStorage("mode", "dark");
  const ref = useRef(null);
  const [load, setLoad] = useState(false);
  const [fitWorkflow, setFitWorkflow] = useState(false);
  const menu = useMenu();

  const [nodes, setNodes] = useNodesState(
    workflow.nodes.map((p) => ({
      id: p.id,
      selectable: false,
      type: p.type,
      dragHandle: ".nodrag",
      position: safeParsePosition(p.position),
      data: safeParseNodeData(p.data),
    })),
  );

  const [edges, setEdges] = useEdgesState(
    workflow.nodes
      .filter((f) => f.parentId)
      .map((p) => ({
        id: `${p.parentId}-${p.id}`,
        source: p.parentId!,
        target: p.id,
        style: { stroke: "#612BD3", strokeWidth: 2 },
        markerEnd: { type: MarkerType.Arrow, color: "#612BD3" },
      })),
  );

  const onNodesChange = useCallback(
    (changes: any) =>
      setNodes((nodesSnapshot) => {
        return applyNodeChanges(changes, nodesSnapshot);
      }),
    [],
  );
  const onEdgesChange = useCallback(
    (changes: any) =>
      setEdges((edgesSnapshot) => applyEdgeChanges(changes, edgesSnapshot)),
    [],
  );
  const onConnect = useCallback(
    (params: any) =>
      setEdges((edgesSnapshot) => addEdge(params, edgesSnapshot)),
    [],
  );

  return (
    <div className="flex-1 relative bg-innerBackground rounded-b-[8px]">
      <div
        className={clsx(
          "absolute top-0 left-0 w-full h-full opacity-0",
          !load ? "invisible" : "animate-fadeIn",
        )}
        ref={ref}
      >
        <ReactFlow
          maxZoom={1}
          minZoom={1}
          nodeTypes={{ api: WorkflowApi, default: WorkflowNode }}
          zoomOnScroll={false}
          panOnScroll={true}
          colorMode={mode as "dark" | "light"}
          nodes={nodes}
          edges={edges}
          onPaneClick={() => {
            closeMenuEmitter.emit("closeMenu");
            menu.close();
            selectedEmitter.emit("selectNode", null);
          }}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onInit={async () => {
            await timer(200);
            setFitWorkflow(true);
          }}
        >
          <WorkflowMenu />
          <Background className="!bg-innerBackground" />
          {fitWorkflow && (
            <FitWorkflow wrapperRef={ref} setLoaded={() => setLoad(true)} />
          )}
        </ReactFlow>
      </div>
    </div>
  );
};
