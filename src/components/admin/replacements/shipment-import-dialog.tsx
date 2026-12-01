"use client";
import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Progress as ProgressBar,
  Table,
  Typography,
} from "antd";
import {
  replacementRequest,
  replacementDownload,
  type Preview,
  type Progress,
} from "@/lib/replacement-api-client";
const STORAGE = "koi_replacement_import";
export default function ShipmentImportDialog({
  onFinished,
}: {
  onFinished: () => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [job, setJob] = useState<Progress | null>(null);
  const [id, setId] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const saved = sessionStorage.getItem(STORAGE);
        if (saved) setId(saved);
      } catch {
        setError("Saved import access is unavailable in this browser.");
      }
    });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!id) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await replacementRequest<Progress>(
          `/admin/replacement-shipment-imports/${id}`,
        );
        if (!active) return;
        setJob(result);
        setError("");
        if (result.status === "completed") {
          sessionStorage.removeItem(STORAGE);
          onFinished();
        } else timer = setTimeout(poll, 3000);
      } catch (e) {
        if (active)
          setError(e instanceof Error ? e.message : "Unable to load import.");
      }
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, onFinished]);
  async function upload(file: File) {
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("File exceeds 2 MiB.");
      const result = await replacementRequest<Preview>(
        "/admin/replacement-shipment-imports/preview",
        { csv: await file.text() },
      );
      setPreview(result);
      setKey(crypto.randomUUID());
      setJob(null);
      setId("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      await replacementRequest(
        `/admin/replacement-shipment-imports/${preview.id}/commit`,
        {},
        "POST",
        key,
      );
      sessionStorage.setItem(STORAGE, preview.id);
      setId(preview.id);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Commit failed.");
    } finally {
      setBusy(false);
    }
  }
  const valid = preview?.rows.filter((r) => r.valid).length ?? 0;
  return (
    <div className="space-y-4">
      <Alert
        type="info"
        title="Previewing does not record any shipments. Only Confirm valid rows starts processing. Jobs continue after closing this window."
      />
      <Button
        onClick={() => {
          void replacementDownload(
            "/admin/replacement-shipment-template",
            "replacement-import-template.csv",
          ).catch((e) => setError(e.message));
        }}
      >
        Download blank template
      </Button>
      <label className="block">
        Upload tracking CSV
        <input
          className="block mt-2 w-full rounded border border-slate-200 p-2 text-sm"
          type="file"
          accept=".csv,text/csv"
          disabled={busy || Boolean(id && job?.status !== "completed")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
      </label>
      {error && (
        <Alert
          type="error"
          title={error}
          action={
            id ? (
              <Button
                onClick={() => {
                  const value = id;
                  setId("");
                  setTimeout(() => setId(value), 0);
                }}
              >
                Retry status
              </Button>
            ) : undefined
          }
        />
      )}
      {preview && (
        <>
          <Typography.Paragraph>
            {valid} valid · {preview.rows.length - valid} invalid · expires{" "}
            {new Date(preview.expiresAt).toLocaleString()}
          </Typography.Paragraph>
          <Table
            size="small"
            rowKey="rowNumber"
            dataSource={preview.rows}
            pagination={{ pageSize: 8 }}
            columns={[
              { title: "Row", dataIndex: "rowNumber" },
              { title: "Case", dataIndex: "caseReference" },
              {
                title: "Result",
                render: (_, row) => (row.valid ? "Ready" : row.errorCode),
              },
            ]}
          />
          <Button
            onClick={() => {
              void replacementDownload(
                `/admin/replacement-shipment-imports/${preview.id}/results`,
                "replacement-preview-results.csv",
              ).catch((e) => setError(e.message));
            }}
          >
            Download validation results
          </Button>
          <Button
            type="primary"
            loading={busy}
            disabled={!valid}
            onClick={() => void commit()}
          >
            Confirm {valid} valid rows
          </Button>
        </>
      )}
      {job && (
        <>
          <Typography.Paragraph>
            Import {job.id} · {job.status}
          </Typography.Paragraph>
          <ProgressBar
            percent={
              job.total ? Math.round((job.completed / job.total) * 100) : 0
            }
          />
          <Table
            size="small"
            rowKey="rowNumber"
            dataSource={job.rows}
            pagination={{ pageSize: 8 }}
            columns={[
              { title: "Row", dataIndex: "rowNumber" },
              { title: "Outcome", dataIndex: "outcome" },
              { title: "Error", dataIndex: "errorCode" },
            ]}
          />
          <Button
            onClick={() => {
              void replacementDownload(
                `/admin/replacement-shipment-imports/${id}/results`,
                "replacement-import-results.csv",
              ).catch((e) => setError(e.message));
            }}
          >
            Download row results
          </Button>
        </>
      )}
    </div>
  );
}
