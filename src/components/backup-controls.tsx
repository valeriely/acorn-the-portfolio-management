"use client";

import { useRef, useState } from "react";
import { useAction, usePortfolio } from "./data-context";
import { Download, Upload } from "./ui/icons";
import { Modal } from "./ui/modal";
import { useToast } from "./ui/toast";

interface Pending {
  fileName: string;
  body: unknown;
  exportedAt?: string;
  holdings: number;
  transactions: number;
  grants: number;
}

function count(value: unknown) {
  return Array.isArray(value) ? value.length : 0;
}

/** Sidebar controls: download everything as one file, or load such a file back in. */
export function BackupControls() {
  const { store } = usePortfolio();
  const { run, pending } = useAction();
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Pending | null>(null);

  // Reads the chosen file in the browser first, so the confirmation can say
  // exactly what is about to replace what — before anything is sent.
  const onFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    try {
      const body = JSON.parse(await file.text()) as Record<string, unknown>;
      const data = (body.app === "acorn" && body.data ? body.data : body) as Record<string, unknown>;
      if (!Array.isArray(data.instruments) || !Array.isArray(data.transactions)) {
        throw new Error("no data");
      }
      setPreview({
        fileName: file.name,
        body,
        exportedAt: typeof body.exportedAt === "string" ? body.exportedAt : undefined,
        holdings: count(data.instruments),
        transactions: count(data.transactions),
        grants: count(data.grants),
      });
    } catch {
      toast.error("That file isn't an Acorn backup. Choose a file you exported from Acorn.");
    }
  };

  const confirmImport = async () => {
    if (!preview) return;
    const done = await run((send) => send("/api/backup", "POST", preview.body), {
      success: "Backup imported",
    });
    if (done) setPreview(null);
  };

  return (
    <div className="px-1">
      <p className="sidebar-optional mb-2 text-[13px] text-[#7E8296]">Your data</p>
      <div className="grid grid-cols-2 gap-1.5">
        <a href="/api/backup" download className="btn h-7 text-[12px]" title="Download all your data as one file">
          <Download />
          Export
        </a>
        <button
          type="button"
          className="btn h-7 text-[12px]"
          onClick={() => fileInput.current?.click()}
          title="Load data from a backup file"
        >
          <Upload />
          Import
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />

      <Modal
        open={Boolean(preview)}
        onClose={() => !pending && setPreview(null)}
        title="Import this backup?"
        width={480}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)} disabled={pending}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void confirmImport()} disabled={pending}>
              {pending ? "Importing…" : "Replace my data"}
            </button>
          </>
        }
      >
        {preview && (
          <div className="text-[12.5px] leading-relaxed text-ink-2">
            <p className="truncate font-medium text-ink">{preview.fileName}</p>
            {preview.exportedAt && (
              <p className="text-ink-3">
                Exported{" "}
                {new Date(preview.exportedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
              </p>
            )}

            <dl className="mt-4 grid grid-cols-[1fr_auto_auto] gap-x-6 gap-y-1.5 tnum">
              <span />
              <span className="text-right text-[11px] text-ink-4">Now</span>
              <span className="text-right text-[11px] text-ink-4">After import</span>
              <dt>Holdings</dt>
              <dd className="text-right text-ink-3">{store?.instruments.length ?? 0}</dd>
              <dd className="text-right text-ink">{preview.holdings}</dd>
              <dt>Transactions</dt>
              <dd className="text-right text-ink-3">{store?.transactions.length ?? 0}</dd>
              <dd className="text-right text-ink">{preview.transactions}</dd>
              <dt>RSU grants</dt>
              <dd className="text-right text-ink-3">{store?.grants.length ?? 0}</dd>
              <dd className="text-right text-ink">{preview.grants}</dd>
            </dl>

            <p className="mt-4 text-ink-3">
              Everything currently in Acorn will be replaced by this file. A copy of your current data is saved in
              the <code className="text-ink-2">data/backups</code> folder first, just in case.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
