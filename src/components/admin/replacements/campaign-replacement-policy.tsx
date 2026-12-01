"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Form, Input, Select } from "antd";
import {
  replacementRequest,
  REPLACEMENT_SKU,
  type Policy,
  type Carrier,
} from "@/lib/replacement-api-client";
import { usePermissions } from "@/lib/rbac";
type Version = {
  id: string;
  versionNumber: number;
  status: string;
  policy: Policy | null;
};
export function CampaignReplacementPolicy({
  slug,
  enabled,
}: {
  slug: string;
  enabled: boolean;
}) {
  const { can } = usePermissions();
  const [versions, setVersions] = useState<Version[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [versionId, setVersionId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [form] = Form.useForm();
  const generation = useRef({ version: 0 });
  const load = useCallback(async () => {
    if (!enabled) return;
    const current = ++generation.current.version;
    try {
      const [result, directory] = await Promise.all([
        replacementRequest<{ versions: Version[] }>(
          `/admin/campaigns/${slug}/replacement-policy`,
        ),
        replacementRequest<{ items: Carrier[] }>("/admin/shipping-carriers"),
      ]);
      if (current !== generation.current.version) return;
      setVersions(result.versions);
      setCarriers(directory.items);
      setError("");
    } catch (e) {
      if (current === generation.current.version)
        setError(e instanceof Error ? e.message : "Could not load policy.");
    }
  }, [slug, enabled]);
  useEffect(() => {
    let active = true;
    const epoch = generation.current;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
      epoch.version++;
    };
  }, [load]);
  return (
    <div className="space-y-4">
      <Alert
        type="info"
        title="New applications only. Configure a draft version, then publish it through Publication review. Existing cases retain their captured policy. No historical cases are automatically enrolled."
      />
      {can("campaign.publish") &&
        !versions.some((v) => v.status === "draft") && (
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await replacementRequest(
                  `/admin/campaigns/${slug}/replacement-policy/draft`,
                  {},
                );
                await load();
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Could not prepare draft.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Prepare draft from published version
          </Button>
        )}
      <Select
        aria-label="Campaign version"
        value={versionId || undefined}
        placeholder="Select draft version"
        className="w-full"
        options={versions.map((v) => ({
          value: v.id,
          label: `Version ${v.versionNumber} · ${v.status}${v.policy ? " · replacement policy configured" : ""}`,
        }))}
        onChange={(value) => {
          setVersionId(value);
          setSaved(false);
          form.setFieldsValue({
            replacementName:
              versions.find((v) => v.id === value)?.policy?.replacementName ??
              "",
            defaultCarrierCode:
              versions.find((v) => v.id === value)?.policy
                ?.defaultCarrierCode ?? undefined,
          });
        }}
      />
      {versionId && (
        <Form
          form={form}
          layout="vertical"
          disabled={
            busy ||
            !can("campaign.publish") ||
            versions.find((v) => v.id === versionId)?.status !== "draft"
          }
          onFinish={async (values: {
            replacementName: string;
            defaultCarrierCode?: string;
          }) => {
            setBusy(true);
            setSaved(false);
            setError("");
            try {
              await replacementRequest(
                `/admin/campaigns/${slug}/replacement-policy`,
                {
                  versionId,
                  policy: {
                    workflowVersion: "no_return_v1",
                    returnRequired: false,
                    replacementSku: REPLACEMENT_SKU,
                    replacementName: values.replacementName,
                    quantityRule: "approved_quantity",
                    defaultCarrierCode: values.defaultCarrierCode ?? null,
                  },
                },
                "PUT",
              );
              setSaved(true);
              await load();
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Could not save policy.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Form.Item label="Confirmed replacement SKU">
            <Input value={REPLACEMENT_SKU} readOnly />
          </Form.Item>
          <Form.Item
            name="replacementName"
            label="Consumer-facing replacement product name"
            rules={[{ required: true, whitespace: true, max: 240 }]}
            extra="Use an approved English product name. The inventory screenshot did not supply this name."
          >
            <Input />
          </Form.Item>
          <Form.Item label="Quantity rule">
            <Input
              value="Use the quantity explicitly approved by the reviewer"
              readOnly
            />
          </Form.Item>
          <Form.Item
            name="defaultCarrierCode"
            label="Default carrier (optional)"
          >
            <Select
              allowClear
              options={carriers
                .filter((c) => c.enabled)
                .map((c) => ({ value: c.code, label: c.name }))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>
            Save draft replacement policy
          </Button>
        </Form>
      )}
      {saved && (
        <Alert
          type="success"
          title="Policy saved to the draft version. Publish separately after the normal approval checks."
        />
      )}
      {error && <Alert type="error" title={error} />}
    </div>
  );
}
