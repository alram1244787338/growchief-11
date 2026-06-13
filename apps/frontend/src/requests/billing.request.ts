import { useFetch } from "@growchief/frontend/utils/use.fetch.tsx";
import { useCallback } from "react";
import useSWR from "swr";
import type { PricingPlan } from "@growchief/frontend/components/billing/billing.component.tsx";

export interface SubscriptionStatus {
  hasSubscription: boolean;
  status: string;
  isActive: boolean;
  identifier?: string;
  interval?: string;
  total?: number;
  monthlyCredits?: number;
  cancelAt?: string | null;
}

export const useBillingRequest = () => {
  const fetch = useFetch();

  const pricing = useCallback(async () => {
    return (await fetch("/billing/pricing")).json();
  }, []);

  const credits = useCallback(async () => {
    return (await fetch("/billing/credits")).json();
  }, []);

  const subscriptionStatus = useCallback(async () => {
    return (await fetch("/billing/subscription/status")).json();
  }, []);

  return {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    pricing: () => useSWR<PricingPlan[]>("pricing", pricing),
    // eslint-disable-next-line react-hooks/rules-of-hooks
    credits: () => useSWR("credits", credits),
    // eslint-disable-next-line react-hooks/rules-of-hooks
    subscriptionStatus: () =>
      useSWR<SubscriptionStatus>(
        "subscription-status",
        subscriptionStatus,
        {
          refreshInterval: 30000, // Refresh every 30s to catch backend status changes
          revalidateOnFocus: true,
        },
      ),
    fetchSubscriptionStatus: subscriptionStatus,
  };
};
