"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Keeps directory rows compact, while never hiding a long service description without an explicit control. */
export function DirectoryDescription({ text, moreLabel, lessLabel }: {
  text: string;
  moreLabel: string;
  lessLabel: string;
}) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);

  const measure = useCallback(() => {
    const element = paragraph.current;
    if (!element || expanded) return;
    setCanExpand(element.scrollHeight > element.clientHeight + 1);
  }, [expanded]);

  useEffect(() => {
    measure();
    const element = paragraph.current;
    if (!element || expanded) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [expanded, measure, text]);

  return (
    <div className="mt-2 max-w-3xl">
      <p ref={paragraph} className={cn("text-sm leading-relaxed", !expanded && "line-clamp-2")} dir="auto">
        {text}
      </p>
      {canExpand || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="mt-1 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {expanded ? lessLabel : moreLabel}
          <ChevronDownIcon className={cn("size-3.5 transition-transform", expanded && "rotate-180")} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
