'use client';

// Authorization comes from the backend's current access policy.

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getAccessPolicy, type AccessPolicySnapshot } from '@/lib/api-client';
import { useAdminAuth } from '@/lib/admin-auth';
import type { StaffRole } from '@/lib/api-client';

/** `resource:action` permission ids — keep in sync with koi-recall-backend. */
export type Permission =
  | 'replacement.export'
  | 'replacement.shipment.write'
  | 'replacement.shipment.correct'
  | 'campaign.publish'
  | 'case.queue.read'
  | 'case.detail.read'
  | 'case.detail.read_pii_raw'
  | 'case.export'
  | 'case.assign'
  | 'case.status.transition'
  | 'review.close'
  | 'disposal.review'
  | 'disposal.hold.manage'
  | 'disposal.instructions.publish'
  | 'audit.read'
  | 'staff.read'
  | 'staff.manage';

export const ROLE_LABELS: Record<StaffRole, string> = {
  ADMIN: 'Admin',
  MANAGER: 'Manager',
  COMPLIANCE: 'Compliance',
};

interface AccessContextValue {
  policy: AccessPolicySnapshot | null;
  error: string | null;
  reload: () => Promise<void>;
  adopt: (policy: AccessPolicySnapshot) => void;
}
const AccessContext = createContext<AccessContextValue>({ policy: null, error: null, reload: async () => {}, adopt: () => {} });

/** One server-backed snapshot shared by navigation, actions, and access management. */
export function AccessPolicyProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAdminAuth();
  return createElement(SessionAccessPolicyProvider, { key: `${isAuthenticated}:${user?.staffUserId ?? ''}:${user?.token ?? ''}` }, children);
}

function SessionAccessPolicyProvider({ children }: { children?: ReactNode }) {
  const { isAuthenticated, isLoading } = useAdminAuth();
  const [policy, setPolicy] = useState<AccessPolicySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const adopt = useCallback((next: AccessPolicySnapshot) => {
    ++generation.current;
    if (!mounted.current) return;
    setPolicy(previous => previous && previous.revision > next.revision ? previous : next);
    setError(null);
  }, []);
  const reload = useCallback(async () => {
    if (!isAuthenticated || isLoading) return;
    const request = ++generation.current;
    const result = await getAccessPolicy();
    if (!mounted.current || generation.current !== request) return;
    if (result.ok) {
      setPolicy(previous => previous && previous.revision > result.data.revision ? previous : result.data);
      setError(null);
    } else {
      setPolicy(null);
      setError(result.error.detail || 'Failed to load access policy.');
    }
  }, [isAuthenticated, isLoading]);
  const deactivate = useCallback(() => { mounted.current = false; ++generation.current; }, []);
  useEffect(() => {
    mounted.current = true;
    const initial = window.setTimeout(() => { void reload(); }, 0);
    const timer = window.setInterval(() => { void reload(); }, 30000);
    const onFocus = () => { void reload(); };
    window.addEventListener('focus', onFocus);
    return () => { deactivate(); window.clearTimeout(initial); window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [reload, deactivate]);
  const value = useMemo(() => ({ policy: isAuthenticated ? policy : null, error, reload, adopt }), [isAuthenticated, policy, error, reload, adopt]);
  // createElement stores these callbacks; it does not execute them during render.
  // eslint-disable-next-line react-hooks/refs
  return createElement(AccessContext.Provider, { value }, children);
}

export function useAccessPolicy() { return useContext(AccessContext); }

export function usePermissions() {
  const { user, isAuthenticated } = useAdminAuth();
  const { policy } = useAccessPolicy();
  return {
    refundExportCreationEnabled: policy?.operationalConfig?.refundExportCreationEnabled === true,
    role: user?.role,
    isAuthenticated,
    isOwner: policy?.isOwner ?? false,
    can: (permission: Permission) => policy?.permissions.includes(permission) ?? false,
    permissions: policy?.permissions ?? [],
    roleLabels: (policy ? Object.fromEntries(Object.entries(policy.roles).map(([key, value]) => [key, value.name])) : ROLE_LABELS) as Record<string, string>,
  };
}
