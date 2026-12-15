"use client";

import { CircleCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { api, ApiRequestError } from "@/lib/client/api";
import { describeCounts, type DataCountsJson } from "./counts";

export const CONFIRMATION_PHRASE = "delete my data";

/**
 * Deletes the owner profile and everything in it. The dialog lists exactly what will go,
 * asks for the phrase and the password (both checked again on the server), and the
 * screen then shows what was removed.
 */
export function DeleteSection({ counts }: { counts: DataCountsJson }) {
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ phrase?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState<DataCountsJson | null>(null);
  const matches = phrase.trim().toLowerCase() === CONFIRMATION_PHRASE;

  function close() {
    setOpen(false);
    setPhrase("");
    setPassword("");
    setErrors({});
    setError(null);
  }

  async function confirm() {
    if (!password) {
      setErrors({ password: "Enter your password" });
      return;
    }
    setDeleting(true);
    setError(null);
    setErrors({});
    try {
      const { data } = await api<{ deleted: DataCountsJson }>("/api/account", {
        method: "DELETE",
        body: { confirmation: phrase, password },
      });
      setOpen(false);
      setDeleted(data.deleted);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "invalid_password") {
        setErrors({ password: "That password is not correct" });
      } else if (err instanceof ApiRequestError && err.code === "confirmation_mismatch") {
        setErrors({ phrase: `Type “${CONFIRMATION_PHRASE}” exactly` });
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Could not delete your data.");
      }
    } finally {
      setDeleting(false);
    }
  }

  if (deleted) {
    return (
      <section className="settings-section danger-zone" aria-labelledby="deleted-title">
        <div className="deleted-summary" role="status">
          <CircleCheck size={28} strokeWidth={1.5} aria-hidden="true" />
          <h2 id="deleted-title" className="section-title">
            Everything has been deleted
          </h2>
          <p>This browser is signed out. Vantage removed:</p>
          <ul>
            {describeCounts(deleted).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="muted">
            One entry remains in the activity log saying that a profile was deleted, with these
            counts and no other detail.
          </p>
          <a className="btn btn--primary btn--md" href="/setup">
            <span>Set up Vantage again</span>
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="settings-section danger-zone" aria-labelledby="delete-title">
      <header className="settings-section__header">
        <div>
          <h2 id="delete-title" className="section-title">
            Delete everything
          </h2>
          <p className="muted settings-section__lede">
            Permanently remove your profile and all of its data from this computer. Export first if
            you want a copy.
          </p>
        </div>
        <Button
          variant="danger"
          icon={<Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setOpen(true)}
        >
          Delete everything…
        </Button>
      </header>

      {open && (
        <Dialog
          open
          destructive
          onOpenChange={(next) => !next && close()}
          title="Delete everything?"
          description="This can’t be undone. There is no backup inside Vantage to restore from."
          footer={
            <>
              <Button variant="ghost" onClick={close}>
                Keep my data
              </Button>
              <Button variant="danger" disabled={!matches} loading={deleting} onClick={confirm}>
                Delete everything
              </Button>
            </>
          }
        >
          <form
            className="stack"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (matches) void confirm();
            }}
          >
            {error && (
              <p className="notice" data-tone="danger" role="alert">
                {error}
              </p>
            )}
            <div>
              <p className="delete-list__title">This permanently deletes:</p>
              <ul className="delete-list">
                {describeCounts(counts).map((line) => (
                  <li key={line}>{line}</li>
                ))}
                <li>your sign-in details</li>
              </ul>
            </div>
            <Field label={`Type “${CONFIRMATION_PHRASE}” to confirm`} error={errors.phrase}>
              {(props) => (
                <Input
                  {...props}
                  data-autofocus
                  autoComplete="off"
                  spellCheck={false}
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                />
              )}
            </Field>
            <Field label="Your password" error={errors.password}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </Field>
          </form>
        </Dialog>
      )}
    </section>
  );
}
