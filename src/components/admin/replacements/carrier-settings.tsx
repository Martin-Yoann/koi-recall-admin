"use client";
import { useState } from "react";
import { Alert, Button, Form, Input, Switch, Table } from "antd";
import { replacementRequest, type Carrier } from "@/lib/replacement-api-client";
export default function CarrierSettings({
  carriers,
  onSaved,
}: {
  carriers: Carrier[];
  onSaved: () => void;
}) {
  const [form] = Form.useForm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-4">
      <Alert
        type="info"
        title="Owner-maintained official carrier directory. Configure exact HTTPS domains; use {trackingNumber} once in the tracking template. No tracking API is used."
      />
      <Table
        size="small"
        rowKey="code"
        dataSource={carriers}
        pagination={false}
        columns={[
          { title: "Code", dataIndex: "code" },
          { title: "Carrier", dataIndex: "name" },
          { title: "Enabled", render: (_, r) => (r.enabled ? "Yes" : "No") },
          {
            title: "Action",
            render: (_, r) => (
              <Button
                onClick={() =>
                  form.setFieldsValue({
                    ...r,
                    hosts: r.officialHosts.join(", "),
                  })
                }
              >
                Edit
              </Button>
            ),
          },
        ]}
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={{ enabled: true }}
        onFinish={async (values: Carrier & { hosts: string }) => {
          setBusy(true);
          setError("");
          try {
            await replacementRequest("/admin/shipping-carriers", {
              code: values.code,
              name: values.name,
              enabled: values.enabled,
              officialHosts: values.hosts
                .split(",")
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean),
              trackingUrlTemplate: values.trackingUrlTemplate?.trim() || null,
              trackingHomepageUrl: values.trackingHomepageUrl?.trim() || null,
            });
            onSaved();
            form.resetFields();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Unable to save carrier.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <Form.Item
          name="code"
          label="Carrier code"
          rules={[{ required: true, pattern: /^[a-z0-9][a-z0-9_-]{0,39}$/ }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          name="name"
          label="Carrier name"
          rules={[{ required: true, max: 160 }]}
        >
          <Input />
        </Form.Item>
        <Form.Item name="enabled" label="Enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item
          name="hosts"
          label="Official hostnames separated by commas"
          rules={[{ required: true }]}
          extra="Exact hostnames only, for example tracking.carrier.com. Confirm ownership before saving."
        >
          <Input />
        </Form.Item>
        <Form.Item
          name="trackingUrlTemplate"
          label="Official tracking URL template"
          extra="Use {trackingNumber} exactly once in the path or query."
        >
          <Input placeholder="https://official-host/track?number={trackingNumber}" />
        </Form.Item>
        <Form.Item
          name="trackingHomepageUrl"
          label="Official page for manual tracking"
        >
          <Input />
        </Form.Item>
        {error && <Alert type="error" title={error} className="mb-3" />}
        <Button htmlType="submit" type="primary" loading={busy}>
          Save carrier
        </Button>
      </Form>
    </div>
  );
}
