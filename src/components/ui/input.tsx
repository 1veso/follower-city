import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-base text-white outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-cyan-200/70 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
