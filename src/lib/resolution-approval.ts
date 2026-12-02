import type { ResolutionPolicy } from './api-client';
export function getResolutionApprovalView(policy: ResolutionPolicy | undefined, requested: 'replacement' | 'refund' | null | undefined, override: 'replacement' | 'refund' | null) {
  if (!policy || policy.status !== 'ready' || policy.blockingReason || policy.reviewReason || !policy.allowedApprovalTypes.length) return { mode: 'blocked' as const, type: null, options: [] };
  const options = policy.allowedApprovalTypes;
  const type = override && options.includes(override) ? override : requested && options.includes(requested) ? requested : options[0]!;
  return { mode: options.length === 1 ? 'fixed' as const : 'select' as const, type, options };
}
