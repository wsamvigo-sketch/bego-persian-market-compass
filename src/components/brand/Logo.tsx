import { cn } from "@/lib/utils";

/** BegoChand mark: a speech bubble ("بگو") holding rising price bars ("چند"), with a gold coin dot. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9 shrink-0", className)} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="var(--logo-bg)" />
      <path
        d="M14 10h12a6 6 0 0 1 6 6v5a6 6 0 0 1-6 6h-.5l2 5.5-7-5.5H14a6 6 0 0 1-6-6v-5a6 6 0 0 1 6-6z"
        fill="var(--teal)"
      />
      <rect x="13.5" y="19" width="3" height="4.5" rx="1.5" fill="var(--logo-bg)" />
      <rect x="18.5" y="16.5" width="3" height="7" rx="1.5" fill="var(--logo-bg)" />
      <rect x="23.5" y="13.5" width="3" height="10" rx="1.5" fill="var(--logo-bg)" />
      <circle cx="32" cy="9" r="4" fill="var(--gold)" stroke="var(--logo-bg)" strokeWidth="2" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-xl font-extrabold tracking-tight">
        بگو<span className="text-teal-strong">چند</span>
      </span>
    </span>
  );
}
