import { replacementApiRequest, replacementCsvRequest } from "./api-client";
import { replacementErrorMessage } from "./replacement-error";
export const REPLACEMENT_SKU = "CDM-CMUL-4ML-018-CT-05";
export interface Item {
  lineId: string;
  replacementSku: string;
  replacementName: string;
  quantity: number;
}
export interface Carrier {
  code: string;
  name: string;
  enabled: boolean;
  officialHosts: string[];
  trackingUrlTemplate: string | null;
  trackingHomepageUrl: string | null;
}
export interface Policy {
  workflowVersion: "no_return_v1";
  returnRequired: false;
  replacementSku: string;
  replacementName: string;
  quantityRule: "approved_quantity";
  defaultCarrierCode: string | null;
}
export interface ReplacementRow {
  campaignSlug: string;
  notificationStatus: string | null;
  caseReference: string;
  caseStatus: string;
  stage: string;
  blockers: string[];
  version: number;
  workflowVersion: string | null;
  replacementPolicy: Policy | null;
  replacementItems: Item[] | null;
  carrierCode: string | null;
  carrierName: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  shipmentId: string | null;
  shipmentRevision: number;
  approvedAt: string | null;
}
export interface Contact {
  firstName: string;
  lastName: string;
  phone?: string;
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    countryCode: string;
  };
}
export interface Preview {
  id: string;
  expiresAt: string;
  rows: {
    rowNumber: number;
    caseReference: string;
    valid: boolean;
    errorCode: string | null;
  }[];
}
export interface Progress {
  id: string;
  status: string;
  total: number;
  completed: number;
  rows: { rowNumber: number; outcome: string; errorCode: string | null }[];
}
export async function replacementRequest<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
  key?: string,
): Promise<T> {
  const result = await replacementApiRequest<T>(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(key ? { headers: { "Idempotency-Key": key } } : {}),
  });
  if (!result.ok)
    throw new Error(
      replacementErrorMessage(result.status, result.error.detail),
    );
  return result.data;
}
export async function replacementDownload(
  path: string,
  filename: string,
  body?: unknown,
) {
  const result = await replacementCsvRequest(path, {
    method: body === undefined ? "GET" : "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!result.ok)
    throw new Error(
      replacementErrorMessage(result.status, result.error.detail),
    );
  const url = URL.createObjectURL(
    new Blob([result.data.text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
