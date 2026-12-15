"use client";

import { CircleAlert, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { api, ApiRequestError } from "@/lib/client/api";

const CURRENCIES = ["ZAR", "USD", "EUR", "GBP", "BWP", "NAD"];

export function SetupForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiRequestError | null>(null);
  const [mismatch, setMismatch] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setPending(true);
    setError(null);
    try {
      await api("/api/auth/setup", {
        method: "POST",
        body: {
          email: String(form.get("email") ?? ""),
          password,
          accountLabel: String(form.get("accountLabel") ?? ""),
          currencyCode: String(form.get("currencyCode") ?? "ZAR"),
        },
      });
      router.replace("/import");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught : null);
      setPending(false);
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      {error && !error.fields.length && (
        <p className="notice" data-tone="danger" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          {error.message}
        </p>
      )}
      <Field
        label="Email"
        error={error?.fieldError("email")}
        hint="Used only to sign in on this machine."
      >
        {(props) => (
          <Input
            {...props}
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
          />
        )}
      </Field>
      <Field
        label="Password"
        error={error?.fieldError("password")}
        hint="At least 12 characters. A passphrase works well."
      >
        {(props) => (
          <Input
            {...props}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={256}
          />
        )}
      </Field>
      <Field label="Confirm password" error={mismatch ? "The passwords do not match." : undefined}>
        {(props) => (
          <Input
            {...props}
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            maxLength={256}
          />
        )}
      </Field>
      <div className="form-row">
        <Field label="First account name" error={error?.fieldError("accountLabel")}>
          {(props) => (
            <Input
              {...props}
              name="accountLabel"
              defaultValue="Everyday account"
              required
              maxLength={80}
            />
          )}
        </Field>
        <Field label="Currency" hint="Shown everywhere for this account. No conversion.">
          {(props) => (
            <Select {...props} name="currencyCode" defaultValue="ZAR">
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={pending}
        icon={<ShieldCheck aria-hidden="true" />}
      >
        Create my local ledger
      </Button>
    </form>
  );
}
