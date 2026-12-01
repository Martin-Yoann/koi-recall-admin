"use client";
import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Form, Input, Select } from "antd";
import {
  replacementRequest,
  type ReplacementRow,
} from "@/lib/replacement-api-client";
export function LegacyEnrollment({
  row,
  onSaved,
}: {
  row: ReplacementRow;
  onSaved: () => void;
}) {
  const [versions, setVersions] = useState<
    { id: string; versionNumber: number }[]
  >([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void replacementRequest<{
      versions: {
        id: string;
        versionNumber: number;
        status: string;
        policy: unknown;
      }[];
    }>(`/admin/campaigns/${row.campaignSlug}/replacement-policy`)
      .then((result) => {
        if (!cancelled)
          setVersions(
            result.versions.filter((v) => v.status === "published" && v.policy),
          );
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [row.campaignSlug]);
  return (
    <Form
      layout="vertical"
      onFinish={async (values: {
        policyVersionId: string;
        reason: string;
        verifiedUnshipped: boolean;
      }) => {
        setBusy(true);
        setError("");
        try {
          await replacementRequest(
            `/admin/cases/${row.caseReference}/resolution/replacement-enrollment`,
            { ...values, expectedVersion: row.version },
          );
          onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Enrollment failed.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Alert
        type="warning"
        title="Owner verification required. Confirm this case has never been dispatched or fulfilled before enrolling it. This action does not ship, export or send an email."
        className="mb-4"
      />
      <Form.Item
        name="policyVersionId"
        label="Published replacement policy from this campaign"
        rules={[{ required: true }]}
      >
        <Select
          options={versions.map((v) => ({
            value: v.id,
            label: `Published version ${v.versionNumber}`,
          }))}
        />
      </Form.Item>
      <Form.Item
        name="reason"
        label="Verification evidence and enrollment reason"
        rules={[{ required: true, min: 10, max: 1000 }]}
      >
        <Input.TextArea rows={3} />
      </Form.Item>
      <Form.Item
        name="verifiedUnshipped"
        valuePropName="checked"
        rules={[
          {
            validator: (_, value) =>
              value === true
                ? Promise.resolve()
                : Promise.reject(
                    new Error(
                      "Verify the case has not been shipped or fulfilled.",
                    ),
                  ),
          },
        ]}
      >
        <Checkbox>
          I verified the original fulfillment records and confirmed no shipment
          or external fulfillment occurred.
        </Checkbox>
      </Form.Item>
      {error && <Alert type="error" title={error} className="mb-3" />}
      <Button type="primary" htmlType="submit" loading={busy}>
        Enroll verified unshipped case
      </Button>
    </Form>
  );
}
