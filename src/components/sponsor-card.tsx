"use client";

import { useEffect, useRef, useState } from "react";
import type { Pose } from "@/lib/pose";

export function SponsorCard({
  pose,
  viewer,
  onClose,
  onDwell,
}: {
  pose: Pose;
  viewer?: { name: string | null; avatar: string | null; display: string } | null;
  onClose: () => void;
  onDwell: (ms: number) => void;
}) {
  const [copied, setCopied] = useState(false);
  const onDwellRef = useRef(onDwell);
  onDwellRef.current = onDwell;

  useEffect(() => {
    const opened = performance.now();
    return () => onDwellRef.current(performance.now() - opened);
  }, []);

  const href = pose.clickUrl.startsWith("/") ? pose.clickUrl : pose.clickUrl;

  return (
    <aside className="glass pointer-events-auto absolute bottom-28 right-3 left-3 z-20 max-h-[50dvh] overflow-auto p-4 sm:left-auto sm:w-80">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-200">Sponsored</p>
        <button type="button" className="text-xs text-white/50 hover:text-white" onClick={onClose}>
          Close
        </button>
      </div>
      {pose.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pose.imageUrl} alt="" className="mt-3 aspect-[2/1] w-full rounded-xl object-cover" />
      )}
      {viewer && (
        <div className="mt-3 flex items-center gap-2">
          {viewer.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={viewer.avatar} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full bg-white/10" />
          ) : null}
          <p className="text-xs text-white/60">
            Signed in as {viewer.name || `@${viewer.display}`}
          </p>
        </div>
      )}
      <h2 className="mt-3 font-display text-2xl leading-none">{pose.advertiser}</h2>
      <p className="mt-2 text-sm text-white/75">{pose.headline}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className="btn-primary inline-flex h-9 items-center rounded-xl px-3 text-sm font-semibold" href={href} target={href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
          Visit
        </a>
        {pose.discountCode && (
          <button
            type="button"
            className="h-9 rounded-xl border border-white/15 px-3 text-sm"
            onClick={() => {
              void navigator.clipboard.writeText(pose.discountCode ?? "").then(() => setCopied(true));
            }}
          >
            {copied ? "Copied" : pose.discountCode}
          </button>
        )}
      </div>
    </aside>
  );
}
