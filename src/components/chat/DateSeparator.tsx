interface DateSeparatorProps {
  label: string;
}

export function DateSeparator({ label }: DateSeparatorProps) {
  return (
    <div className="flex justify-center my-3.5">
      <span className="px-3.5 py-1 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-secondary)] shadow-xs">
        {label}
      </span>
    </div>
  );
}
