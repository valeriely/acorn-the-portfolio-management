"use client";

import { useRef, useState, type ReactNode } from "react";
import { useAction, usePortfolio } from "./data-context";
import { AI_PROMPT, TEMPLATE_FILENAME } from "@/lib/import-template";
import { Check, Download, Upload } from "./ui/icons";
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
  // The Import dialog: pick where the data comes from, then (for a
  // spreadsheet) a short guided checklist.
  const [importView, setImportView] = useState<"closed" | "choose" | "spreadsheet">("closed");
  const [copied, setCopied] = useState(false);

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy that. Select the message and copy it yourself.");
    }
  };

  // Reads the chosen file in the browser first, so the confirmation can say
  // exactly what is about to replace what — before anything is sent.
  const onFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    setImportView("closed");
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
      toast.error("That isn't an Acorn file. To bring in a spreadsheet, click Import and choose \"From a spreadsheet\".");
    }
  };

  const confirmImport = async () => {
    if (!preview) return;
    const done = await run(async (send) => {
      const result = await send<{ fxFilled?: number }>("/api/backup", "POST", preview.body);
      const n = result?.fxFilled ?? 0;
      toast.success(
        n > 0
          ? `Imported. ${n} transaction${n === 1 ? " was" : "s were"} missing an exchange rate, so Acorn looked up the real one for that day and noted it on the transaction.`
          : "Backup imported",
      );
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
          onClick={() => setImportView("choose")}
          title="Bring in data from a backup or a spreadsheet"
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
        open={importView !== "closed"}
        onClose={() => setImportView("closed")}
        title={importView === "spreadsheet" ? "Import a spreadsheet" : "Import data"}
        width={500}
        footer={
          importView === "spreadsheet" ? (
            <button type="button" className="btn btn-ghost mr-auto" onClick={() => setImportView("choose")}>
              ← Back
            </button>
          ) : undefined
        }
      >
        {importView === "choose" ? (
          <div className="text-[13px] leading-relaxed text-ink-2">
            <p>Where&rsquo;s your data coming from?</p>
            <div className="mt-4 flex flex-col gap-2.5">
              <ImportChoice
                icon={<FileIcon />}
                title="From an Acorn file"
                description="A backup you exported from Acorn, or a file an AI made for you."
                onClick={() => fileInput.current?.click()}
              />
              <ImportChoice
                icon={<SheetIcon />}
                title="From a spreadsheet"
                description="Excel, Google Sheets, CSV or broker statements. An AI chat converts it for you in a few minutes."
                onClick={() => setImportView("spreadsheet")}
              />
            </div>
            <p className="mt-4 text-[12px] text-ink-3">
              Note: importing always replaces your existing data with the imported data.
            </p>
          </div>
        ) : (
          <div className="text-[13px] leading-relaxed text-ink-2">
            <p>An AI chat can turn your spreadsheet into a file Acorn understands. Three steps:</p>
            <ol className="mt-4 flex flex-col">
              <Step n={1} title="Download the template" note="It shows the AI exactly what Acorn needs.">
                <a href="/api/template" download={TEMPLATE_FILENAME} className="btn h-8 text-[12.5px]">
                  <Download />
                  Download template
                </a>
              </Step>
              <Step
                n={2}
                title="Ask an AI chat to fill it in"
                note="Attach the template and your spreadsheet, then paste this message:"
              >
                <div className="rounded-lg border border-line bg-white/[0.02] p-3">
                  <p className="select-all text-[12.5px] text-ink-2">{AI_PROMPT}</p>
                  <button type="button" className="btn mt-2.5 h-8 text-[12.5px]" onClick={() => void copyPrompt()}>
                    {copied ? (
                      <>
                        <Check /> Copied
                      </>
                    ) : (
                      "Copy message"
                    )}
                  </button>
                </div>
              </Step>
              <Step
                n={3}
                title="Import the file it gives you"
                note="Save its reply as a .json file and choose it here. If Acorn spots a problem, paste the message back to the AI to fix."
                last
              >
                <button type="button" className="btn btn-primary h-8 text-[12.5px]" onClick={() => fileInput.current?.click()}>
                  <Upload />
                  Choose file
                </button>
              </Step>
            </ol>
            <p className="mt-2 text-[12px] text-ink-3">
              Note: importing always replaces your existing data with the imported data.
            </p>
          </div>
        )}
      </Modal>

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

/** One way to import, as a big clickable row. */
function ImportChoice({
  icon,
  title,
  description,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3.5 rounded-xl border border-line p-4 text-left transition-colors hover:border-line-strong hover:bg-white/[0.03]"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-white/[0.03] text-ink-2 group-hover:text-ink">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[12.5px] text-ink-3">{description}</span>
      </span>
      <span className="text-ink-3 group-hover:text-ink" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** A numbered step with its action right underneath, joined to the next by a line. */
function Step({
  n,
  title,
  note,
  last,
  children,
}: {
  n: number;
  title: string;
  note: string;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3.5">
      <span className="flex flex-col items-center">
        <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[12px] font-medium text-ink">
          {n}
        </span>
        {!last && <span className="my-1 w-px flex-1 bg-line" aria-hidden="true" />}
      </span>
      <div className={`min-w-0 flex-1 ${last ? "pb-2" : "pb-5"}`}>
        <p className="text-[14px] font-medium leading-6 text-ink">{title}</p>
        <p className="mt-0.5 text-[12.5px] text-ink-3">{note}</p>
        <div className="mt-2.5">{children}</div>
      </div>
    </li>
  );
}

const FileIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" className="h-[18px] w-[18px]" aria-hidden="true">
    <path d="M5 2.75h6.5L15.25 6.5v10.75H5z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M11.25 2.75V6.75h4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

const SheetIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" className="h-[18px] w-[18px]" aria-hidden="true">
    <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
    <path d="M2.75 8h14.5M2.75 12h14.5M8 3.75v12.5" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);
