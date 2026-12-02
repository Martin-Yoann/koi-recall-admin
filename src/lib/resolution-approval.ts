import type { ResolutionPolicy } from "./api-client";
export function getResolutionApprovalView(
  policy: ResolutionPolicy | undefined,
  requested: "replacement" | "refund" | null | undefined,
  override: "replacement" | "refund" | null,
) {
  if (
    !policy ||
    policy.status !== "ready" ||
    policy.blockingReason ||
    policy.reviewReason ||
    !policy.allowedApprovalTypes.length
  )
    return { mode: "blocked" as const, type: null, options: [] };
  const options = policy.allowedApprovalTypes;
  const type =
    override && options.includes(override)
      ? override
      : requested && options.includes(requested)
        ? requested
        : options[0]!;
  return {
    mode: options.length === 1 ? ("fixed" as const) : ("select" as const),
    type,
    options,
  };
}

export function getResolutionCompletionHint(
  record: Pick<
    import("./api-client").CaseDetail,
    "resolution" | "resolutionPolicy"
  >,
): string {
  const approved = record.resolution?.approvedType;
  const types = record.resolutionPolicy?.allowedApprovalTypes ?? [];
  const noReturn = record.resolution?.workflowVersion === "no_return_v1";
  if (approved === "refund")
    return "Record the refund external completion and finance reference.";
  if (approved === "replacement")
    return noReturn
      ? "Complete shipment in the replacement fulfillment workspace. No return is required."
      : "Record the replacement shipment and external fulfillment completion.";
  if (
    record.resolutionPolicy?.status !== "ready" ||
    record.resolutionPolicy.reviewReason
  )
    return "Verify the campaign remedy configuration and recorded request before approval.";
  if (noReturn)
    return "Complete shipment in the replacement fulfillment workspace. No return is required.";
  if (types.length === 1 && types[0] === "replacement")
    return "Record the replacement shipment and external fulfillment completion.";
  if (types.length === 1 && types[0] === "refund")
    return "Record the refund external completion and finance reference.";
  return "Approve a permitted resolution, then record its replacement shipment or refund completion.";
}
