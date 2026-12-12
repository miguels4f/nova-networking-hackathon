"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** Disabled while the form is sending, so a double click submits once. */
export function SubmitButton({
  children,
  pending,
  className,
  disabled,
  name,
  value,
}: {
  children: ReactNode;
  pending?: string;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  return (
    <button type="submit" className={className} disabled={disabled || status.pending} name={name} value={value}>
      {status.pending && pending ? pending : children}
    </button>
  );
}
