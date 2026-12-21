import React, { useId, useRef } from 'react';
import { cn } from '@aqar/shared-utils';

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
          : 'hover:border-[var(--accent)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20',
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
    >
      {/* The dropzone itself is not a control: a focusable role=button wrapping the file input
          gave assistive technology two nested controls and one of them had no name. The visible
          area is the button, and the input stays a sibling. */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="flex w-full flex-col items-center justify-center gap-1 rounded-lg text-center cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        {icon && <div className="mb-2 text-[var(--muted-foreground)]">{icon}</div>}
        <span className="text-xs font-medium text-[var(--foreground)]">{title}</span>
        {hint && <span className="mt-1 text-2xs text-[var(--muted-foreground)]">{hint}</span>}
      </button>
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
