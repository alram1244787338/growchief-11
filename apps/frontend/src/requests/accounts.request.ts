import { useFetch } from "@growchief/frontend/utils/use.fetch.tsx";
import { useCallback } from "react";
import useSWR from "swr";
import type { Bot, BotGroup } from "@prisma/client";
import { useUser } from "@growchief/frontend/utils/store.ts";

export const useStatus = (id: string) => {
  const fetch = useFetch();
  const status = useCallback(async () => {
    return (await fetch(`/bots/status/${id}`)).json();
  }, [fetch, id]);

  return useSWR(`bot-status-${id}`, status, {
    refreshInterval: 30000, // Refresh every 30 seconds
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  });
};

export const useAccountsRequest = () => {
  const fetch = useFetch();
  const user = useUser();
  const orgId = user?.org?.id ?? "";

  const groups = useCallback(async () => {
    return (await fetch("/bots/groups")).json();
  }, []);

  const bots = useCallback(
    (groupId: string) => async () => {
      return (await fetch(`/bots/groups/${groupId}/bots`)).json();
    },
    [],
  );

  const deleteBot = useCallback(
    async (botId: string) => {
      const res = await fetch(`/bots/${botId}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to delete account");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const updateWorkingHours = useCallback(
    async (botId: string, data: { timezone: number; workingHours: string }) => {
      const res = await fetch(`/bots/${botId}/working-hours`, {
        method: "PUT",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to update working hours");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const moveBotToGroup = useCallback(
    async (botId: string, groupId: string) => {
      const res = await fetch(`/bots/${botId}/move-group`, {
        method: "PUT",
        body: JSON.stringify({ groupId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to move account");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const updateBotStatus = useCallback(
    async (botId: string, status: "ACTIVE" | "PAUSED") => {
      const res = await fetch(`/bots/${botId}/status`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to update status");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const assignProxy = useCallback(
    async (botId: string, proxyId: string) => {
      const res = await fetch(`/bots/${botId}/assign-proxy`, {
        method: "PUT",
        body: JSON.stringify({ proxyId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to assign proxy");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const removeProxy = useCallback(
    async (botId: string) => {
      const res = await fetch(`/bots/${botId}/remove-proxy`, {
        method: "PUT",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to remove proxy");
      }
      return res.json() as Promise<{ ok: true }>;
    },
    [fetch],
  );

  const canAddAccount = useCallback(async () => {
    await fetch("/bots/can-add-account");
  }, []);

  return {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    groups: () => useSWR<BotGroup[]>(`accounts-groups-${orgId}`, groups),
    canAddAccount,
    groupsBots: (groupId: string) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useSWR<Bot[]>(`accounts-bots-${orgId}-${groupId}`, bots(groupId)),
    deleteBot,
    updateWorkingHours,
    moveBotToGroup,
    updateBotStatus,
    assignProxy,
    removeProxy,
  };
};

export const useGroupsAndBots = () => {
  const fetch = useFetch();
  const user = useUser();
  const orgId = user?.org?.id ?? "";

  const groupBots = useCallback(async () => {
    return (await fetch("/bots/groups-bots")).json();
  }, []);

  return useSWR<Array<BotGroup & { bots: Bot[] }>>(
    `accounts-groups-bots-${orgId}`,
    groupBots,
  );
};
