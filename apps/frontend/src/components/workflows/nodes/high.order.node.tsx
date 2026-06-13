import {
  createContext,
  type FC,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";
import { FormProvider, useForm } from "react-hook-form";
import { classValidatorResolver } from "@hookform/resolvers/class-validator";
import { useInternalNode, useReactFlow } from "@xyflow/react";
import { Empty } from "@growchief/shared-both/dto/platforms/empty.dto.ts";
import { selectedEmitter } from "@growchief/frontend/components/workflows/workflow.node.wrapper.tsx";

const EmptyComponent: FC = () => {
  return <></>;
};

export const HighOrderContext = createContext<{
  settings: ReactElement | null;
  render: ReactElement | null;
  form: any;
}>({
  form: {} as any,
  settings: <EmptyComponent />,
  render: <EmptyComponent />,
});

export const useHighOrderNode = () => useContext(HighOrderContext);

/**
 * Module-level registry of per-node validation callbacks.
 * Each entry is keyed by node ID and replaced on every mount so the
 * closure always captures the latest form state.
 * Entries are removed on component unmount to prevent stale refs from
 * accumulating when navigating between workflows.
 */
export const refs = {} as Record<
  string,
  () => Promise<false | Record<string, any>>
>;

/**
 * Clear all registered refs. Call this when the workflow editor
 * unmounts to prevent stale references from a previous workflow
 * leaking into the next one.
 */
export function clearAllRefs() {
  for (const key of Object.keys(refs)) {
    delete refs[key];
  }
}

export const highOrderNode = (params: {
  dto?: any;
  identifier: string;
  settings?: FC;
  render?: FC;
}) => {
  const Component = ({ children, id }: { id: string; children: ReactNode }) => {
    const data = useInternalNode(id);
    const { fitView } = useReactFlow();
    const settings = data?.data?.settings || {};

    // Build stable initial values: always include identifier defaults
    // so forms render correctly even when settings is empty.
    const initialValuesRef = useRef<Record<string, any> | undefined>(undefined);
    if (!initialValuesRef.current) {
      const hasSettings = settings && Object.keys(settings).length > 0;
      initialValuesRef.current = hasSettings ? { ...settings } : undefined;
    }

    const form = useForm({
      resolver: classValidatorResolver(params.dto || Empty),
      ...(initialValuesRef.current
        ? { values: initialValuesRef.current }
        : {}),
      mode: "all",
      criteriaMode: "all",
      reValidateMode: "onChange",
    });

    const isValid = useCallback(() => {
      return form.trigger();
    }, []);

    const isValidAndFocus = useCallback(async () => {
      const valid = await isValid();
      if (!valid) {
        selectedEmitter.emit("selectNode", id);
        fitView({ padding: 0.2, duration: 1000, nodes: [data!] });
        return false;
      }
      return form.getValues();
    }, []);

    useEffect(() => {
      // Always (re-)assign so the closure captures the latest form.
      // This fixes the stale-closure bug from `??=`.
      refs[id] = isValidAndFocus;

      return () => {
        // Only delete if it still points to our callback (avoids
        // racing with a new mount of the same node id).
        if (refs[id] === isValidAndFocus) {
          delete refs[id];
        }
      };
    }, []);

    const SettingsTop = params.settings;
    const RenderTop = params.render;

    return (
      <HighOrderContext
        value={{
          form,
          settings: SettingsTop ? (
            <FormProvider {...form}>
              <SettingsTop />
            </FormProvider>
          ) : null,
          render: RenderTop ? <RenderTop /> : null,
        }}
      >
        <FormProvider {...form}>{children}</FormProvider>
      </HighOrderContext>
    );
  };

  return {
    identifier: params.identifier,
    Component,
  };
};
