"use client";
import { useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Typography,
} from "antd";
import {
  replacementRequest,
  type Carrier,
  type ReplacementRow,
} from "@/lib/replacement-api-client";
export default function ShipmentForm({
  row,
  carriers,
  correction,
  onSaved,
}: {
  row: ReplacementRow;
  carriers: Carrier[];
  correction: boolean;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  async function save(values: {
    carrierCode: string;
    trackingNumber: string;
    shippedAt?: string;
    reason?: string;
  }) {
    setBusy(true);
    setError("");
    try {
      await replacementRequest(
        correction
          ? `/admin/cases/${row.caseReference}/resolution/shipment/correction`
          : `/admin/replacements/${row.caseReference}/shipment`,
        {
          carrierCode: values.carrierCode,
          trackingNumber: values.trackingNumber,
          expectedVersion: row.version,
          ...(values.shippedAt
            ? { shippedAt: new Date(values.shippedAt).toISOString() }
            : {}),
          ...(correction ? { reason: values.reason } : {}),
        },
        "POST",
        key,
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save shipment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form
      layout="vertical"
      onFinish={save}
      initialValues={{
        carrierCode:
          row.carrierCode ??
          row.replacementPolicy?.defaultCarrierCode ??
          undefined,
        trackingNumber: correction ? row.trackingNumber : "",
        shippedAt:
          correction && row.shippedAt
            ? new Date(
                new Date(row.shippedAt).getTime() -
                  new Date(row.shippedAt).getTimezoneOffset() * 60000,
              )
                .toISOString()
                .slice(0, 16)
            : undefined,
      }}
    >
      <Alert
        type="info"
        showIcon
        title={
          correction
            ? "Correct this shipment without creating another package."
            : "Record the actual shipment. No old-product return is required."
        }
        className="mb-4"
      />
      <Form.Item
        label="Carrier"
        name="carrierCode"
        rules={[{ required: true }]}
      >
        <Select
          options={carriers
            .filter((c) => c.enabled)
            .map((c) => ({ value: c.code, label: c.name }))}
        />
      </Form.Item>
      <Form.Item
        label="Tracking number"
        name="trackingNumber"
        rules={[
          { required: true },
          {
            validator: (_, v) =>
              v &&
              v.trim().length >= 3 &&
              v.trim().length <= 120 &&
              !/[\s\p{Cc}\p{Cf}]/u.test(v.trim()) &&
              !/^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(v.trim())
                ? Promise.resolve()
                : Promise.reject(
                    new Error(
                      "Use the original text tracking number, without internal spaces or scientific notation.",
                    ),
                  ),
          },
        ]}
      >
        <Input autoComplete="off" />
      </Form.Item>
      <Form.Item
        label="Actual shipment time"
        name="shippedAt"
        extra="Local time. Leave empty to use the current time."
      >
        <Input type="datetime-local" />
      </Form.Item>
      {correction && (
        <Form.Item
          label="Correction reason"
          name="reason"
          rules={[{ required: true, min: 10, max: 1000 }]}
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      )}
      {error && <Alert type="error" title={error} className="mb-4" />}
      <Button type="primary" htmlType="submit" loading={busy}>
        {correction
          ? "Save correction and notify"
          : "Confirm shipment and notify"}
      </Button>
    </Form>
  );
}
export function ReplacementItemsForm({
  row,
  onSaved,
}: {
  row: ReplacementRow;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const policy = row.replacementPolicy;
  if (!policy?.replacementName)
    return (
      <Alert
        type="warning"
        title="This case has no complete replacement policy. Review its campaign version."
      />
    );
  return (
    <Form
      layout="vertical"
      initialValues={{ quantity: row.replacementItems?.[0]?.quantity }}
      onFinish={async ({
        quantity,
        reason,
      }: {
        quantity: number;
        reason: string;
      }) => {
        setBusy(true);
        setError("");
        try {
          await replacementRequest(
            `/admin/cases/${row.caseReference}/resolution/replacement-items`,
            {
              expectedVersion: row.version,
              reason: reason.trim(),
              items: [
                {
                  lineId:
                    row.replacementItems?.[0]?.lineId ?? crypto.randomUUID(),
                  replacementSku: policy.replacementSku,
                  replacementName: policy.replacementName,
                  quantity,
                },
              ],
            },
            "PUT",
          );
          onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to confirm item.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Typography.Paragraph>
        Replacement SKU: <strong>{policy.replacementSku}</strong>
        <br />
        Product: {policy.replacementName}
      </Typography.Paragraph>
      <Form.Item
        label="Approved replacement quantity"
        name="quantity"
        extra="Enter the quantity approved by the reviewer, not available stock or the unverified claimed quantity."
        rules={[{ required: true }, { type: "number", min: 1, max: 100 }]}
      >
        <InputNumber min={1} max={100} precision={0} />
      </Form.Item>
      <Form.Item
        label="Approval reason"
        name="reason"
        extra="Explain the approved quantity. Do not include delivery contact details."
        rules={[
          {
            required: true,
            whitespace: true,
            message: "Enter an approval reason.",
          },
          {
            min: 10,
            max: 1000,
            transform: (value: string) => value?.trim(),
            message: "Use 10 to 1000 characters for the approval reason.",
          },
        ]}
      >
        <Input.TextArea rows={3} />
      </Form.Item>
      {error && <Alert type="error" title={error} className="mb-3" />}
      <Button type="primary" htmlType="submit" loading={busy}>
        Confirm replacement item and quantity
      </Button>
    </Form>
  );
}
