import { useFetch } from "@growchief/frontend/utils/use.fetch.tsx";
import { useCallback } from "react";
import useSWR from "swr";
import { useUser } from "@growchief/frontend/utils/store.ts";

export interface Proxy {
  id: string;
  ip: string;
  provider: string;
  country: string;
  createdAt: string;
  updatedAt: string;
  botsCount: number;
}

export const useProxiesRequest = () => {
  const fetch = useFetch();
  const user = useUser();
  const orgId = user?.org?.id ?? "";

  const getProxies = useCallback(async (): Promise<Proxy[]> => {
    return (await fetch("/proxies")).json();
  }, [fetch]);

  const getTypes = useCallback(async () => {
    return (await fetch("/proxies/types")).json();
  }, [fetch]);

  const getCountries = useCallback(
    (identifier: string) => async () => {
      return (await fetch(`/proxies/${identifier}/countries`)).json();
    },
    [fetch],
  );

  const createProxy = useCallback(
    async (identifier: string, country: string) => {
      const res = await fetch(`/proxies/${identifier}`, {
        method: "POST",
        body: JSON.stringify({
          country,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to create proxy");
      }
      return res.json();
    },
    [],
  );

  const createCustomProxy = useCallback(
    async (serverAddress: string, username: string, password: string) => {
      const res = await fetch("/proxies/custom", {
        method: "POST",
        body: JSON.stringify({
          serverAddress,
          username,
          password,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to create custom proxy");
      }
      return res.json();
    },
    [fetch],
  );

  const deleteCustomProxy = useCallback(
    async (proxyId: string) => {
      const res = await fetch(`/proxies/custom/${proxyId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to delete proxy");
      }
      return res.json();
    },
    [fetch],
  );

  const deleteProxy = useCallback(
    async (identifier: string, ip: string) => {
      const res = await fetch(`/proxies/${identifier}`, {
        method: "DELETE",
        body: JSON.stringify({
          ip,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to delete proxy");
      }
      return res.json();
    },
    [fetch],
  );

  return {
    createProxy,
    createCustomProxy,
    deleteCustomProxy,
    deleteProxy,
    // eslint-disable-next-line react-hooks/rules-of-hooks
    getProxies: () => useSWR<Proxy[]>(`proxies-${orgId}`, getProxies),
    // eslint-disable-next-line react-hooks/rules-of-hooks
    getTypes: () => useSWR<any[]>(`types-${orgId}`, getTypes),
    getCountries: (id: string) =>
      // eslint-disable-next-line react-hooks/rules-of-hooks
      useSWR<any[]>(`countries-list-${id}`, getCountries(id)),
  };
};
