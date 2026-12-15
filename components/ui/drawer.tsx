"use client";

import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import type { ReactNode } from "react";

/** Side sheet built on the accessible dialog primitive (focus trap, Escape to close). */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  side = "right",
  children,
  footer,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  side?: "left" | "right";
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay" />
        <RadixDialog.Content
          className={["drawer", `drawer--${side}`, className].filter(Boolean).join(" ")}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <header className="drawer__header">
            <RadixDialog.Title className="drawer__title">{title}</RadixDialog.Title>
            <RadixDialog.Close className="icon-button" aria-label="Close panel">
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </RadixDialog.Close>
          </header>
          {description && (
            <RadixDialog.Description className="drawer__description">
              {description}
            </RadixDialog.Description>
          )}
          <div className="drawer__body">{children}</div>
          {footer && <footer className="drawer__footer">{footer}</footer>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
