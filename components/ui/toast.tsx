"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { Toast as RadixToast } from "radix-ui";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type Tone = "info" | "success" | "error";
type ToastItem = { id: number; title: string; description?: string; tone: Tone };
type ShowToast = (toast: Omit<ToastItem, "id">) => void;

const ToastContext = createContext<ShowToast | null>(null);

const icons = { info: Info, success: CircleCheck, error: CircleAlert } as const;

/**
 * Toasts are for supplementary status only. Anything the user must act on is shown
 * inline in the page, never solely in a toast.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback<ShowToast>((toast) => {
    setItems((current) => [...current.slice(-2), { ...toast, id: Date.now() + Math.random() }]);
  }, []);
  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      <RadixToast.Provider swipeDirection="right" duration={5000}>
        {children}
        {items.map((item) => {
          const Icon = icons[item.tone];
          return (
            <RadixToast.Root
              key={item.id}
              className="toast"
              data-tone={item.tone}
              type={item.tone === "error" ? "foreground" : "background"}
              onOpenChange={(open) => {
                if (!open) setItems((current) => current.filter((t) => t.id !== item.id));
              }}
            >
              <Icon className="toast__icon" size={18} strokeWidth={1.75} aria-hidden="true" />
              <div>
                <RadixToast.Title className="toast__title">{item.title}</RadixToast.Title>
                {item.description && (
                  <RadixToast.Description className="toast__description">
                    {item.description}
                  </RadixToast.Description>
                )}
              </div>
              <RadixToast.Close className="icon-button" aria-label="Dismiss notification">
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </RadixToast.Close>
            </RadixToast.Root>
          );
        })}
        <RadixToast.Viewport className="toast-viewport" />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>");
  return context;
}
