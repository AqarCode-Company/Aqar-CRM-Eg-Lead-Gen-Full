import React from 'react';
import { cn } from '@aqar/shared-utils';
import { Select } from './Primitives';

/**
 * The controls that were missing from the set: checkbox, radio, switch and a date field.
 *
 * They live here for the same reason every other control does. The platform draws its own checkbox and
 * radio in the operating system's colours, its own switch, and its own date grid; none of those follow
 * our tokens, our RTL layout or our spacing scale, and each browser draws them differently. These are the
 * same shape as the rest of the set: a forwardRef, the app's classes, and no browser chrome.
 */

/** A checkbox with its label, the box drawn by us and the native input kept for the keyboard and AT. */
export const Checkbox = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode; hint?: React.ReactNode }
>(function Checkbox({ label, hint, className = '', disabled, ...props }, ref) {
  return (
    <label
      className={cn(
        'group flex items-start gap-2 text-sm text-[var(--foreground)]',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <span className="relative mt-0.5 grid size-4 shrink-0 place-items-center">
        <input
          ref={ref}
          type="checkbox"
          disabled={disabled}
          className="peer size-4 appearance-none rounded-[var(--radius-xs)] border border-[var(--input)] bg-[var(--canvas)] transition-colors duration-150 checked:border-[var(--accent)] checked:bg-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed"
          {...props}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 12 12"
          className="pointer-events-none absolute size-3 text-[var(--accent-foreground)] opacity-0 peer-checked:opacity-100"
        >
          <path d="M2.5 6.5 5 9l4.5-5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block leading-relaxed">{label}</span>
        {hint ? <span className="block text-xs leading-normal text-[var(--muted-foreground)]">{hint}</span> : null}
      </span>
    </label>
  );
});

/** One choice in a group. Its label wraps the control, so the whole row is the hit target. */
export const Radio = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode; hint?: React.ReactNode }
>(function Radio({ label, hint, className = '', disabled, ...props }, ref) {
  return (
    <label
      className={cn(
        'group flex items-start gap-2 text-sm text-[var(--foreground)]',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <span className="relative mt-0.5 grid size-4 shrink-0 place-items-center">
        <input
          ref={ref}
          type="radio"
          disabled={disabled}
          className="peer size-4 appearance-none rounded-full border border-[var(--input)] bg-[var(--canvas)] transition-colors duration-150 checked:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed"
          {...props}
        />
        <span className="pointer-events-none absolute size-2 rounded-full bg-[var(--accent)] opacity-0 peer-checked:opacity-100" />
      </span>
      <span className="min-w-0">
        <span className="block leading-relaxed">{label}</span>
        {hint ? <span className="block text-xs leading-normal text-[var(--muted-foreground)]">{hint}</span> : null}
      </span>
    </label>
  );
});

/** A group of radios with one name, so the arrow keys and the tab order behave like one control. */
export function RadioGroup({
  name,
  label,
  options,
  value,
  onChange,
  disabled,
  className = '',
}: {
  name: string;
  label?: string;
  options: Array<{ value: string; label: React.ReactNode; hint?: React.ReactNode; disabled?: boolean }>;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <fieldset className={cn('space-y-2', className)} disabled={disabled}>
      {label ? <legend className="mb-1 text-xs font-medium text-[var(--muted-foreground)]">{label}</legend> : null}
      {options.map((option) => (
        <Radio
          key={option.value}
          name={name}
          value={option.value}
          label={option.label}
          hint={option.hint}
          disabled={option.disabled}
          checked={value === option.value}
          onChange={() => onChange(option.value)}
        />
      ))}
    </fieldset>
  );
}

/** A switch for something that takes effect at once. The native checkbox stays underneath for the keyboard. */
export const Switch = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode; hint?: React.ReactNode }
>(function Switch({ label, hint, className = '', disabled, ...props }, ref) {
  return (
    <label
      className={cn(
        'flex items-center justify-between gap-3 text-sm text-[var(--foreground)]',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <span className="min-w-0">
        <span className="block leading-relaxed">{label}</span>
        {hint ? <span className="block text-xs leading-normal text-[var(--muted-foreground)]">{hint}</span> : null}
      </span>
      <span className="relative inline-flex h-5 w-9 shrink-0 items-center">
        <input
          ref={ref}
          type="checkbox"
          role="switch"
          disabled={disabled}
          className="peer size-full appearance-none rounded-full bg-[var(--surface-muted)] transition-colors duration-150 checked:bg-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed"
          {...props}
        />
        <span className="pointer-events-none absolute start-0.5 size-4 rounded-full bg-[var(--canvas)] shadow-sm transition-transform duration-150 peer-checked:translate-x-4 rtl:peer-checked:-translate-x-4" />
      </span>
    </label>
  );
});

/**
 * A date, from three of the app's own selects.
 *
 * The native date input opens the platform's grid, which is unthemed and different in every browser.
 * The value stays `yyyy-mm-dd`, the shape the native input gave, so callers do not change.
 */
export function DateField({
  value,
  onChange,
  disabled,
  yearsBack = 3,
  yearsForward = 3,
  label,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  yearsBack?: number;
  yearsForward?: number;
  label?: string;
  className?: string;
}) {
  const [yearPart, monthPart, dayPart] = (value || '').split('-');
  const today = new Date();
  const year = Number(yearPart) || today.getFullYear();
  const month = Number(monthPart) || today.getMonth() + 1;
  const day = Number(dayPart) || today.getDate();
  const daysInMonth = new Date(year, month, 0).getDate();
  const days = Array.from({ length: daysInMonth }, (_, index) => index + 1);
  const months = Array.from({ length: 12 }, (_, index) => index + 1);
  const years = Array.from(
    { length: yearsBack + yearsForward + 1 },
    (_, index) => today.getFullYear() - yearsBack + index,
  );

  const emit = (nextYear: number, nextMonth: number, nextDay: number) => {
    const lastDay = new Date(nextYear, nextMonth, 0).getDate();
    const safeDay = Math.min(nextDay, lastDay);
    onChange(
      `${nextYear}-${`${nextMonth}`.padStart(2, '0')}-${`${safeDay}`.padStart(2, '0')}`,
    );
  };

  return (
    <div className={cn('space-y-1', className)}>
      {label ? <div className="text-xs font-medium text-[var(--muted-foreground)]">{label}</div> : null}
      <div className="grid grid-cols-3 gap-2">
        <Select
          value={String(day)}
          onValueChange={(next) => emit(year, month, Number(next))}
          disabled={disabled}
          aria-label="اليوم"
        >
          {days.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <Select
          value={String(month)}
          onValueChange={(next) => emit(year, Number(next), day)}
          disabled={disabled}
          aria-label="الشهر"
        >
          {months.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <Select
          value={String(year)}
          onValueChange={(next) => emit(Number(next), month, day)}
          disabled={disabled}
          aria-label="السنة"
        >
          {years.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
