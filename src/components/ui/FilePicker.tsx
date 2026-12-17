import React, { useId, useRef } from 'react';
import { cn } from '../../lib/cn';

/**
 * A file chooser as a design-system control.
 *
 * The platform draws its own "Choose file" button and an OS dialog that ignores every
 * token, so the input itself stays hidden and the whole dropzone is the control: it is a
 * real label for the hidden input, it takes focus, and it opens the picker on Enter or
 * Space as a button would.
 */
export function FilePicker({
  accept,
  onFile,
  disabled = false,
  title,
  hint,
  icon,
  className,
}: {
  accept?: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  title: string;
  hint?: string;
  icon?: React.ReactNode;
  className?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--canvas)] p-8 text-center transition-colors duration-150',
        disabled
          ? 'opacity-50'
          : 'cursor-pointer hover:border-[var(--accent)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20',
        className,
      )}
      onDragOver={(event) => {
        if (disabled) return;
        event.preventDefault();
      }}
      onDrop={(event) => {
        if (disabled) return;
        event.preventDefault();
        const file = event.dataTransfer.files?.[0];
        if (file) onFile(file);
      }}
      onClick={() => inputRef.current?.click()}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      {icon && <div className="mb-2 text-[var(--muted-foreground)]">{icon}</div>}
      <span className="text-xs font-medium text-[var(--foreground)]">{title}</span>
      {hint && <span className="mt-1 text-[11px] text-[var(--muted-foreground)]">{hint}</span>}
      <label htmlFor={inputId} className="sr-only">
        {title}
      </label>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}
