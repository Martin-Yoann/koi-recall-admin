"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Space,
  Table,
  Tabs,
  Tag,
  type TableColumnsType,
} from "antd";
import { useAdminAuth } from "@/lib/admin-auth";
import { usePermissions } from "@/lib/rbac";
import {
  replacementRequest,
  replacementDownload,
  type Carrier,
  type Contact,
  type ReplacementRow,
} from "@/lib/replacement-api-client";
import ShipmentForm, { ReplacementItemsForm } from "./shipment-form";
import ShipmentImportDialog from "./shipment-import-dialog";
import CarrierSettings from "./carrier-settings";
import { LegacyEnrollment } from "./legacy-enrollment";
const stages = [
  { key: "pending", label: "Pending shipment" },
  { key: "missing_info", label: "Missing information" },
  { key: "shipped", label: "Shipped" },
  { key: "legacy_review", label: "Legacy review" },
];
export default function ReplacementWorkspace() {
  const params = useSearchParams();
  const { isAuthenticated, isLoading, openLogin } = useAdminAuth();
  const { can, isOwner } = usePermissions();
  const canRead = can("case.queue.read");
  const canWrite = can("replacement.shipment.write");
  const canApprove = can("case.status.transition");
  const canExport =
    can("replacement.export") && can("case.detail.read_pii_raw");
  const [stage, setStage] = useState("pending");
  const [filters, setFilters] = useState({
    caseReference: params.get("caseReference") ?? "",
    trackingNumber: "",
    campaignId: "",
    approvedFrom: "",
    approvedTo: "",
  });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ReplacementRow[]>([]);
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<{
    kind: "items" | "contact" | "ship" | "correct" | "enroll";
    row: ReplacementRow;
  } | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [carrierOpen, setCarrierOpen] = useState(false);
  const generation = useRef({ version: 0 });
  const load = useCallback(async () => {
    if (!isAuthenticated || !canRead) return;
    const current = ++generation.current.version;
    setLoading(true);
    try {
      const query = new URLSearchParams({
        stage,
        page: String(page),
        ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)),
      });
      const [list, directory] = await Promise.all([
        replacementRequest<{ items: ReplacementRow[]; total: number }>(
          `/admin/replacements?${query}`,
        ),
        replacementRequest<{ items: Carrier[] }>("/admin/shipping-carriers"),
      ]);
      if (current !== generation.current.version) return;
      setRows(list.items);
      setTotal(list.total);
      setCarriers(directory.items);
      setError("");
    } catch (e) {
      if (current === generation.current.version)
        setError(
          e instanceof Error ? e.message : "Could not load replacements.",
        );
    } finally {
      if (current === generation.current.version) setLoading(false);
    }
  }, [applied, stage, page, isAuthenticated, canRead]);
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
  const saved = useCallback(() => {
    setActive(null);
    setContact(null);
    setSelected([]);
    void load();
  }, [load]);
  async function download(template = false) {
    setBusy(true);
    setError("");
    try {
      await replacementDownload(
        "/admin/replacements/export",
        template
          ? "replacement-import-template.csv"
          : "replacement-dispatch.csv",
        {
          ...(selected.length
            ? { caseReferences: selected }
            : {
                filter: {
                  stage,
                  ...Object.fromEntries(
                    Object.entries(applied).filter(([, value]) => value),
                  ),
                },
              }),
          template,
        },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setBusy(false);
    }
  }
  async function editContact(row: ReplacementRow) {
    setBusy(true);
    try {
      const result = await replacementRequest<{
        contact: Contact;
        resolution: { version: number };
      }>(`/admin/replacements/${row.caseReference}`);
      setContact(result.contact);
      setActive({
        kind: "contact",
        row: { ...row, version: result.resolution.version },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read contact.");
    } finally {
      setBusy(false);
    }
  }
  const columns: TableColumnsType<ReplacementRow> = [
    {
      title: "Case",
      dataIndex: "caseReference",
      render: (ref: string) => (
        <Link className="text-blue-600" href={`/cases/${ref}`}>
          {ref}
        </Link>
      ),
    },
    {
      title: "Replacement",
      render: (_, r) => (
        <div>
          {r.replacementItems?.[0]?.replacementName ??
            r.replacementPolicy?.replacementName ??
            "Unconfirmed"}
          <div className="text-xs text-slate-500">
            {r.replacementItems?.[0]
              ? `${r.replacementItems[0].replacementSku} × ${r.replacementItems[0].quantity}`
              : "Quantity awaiting approval"}
          </div>
        </div>
      ),
    },
    {
      title: "Status",
      render: (_, r) => (
        <>
          <Tag>{r.stage.replaceAll("_", " ")}</Tag>
          <div className="text-xs text-slate-500">
            {r.blockers.join(", ").replaceAll("_", " ")}
          </div>
        </>
      ),
    },
    {
      title: "Carrier / tracking",
      render: (_, r) =>
        r.trackingNumber ? (
          <div>
            {r.carrierName ?? "Legacy carrier unknown"}
            <div>{r.trackingNumber}</div>
            <div className="text-xs">
              {r.shippedAt ? new Date(r.shippedAt).toLocaleString() : ""}
            </div>
          </div>
        ) : (
          "—"
        ),
    },
    {
      title: "Notification",
      dataIndex: "notificationStatus",
      render: (status: string | null) => (status ? <Tag>{status}</Tag> : "—"),
    },
    {
      title: "Actions",
      render: (_, r) => (
        <Space wrap>
          {isOwner &&
            r.stage === "legacy_review" &&
            r.caseStatus === "approved" &&
            !r.trackingNumber && (
              <Button
                size="small"
                onClick={() => setActive({ kind: "enroll", row: r })}
              >
                Verify legacy enrollment
              </Button>
            )}
          {r.workflowVersion === "no_return_v1" &&
            !r.shipmentId &&
            r.caseStatus === "approved" &&
            (canWrite || canApprove) && (
              <>
                {canApprove && (
                  <Button
                    size="small"
                    onClick={() => setActive({ kind: "items", row: r })}
                  >
                    Confirm quantity
                  </Button>
                )}
                {canWrite && can("case.detail.read_pii_raw") && (
                  <Button size="small" onClick={() => void editContact(r)}>
                    Delivery contact
                  </Button>
                )}
                {canWrite && (
                  <Button
                    size="small"
                    type="primary"
                    disabled={r.stage !== "pending"}
                    onClick={() => setActive({ kind: "ship", row: r })}
                  >
                    Record shipment
                  </Button>
                )}
              </>
            )}
          {r.shipmentId && r.workflowVersion === "no_return_v1" && (
            <>
              {can("replacement.shipment.correct") && (
                <Button
                  size="small"
                  onClick={() => setActive({ kind: "correct", row: r })}
                >
                  Correct
                </Button>
              )}
              {canWrite && r.notificationStatus === "failed" && (
                <Button
                  size="small"
                  onClick={() => {
                    void replacementRequest(
                      `/admin/cases/${r.caseReference}/resolution/shipment/notification-retry`,
                      {},
                    )
                      .then(() => load())
                      .catch((e) => setError(e.message));
                  }}
                >
                  Retry failed notice
                </Button>
              )}
            </>
          )}
        </Space>
      ),
    },
  ];
  if (isLoading) return <p className="p-8">Loading session…</p>;
  if (!isAuthenticated)
    return (
      <div className="p-8">
        <Button onClick={openLogin}>Sign in to manage replacements</Button>
      </div>
    );
  if (!canRead)
    return <Alert type="warning" title="Case queue permission is required." />;
  return (
    <div className="p-6 space-y-5">
      <div className="flex justify-between items-start gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Replacement fulfillment</h1>
          <p className="text-sm text-slate-500 mt-2">
            One approved SKU · approved quantity · no old-product return
          </p>
        </div>
        <Space wrap>
          <Button onClick={() => void load()} loading={loading}>
            Refresh
          </Button>
          {canWrite && (
            <Button onClick={() => setImportOpen(true)}>Import tracking</Button>
          )}
          {isOwner && (
            <Button onClick={() => setCarrierOpen(true)}>
              Carrier settings
            </Button>
          )}
        </Space>
      </div>
      <Alert
        type="info"
        title="Downloading a dispatch file does not mark a case shipped. Repeated downloads are allowed; the dispatch team must prevent duplicate physical packages using the case reference."
      />
      <Space wrap>
        <Input
          aria-label="Case reference"
          placeholder="Case reference"
          value={filters.caseReference}
          onChange={(e) =>
            setFilters({ ...filters, caseReference: e.target.value })
          }
        />
        <Input
          aria-label="Tracking number"
          placeholder="Tracking number"
          value={filters.trackingNumber}
          onChange={(e) =>
            setFilters({ ...filters, trackingNumber: e.target.value })
          }
        />
        <Input
          aria-label="Campaign ID"
          placeholder="Campaign ID (optional)"
          value={filters.campaignId}
          onChange={(e) =>
            setFilters({ ...filters, campaignId: e.target.value })
          }
        />
        <label className="text-xs">
          Approved from{" "}
          <Input
            type="datetime-local"
            value={filters.approvedFrom}
            onChange={(e) =>
              setFilters({ ...filters, approvedFrom: e.target.value })
            }
          />
        </label>
        <label className="text-xs">
          Approved to{" "}
          <Input
            type="datetime-local"
            value={filters.approvedTo}
            onChange={(e) =>
              setFilters({ ...filters, approvedTo: e.target.value })
            }
          />
        </label>
        <Button
          onClick={() => {
            setApplied({
              ...filters,
              approvedFrom: filters.approvedFrom
                ? new Date(filters.approvedFrom).toISOString()
                : "",
              approvedTo: filters.approvedTo
                ? new Date(filters.approvedTo).toISOString()
                : "",
            });
            setSelected([]);
            setPage(1);
          }}
        >
          Apply filters
        </Button>
      </Space>
      <Tabs
        activeKey={stage}
        onChange={(key) => {
          setStage(key);
          setSelected([]);
          setPage(1);
        }}
        items={stages}
      />
      {error && (
        <Alert
          type="error"
          title={error}
          action={<Button onClick={() => void load()}>Retry</Button>}
        />
      )}
      {stage === "pending" && (
        <Space wrap>
          <Button
            type="primary"
            disabled={!canExport || loading || busy}
            loading={busy}
            onClick={() => void download()}
          >
            Download{" "}
            {selected.length ? `${selected.length} selected` : "current filter"}{" "}
            for dispatch
          </Button>
          <Button
            disabled={!canExport || loading || busy}
            onClick={() => void download(true)}
          >
            Download prefilled tracking template
          </Button>
          <span className="text-xs text-slate-500">
            {canExport
              ? "Exports include delivery addresses."
              : "Export and raw PII permissions are both required."}
          </span>
        </Space>
      )}
      <Table
        rowKey="caseReference"
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 1050 }}
        rowSelection={
          stage === "pending" && canExport
            ? {
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
              }
            : undefined
        }
        pagination={{
          current: page,
          total,
          pageSize: 25,
          showSizeChanger: false,
          onChange: (next) => {
            setPage(next);
            setSelected([]);
          },
        }}
      />
      <Modal
        open={Boolean(active)}
        title={`${active?.kind === "enroll" ? "Verify legacy enrollment" : active?.kind === "items" ? "Confirm approved quantity" : active?.kind === "contact" ? "Correct delivery contact" : active?.kind === "correct" ? "Correct shipment" : "Record shipment"} · ${active?.row.caseReference ?? ""}`}
        onCancel={() => {
          setActive(null);
          setContact(null);
        }}
        footer={null}
        destroyOnHidden
      >
        {active?.kind === "enroll" && (
          <LegacyEnrollment row={active.row} onSaved={saved} />
        )}
        {active?.kind === "items" && (
          <ReplacementItemsForm
            key={`${active.row.caseReference}:${active.row.version}`}
            row={active.row}
            onSaved={saved}
          />
        )}
        {(active?.kind === "ship" || active?.kind === "correct") && (
          <ShipmentForm
            key={`${active.row.caseReference}:${active.row.version}`}
            row={active.row}
            carriers={carriers}
            correction={active.kind === "correct"}
            onSaved={saved}
          />
        )}
        {active?.kind === "contact" && contact && (
          <DeliveryContactForm
            key={active.row.version}
            row={active.row}
            contact={contact}
            onSaved={saved}
          />
        )}
      </Modal>
      <Modal
        open={importOpen}
        title="Import shipment tracking"
        width={850}
        onCancel={() => setImportOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <ShipmentImportDialog onFinished={saved} />
      </Modal>
      <Modal
        open={carrierOpen}
        title="Shipping carriers"
        width={750}
        onCancel={() => setCarrierOpen(false)}
        footer={null}
        destroyOnHidden
      >
        <CarrierSettings carriers={carriers} onSaved={() => void load()} />
      </Modal>
    </div>
  );
}
function DeliveryContactForm({
  row,
  contact,
  onSaved,
}: {
  row: ReplacementRow;
  contact: Contact;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Form
      layout="vertical"
      initialValues={contact}
      onFinish={async (values: Contact & { reason: string }) => {
        setBusy(true);
        setError("");
        try {
          const { reason, ...updated } = values;
          await replacementRequest(
            `/admin/cases/${row.caseReference}/resolution/delivery-contact`,
            { contact: updated, reason, expectedVersion: row.version },
            "PUT",
          );
          onSaved();
        } catch (e) {
          setError(
            e instanceof Error
              ? e.message
              : "Could not update delivery contact.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <Alert
        type="info"
        className="mb-4"
        title="Corrections create an encrypted revision. The original application and email remain unchanged."
      />
      <Form.Item
        name="firstName"
        label="First name"
        rules={[{ required: true }]}
      >
        <Input />
      </Form.Item>
      <Form.Item name="lastName" label="Last name" rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <Form.Item name="phone" label="Phone">
        <Input />
      </Form.Item>
      {(
        [
          "line1",
          "line2",
          "city",
          "state",
          "postalCode",
          "countryCode",
        ] as const
      ).map((name) => (
        <Form.Item
          key={name}
          name={["address", name]}
          label={name.replace(/([A-Z])/g, " $1")}
          rules={name === "line2" ? [] : [{ required: true }]}
        >
          <Input />
        </Form.Item>
      ))}
      <Form.Item
        name="reason"
        label="Correction reason"
        rules={[{ required: true, min: 10, max: 1000 }]}
      >
        <Input.TextArea rows={3} />
      </Form.Item>
      {error && <Alert type="error" title={error} className="mb-3" />}
      <Button htmlType="submit" type="primary" loading={busy}>
        Save contact correction
      </Button>
    </Form>
  );
}
