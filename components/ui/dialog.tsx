"use client";

import { X } from "lucide-react";
import { Dialog as RadixDialog } from "radix-ui";
import { useRef, type ReactNode } from "react";

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /**
   * Destructive dialogs ignore Escape and outside clicks so an irreversible action is
   * never dismissed or confirmed by accident; the explicit Cancel button closes them.
   */
  destructive?: boolean;
  size?: "sm" | "md" | "lg";
};

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  destructive = false,
  size = "md",
}: DialogProps) {
  const content = useRef<HTMLDivElement>(null);
  const block = (event: Event) => {
    if (destructive) event.preventDefault();
  };
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay" />
        <RadixDialog.Content
          ref={content}
          className={`dialog dialog--${size}`}
          data-destructive={destructive || undefined}
          onOpenAutoFocus={(event) => {
            // A dialog that exists to collect one value starts on that field.
            const target = content.current?.querySelector<HTMLElement>("[data-autofocus]");
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
          onEscapeKeyDown={block}
          onPointerDownOutside={block}
          onInteractOutside={block}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <header className="dialog__header">
            <RadixDialog.Title className="dialog__title">{title}</RadixDialog.Title>
            {!destructive && (
              <RadixDialog.Close className="icon-button" aria-label="Close dialog">
                <X size={18} strokeWidth={1.75} aria-hidden="true" />
              </RadixDialog.Close>
            )}
          </header>
          {description && (
            <RadixDialog.Description className="dialog__description">
              {description}
            </RadixDialog.Description>
          )}
          {children && <div className="dialog__body">{children}</div>}
          {footer && <footer className="dialog__footer">{footer}</footer>}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
