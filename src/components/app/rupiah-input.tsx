"use client";

import type * as React from "react";

import { Input } from "~/components/ui/input";
import { formatRupiahInput } from "~/lib/format";
import { cn } from "~/lib/utils";

export function RupiahInput({
  id,
  value,
  onValueChange,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange"> & {
  value: string | number | null | undefined;
  onValueChange: (rawDigits: string) => void;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
        Rp
      </span>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={formatRupiahInput(value)}
        onChange={(event) => {
          const digits = event.target.value
            .replace(/\D/g, "")
            .replace(/^0+(?=\d)/, "");
          onValueChange(digits);
        }}
        className={cn("pl-9 tabular-nums", className)}
        {...props}
      />
    </div>
  );
}
