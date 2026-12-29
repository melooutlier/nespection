import { cn } from "@/lib/utils";

export type StatusBadgeTone =
  | "emerald"
  | "amber"
  | "sky"
  | "slate"
  | "rose"
  | "violet";

const TONE_STYLES: Record<StatusBadgeTone, { badge: string; dot: string }> = {
  emerald: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    dot: "bg-emerald-500",
  },
  amber: {
    badge: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    dot: "bg-amber-500",
  },
  sky: {
    badge: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
    dot: "bg-sky-500",
  },
  rose: {
    badge: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
    dot: "bg-rose-500",
  },
  violet: {
    badge: "bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30",
    dot: "bg-violet-500",
  },
  slate: {
    badge: "bg-slate-100 text-slate-600 border-slate-200/80 dark:bg-slate-500/15 dark:text-slate-300 dark:border-slate-500/30",
    dot: "bg-slate-400",
  },
};

export interface StatusBadgeProps {
  label: string;
  tone?: StatusBadgeTone;
  className?: string;
}

export function StatusBadge({ label, tone = "slate", className }: StatusBadgeProps) {
  const styles = TONE_STYLES[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-4",
        styles.badge,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", styles.dot)} />
      {label}
    </span>
  );
}
