"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { api, ApiRequestError } from "@/lib/client/api";
import type { ColumnMapping } from "@/lib/domain/statement";
import { CommitStep, DoneStep } from "./commit-step";
import { FileStep } from "./file-step";
import { MappingStep } from "./mapping-step";
import { PreviewStep } from "./preview-step";
import { ReviewStep } from "./review-step";
import { Stepper, STEPS } from "./stepper";
import type { AccountOption, CommitJson, Decision, PreviewJson } from "./types";

type Step = 0 | 1 | 2 | 3 | 4 | 5;

const FALLBACK_MAPPING: ColumnMapping = {
  hasHeader: true,
  dateColumn: 0,
  dateFormat: "YYYY-MM-DD",
  descriptionColumn: 1,
  referenceColumn: null,
  amountMode: "signed",
  amountColumn: 2,
  debitColumn: null,
  creditColumn: null,
  decimalSeparator: ".",
  invertSign: false,
};

function newKey(): string {
  return crypto.randomUUID();
}

/**
 * The five-step import: choose a file, map columns, preview, review duplicates, import.
 * The file stays in the browser between steps and is re-sent for each server check; the
 * server stores nothing until the final step.
 */
export function ImportWizard({
  accounts,
  initialAccountId,
  isDemo,
}: {
  accounts: AccountOption[];
  initialAccountId: string;
  isDemo: boolean;
}) {
  const toast = useToast();
  const [step, setStep] = useState<Step>(0);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewJson | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>(FALLBACK_MAPPING);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [outcome, setOutcome] = useState<CommitJson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One key per set of choices: a retry after a network failure reuses it, so the server
  // can return the earlier outcome instead of importing twice.
  const keyRef = useRef<string>(newKey());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef<Step>(0);

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0]!;

  // Move focus to the new step heading after a step change (not on first load), so
  // keyboard and screen-reader users land on the content that just appeared.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  function go(next: Step) {
    setError(null);
    setStep(next);
  }

  function resetKey() {
    keyRef.current = newKey();
  }

  function describe(err: unknown): string {
    if (err instanceof ApiRequestError) {
      if (err.status === 409 && err.code === "idempotency_conflict") {
        resetKey();
      }
      return err.correlationId && err.status >= 500
        ? `${err.message} (reference ${err.correlationId.slice(0, 8)})`
        : err.message;
    }
    return "Something went wrong. Try again.";
  }

  async function requestPreview(withMapping: ColumnMapping | null): Promise<PreviewJson | null> {
    if (!file) return null;
    const form = new FormData();
    form.set("file", file);
    form.set("accountId", account.id);
    if (withMapping) form.set("mapping", JSON.stringify(withMapping));
    setBusy(true);
    setError(null);
    try {
      const { data } = await api<PreviewJson>("/api/import/preview", { method: "POST", form });
      return data;
    } catch (err) {
      setError(describe(err));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function readFile() {
    const data = await requestPreview(null);
    if (!data) return;
    setPreview(data);
    setMapping(data.mapping ?? { ...FALLBACK_MAPPING, hasHeader: data.header !== null });
    setDecisions({});
    resetKey();
    go(1);
  }

  async function applyMapping() {
    const data = await requestPreview(mapping);
    if (!data) return;
    setPreview(data);
    setDecisions({});
    resetKey();
    go(2);
  }

  async function commit() {
    if (!file || !preview) return;
    const form = new FormData();
    form.set("file", file);
    form.set("accountId", account.id);
    form.set("mapping", JSON.stringify(mapping));
    form.set("decisions", JSON.stringify(decisions));
    form.set("idempotencyKey", keyRef.current);
    setBusy(true);
    setError(null);
    try {
      const { data } = await api<CommitJson>("/api/import/commit", { method: "POST", form });
      setOutcome(data);
      toast({ tone: "success", title: "Import complete" });
      go(5);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setFile(null);
    setPreview(null);
    setDecisions({});
    setOutcome(null);
    resetKey();
    go(0);
  }

  const title = step === 5 ? "Import finished" : STEPS[step];

  return (
    <section className="wizard" aria-labelledby="wizard-step-title">
      <Stepper current={Math.min(step, 4)} />
      <div className="wizard__panel">
        <h2 id="wizard-step-title" className="wizard__title" ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {error && (
          <p className="notice" data-tone="danger" role="alert">
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            {error}
          </p>
        )}

        {step === 0 && (
          <FileStep
            accounts={accounts}
            accountId={account.id}
            onAccountChange={setAccountId}
            file={file}
            onFile={(next) => {
              setFile(next);
              setPreview(null);
              setError(null);
            }}
            onContinue={readFile}
            busy={busy}
          />
        )}
        {step === 1 && preview && (
          <MappingStep
            preview={preview}
            mapping={mapping}
            onChange={setMapping}
            currency={account.currency}
            onBack={() => go(0)}
            onContinue={applyMapping}
            busy={busy}
          />
        )}
        {step === 2 && preview?.plan && (
          <PreviewStep
            preview={preview}
            currency={account.currency}
            onBack={() => go(1)}
            onContinue={() => go(3)}
          />
        )}
        {step === 3 && preview?.plan && (
          <ReviewStep
            preview={preview}
            decisions={decisions}
            onDecide={(lines, decision) => {
              resetKey();
              setDecisions((current) => {
                const next = { ...current };
                for (const line of lines) next[line] = decision;
                return next;
              });
            }}
            currency={account.currency}
            onBack={() => go(2)}
            onContinue={() => go(4)}
          />
        )}
        {step === 4 && preview?.plan && (
          <CommitStep
            preview={preview}
            decisions={decisions}
            accountLabel={account.label}
            isDemo={isDemo}
            onBack={() => go(3)}
            onCommit={commit}
            busy={busy}
          />
        )}
        {step === 5 && outcome && <DoneStep outcome={outcome} onAgain={startOver} />}
      </div>
    </section>
  );
}
