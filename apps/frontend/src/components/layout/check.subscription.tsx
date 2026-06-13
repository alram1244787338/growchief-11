import { type FC, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import clsx from "clsx";
import { LoadingComponent } from "@growchief/frontend/components/ui/loading.component.tsx";
import { useFetch } from "@growchief/frontend/utils/use.fetch.tsx";
import { useBearStore } from "@growchief/frontend/utils/store.ts";
import { useShallow } from "zustand/react/shallow";

const MAX_POLL_ATTEMPTS = 20; // 20 * 3s = 60s max wait
const POLL_INTERVAL_MS = 3000;

export const CheckSubscription: FC = () => {
  const [query] = useSearchParams();
  const onboarding = query.get("onboarding");
  const [showLoading] = useState(!!onboarding);
  const pollCountRef = useRef(0);

  const fetch = useFetch();
  const { setUser } = useBearStore(
    useShallow((state) => ({ user: state.user, setUser: state.setUser })),
  );

  const loadUser = useCallback(async () => {
    try {
      const data = await (await fetch("/users/self")).json();
      setUser({ ...data, mutate: () => loadUser() });

      // Check if subscription is now present — stop polling
      if (data?.org?.subscription) {
        pollCountRef.current = MAX_POLL_ATTEMPTS; // signal to stop
        // Redirect away from onboarding after a short delay
        setTimeout(() => {
          const url = new URL(window.location.href);
          url.searchParams.delete("onboarding");
          window.history.replaceState({}, "", url.toString());
          window.location.reload();
        }, 1000);
      }
    } catch (err) {
      console.error("[CheckSubscription] Failed to load user:", err);
    }
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (onboarding) {
      document.querySelector("body")?.classList.add("overflow-hidden");
      Array.from(document.querySelectorAll(".blurMe") || []).map((p) =>
        p.classList.add("blur-xs", "pointer-events-none"),
      );

      interval = setInterval(() => {
        pollCountRef.current += 1;
        if (pollCountRef.current >= MAX_POLL_ATTEMPTS) {
          clearInterval(interval);
          // Max retries reached — redirect to billing page
          window.location.href = "/billing";
          return;
        }
        loadUser();
      }, POLL_INTERVAL_MS);
    }

    return () => {
      clearInterval(interval);
      document.querySelector("body")?.classList.remove("overflow-hidden");
      Array.from(document.querySelectorAll(".blurMe") || []).map((p) =>
        p.classList.remove("blur-xs", "pointer-events-none"),
      );
    };
  }, [onboarding]);

  if (!showLoading) {
    return null;
  }
  return (
    <div
      style={{ zIndex: 9999 }}
      className="fixed flex left-0 top-0 min-w-full min-h-full bg-popup transition-all animate-fadeIn overflow-y-auto pb-[50px]"
    >
      <div className="relative flex-1">
        <div className="absolute top-0 left-0 min-w-full min-h-full pt-[100px] pb-[100px]">
          <div
            className={clsx(
              "gap-[40px] p-[32px] bg-innerBackground mx-auto flex flex-col w-fit left-[50%] rounded-[24px]",
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="whitespace-pre-line">
              <LoadingComponent width={200} height={200} />
            </div>
            <p className="text-center text-[14px] text-secondary">
              Waiting for subscription confirmation...
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
