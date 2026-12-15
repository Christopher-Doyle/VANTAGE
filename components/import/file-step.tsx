"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useId, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import type { AccountOption } from "./types";

const MAX_BYTES = 10 * 1024 * 1024;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileStep({
  accounts,
  accountId,
  onAccountChange,
  file,
  onFile,
  onContinue,
  busy,
}: {
  accounts: AccountOption[];
  accountId: string;
  onAccountChange: (id: string) => void;
  file: File | null;
  onFile: (file: File | null) => void;
  onContinue: () => void;
  busy: boolean;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  function accept(candidate: File | undefined) {
    if (!candidate) return;
    if (candidate.size > MAX_BYTES) {
      setLocalError("This file is larger than 10 MB. Export a shorter date range and try again.");
      onFile(null);
      return;
    }
    if (candidate.size === 0) {
      setLocalError("This file is empty.");
      onFile(null);
      return;
    }
    setLocalError(null);
    onFile(candidate);
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    accept(event.dataTransfer.files[0]);
  }

  return (
    <div className="stack">
      {accounts.length > 1 && (
        <Field label="Import into account">
          {(props) => (
            <Select
              {...props}
              value={accountId}
              onChange={(event) => onAccountChange(event.target.value)}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label} ({account.currency})
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}

      <div>
        <input
          id={inputId}
          className="dropzone__input"
          type="file"
          accept=".csv,text/csv,text/plain"
          aria-describedby={`${inputId}-hint${localError ? ` ${inputId}-error` : ""}`}
          onChange={(event) => accept(event.target.files?.[0])}
        />
        <label
          htmlFor={inputId}
          className="dropzone"
          data-dragging={dragging || undefined}
          data-filled={file ? true : undefined}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          {file ? (
            <FileSpreadsheet aria-hidden="true" size={28} strokeWidth={1.5} />
          ) : (
            <Upload aria-hidden="true" size={28} strokeWidth={1.5} />
          )}
          <span className="dropzone__title">
            {file ? file.name : "Drop a statement CSV here, or choose a file"}
          </span>
          <span className="dropzone__meta" id={`${inputId}-hint`}>
            {file
              ? `${formatSize(file.size)}. Read by VANTAGE on this computer; the file itself is not kept.`
              : "A CSV exported from your bank, up to 10 MB. It is read on this computer and not kept."}
          </span>
        </label>
        {localError && (
          <p className="field__error" id={`${inputId}-error`} role="alert">
            {localError}
          </p>
        )}
      </div>

      <div className="wizard__actions">
        <Button variant="primary" onClick={onContinue} disabled={!file} loading={busy}>
          Read file
        </Button>
      </div>
    </div>
  );
}
