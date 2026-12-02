"use client";

// Authorization comes from the backend's current access policy.

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getAccessPolicy, type AccessPolicySnapshot } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/admin-auth";
import type { StaffRole } from "@/lib/api-client";

/** `resource:action` permission ids — keep in sync with koi-recall-backend. */
export type Permission =
  | "replacement.export"
  | "replacement.shipment.write"
  | "replacement.shipment.correct"
  | "campaign.publish"
  | "case.queue.read"
  | "case.detail.read"
  | "case.detail.read_pii_raw"
  | "case.export"
  | "case.assign"
  | "case.status.transition"
  | "review.close"
  | "disposal.review"
  | "disposal.hold.manage"
  | "disposal.instructions.publish"
  | "audit.read"
  | "staff.read"
  | "staff.manage";

export const ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  COMPLIANCE: "Compliance",
};

interface AccessContextValue {
  policy: AccessPolicySnapshot | null;
  error: string | null;
  reload: () => Promise<void>;
  adopt: (policy: AccessPolicySnapshot) => void;
}
const AccessContext = createContext<AccessContextValue>({
  policy: null,
  error: null,
  reload: async () => {},
  adopt: () => {},
});

/** One server-backed snapshot shared by navigation, actions, and access management. */
export function AccessPolicyProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAdminAuth();
  return createElement(
    SessionAccessPolicyProvider,
    { key: `${isAuthenticated}:${user?.staffUserId ?? user?.email ?? ""}` },
    children,
  );
}

function SessionAccessPolicyProvider({ children }: { children?: ReactNode }) {
  const { isAuthenticated, isLoading, user } = useAdminAuth();
  const sessionToken = user?.token ?? "";
  const [snapshot, setSnapshot] = useState<{
    token: string;
    policy: AccessPolicySnapshot;
  } | null>(null);
  const policy = snapshot?.token === sessionToken ? snapshot.policy : null;
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const activeToken = useRef<string | null>(null);
  const adopt = useCallback(
    (next: AccessPolicySnapshot) => {
      if (!mounted.current || activeToken.current !== sessionToken) return;
      ++generation.current;
      setSnapshot((previous) =>
        previous?.token === sessionToken &&
        previous.policy.revision > next.revision
          ? previous
          : { token: sessionToken, policy: next },
      );
      setError(null);
    },
    [sessionToken],
  );
  const reload = useCallback(async () => {
    if (!isAuthenticated || isLoading || activeToken.current !== sessionToken)
      return;
    const request = ++generation.current;
    const result = await getAccessPolicy();
    if (
      !mounted.current ||
      activeToken.current !== sessionToken ||
      generation.current !== request
    )
      return;
    if (result.ok) {
      setSnapshot((previous) =>
        previous?.token === sessionToken &&
        previous.policy.revision > result.data.revision
          ? previous
          : { token: sessionToken, policy: result.data },
      );
      setError(null);
    } else {
      setSnapshot(null);
      setError(result.error.detail || "Failed to load access policy.");
    }
  }, [isAuthenticated, isLoading, sessionToken]);
  const deactivate = useCallback(() => {
    mounted.current = false;
    activeToken.current = null;
    ++generation.current;
  }, []);
  useEffect(() => {
    mounted.current = true;
    activeToken.current = sessionToken;
    const initial = window.setTimeout(() => {
      void reload();
    }, 0);
    const timer = window.setInterval(() => {
      void reload();
    }, 30000);
    const onFocus = () => {
      void reload();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      deactivate();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [reload, deactivate, sessionToken]);
  const value = useMemo(
    () => ({ policy: isAuthenticated ? policy : null, error, reload, adopt }),
    [isAuthenticated, policy, error, reload, adopt],
  );
  // createElement stores these callbacks; it does not execute them during render.
  // eslint-disable-next-line react-hooks/refs
  return createElement(AccessContext.Provider, { value }, children);
}

export function useAccessPolicy() {
  return useContext(AccessContext);
}

export function usePermissions() {
  const { user, isAuthenticated } = useAdminAuth();
  const { policy } = useAccessPolicy();
  return {
    refundExportCreationEnabled:
      policy?.operationalConfig?.refundExportCreationEnabled === true,
    role: user?.role,
    isAuthenticated,
    isOwner: policy?.isOwner ?? false,
    can: (permission: Permission) =>
      policy?.permissions.includes(permission) ?? false,
    permissions: policy?.permissions ?? [],
    roleLabels: (policy
      ? Object.fromEntries(
          Object.entries(policy.roles).map(([key, value]) => [key, value.name]),
        )
      : ROLE_LABELS) as Record<string, string>,
  };
}
