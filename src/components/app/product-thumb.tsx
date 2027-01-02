"use client";

import Image from "next/image";
import { useState } from "react";
import { Package } from "lucide-react";

import { cn } from "~/lib/utils";

export function ProductThumb({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground",
          className,
        )}
      >
        <Package className="size-5" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-md border bg-muted",
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes="96px"
        unoptimized
        className="object-cover"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
