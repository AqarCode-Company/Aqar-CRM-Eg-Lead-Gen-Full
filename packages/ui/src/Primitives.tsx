import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DURATION, EASE_OUT } from './motion';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { cn } from '@aqar/shared-utils';
import { useOptionalI18n } from '@aqar/i18n';
import { filterSelectOptions } from '@aqar/shared-utils';
import { Tooltip } from './Tooltip';
import { IconButton } from './Controls';
import { useFocusTrap } from './useFocusTrap';

// =============================================================================
// Button (shadcn rounded-lg style)
// =============================================================================
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'md' | 'sm' | 'icon';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  title,
  ...props
}: ButtonProps) {
  const sizeCls =
    size === 'sm'
      ? 'h-9 px-3.5 text-xs'
      : size === 'icon'
        ? 'h-9 w-9 p-0'
        : 'h-10 px-4 text-sm';

  const variantMap: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold shadow-sm hover:brightness-105 active:scale-[var(--press-scale)] border border-transparent',
    secondary:
      'bg-[var(--secondary)] text-[var(--secondary-foreground)] border border-[var(--border)] shadow-xs hover:bg-[var(--surface-muted)] hover:border-[var(--muted-foreground)]/60',
    outline:
      'bg-transparent text-[var(--foreground)] border border-[var(--border)] hover:bg-[var(--surface-secondary)]/70 hover:border-[var(--muted-foreground)]/60',
    ghost:
      'bg-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-muted)] border border-transparent',
    danger:
      'bg-[var(--error-muted)] text-[var(--error-text)] border border-[var(--error)]/35 hover:bg-[var(--error)] hover:text-[var(--foreground)]',
  };

  const button = (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-all duration-150 disabled:opacity-45 disabled:pointer-events-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
        sizeCls,
        variantMap[variant],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 motion-safe:animate-spin shrink-0" />}
      {children}
    </button>
  );

  // A `title` here used to fall through to the DOM and produce the browser's own
  // grey tooltip. It now opens the design-system tooltip instead, on hover and on
  // keyboard focus, and never reaches the element as a native attribute.
  return title ? <Tooltip label={title}>{button}</Tooltip> : button;
}

// =============================================================================
// Card (rounded-xl, modern elevation & hairline inner sheen)
// =============================================================================
export function Card({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  // The card anatomy lives in the stylesheet; this is the component that applies it.
  const baseCls = 'crm-card text-[var(--card-foreground)]';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          baseCls,
          'w-full text-start transition-all duration-150 hover:border-[var(--accent)]/45 hover:bg-[var(--surface-secondary)]/65 cursor-pointer',
          className,
        )}
      >
        {children}
      </button>
    );
  }
  return <div className={cn(baseCls, className)}>{children}</div>;
}

export function CardHeader({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn('flex items-start justify-between gap-3', className)}>{children}</div>;
}

export function CardTitle({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2 className={cn('text-base font-semibold leading-none tracking-tight text-[var(--foreground)]', className)}>
      {children}
    </h2>
  );
}

export function CardDescription({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <p className={cn('text-sm text-[var(--muted-foreground)]', className)}>{children}</p>;
}

export function CardContent({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}

export function CardFooter({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3 pt-3 border-t border-[var(--border)]', className)}>
      {children}
    </div>
  );
}

export function ChartContainer({
  children,
  heightClass = 'h-72',
  className = '',
}: {
  children: React.ReactNode;
  heightClass?: string;
  className?: string;
}) {
  return (
    <div className={cn('w-full min-w-0', heightClass, className)} dir="ltr">
      {children}
    </div>
  );
}

// =============================================================================
// Inputs, Custom Shadcn Select, Custom DatePicker & FormField
// =============================================================================
/**
 * The label a field's control should be named by.
 *
 * A FormField hands its label to its child, but a field's child is sometimes a wrapper rather than
 * the control itself - the password field wraps its input in a row that also holds the reveal
 * button. Cloning the label onto that wrapper named the wrapper and left the input unnamed, and the
 * screen then had two things a reader could call by the label. The context carries the id down to
 * the control wherever it sits inside the field.
 */
const FieldLabelContext = React.createContext<string | null>(null);

export function FormField({
  label,
  required,
  error,
  hint,
  children,
  className = '',
  ...props
}: {
  label: string;
  required?: boolean;
  error?: string | null;
  /** One quiet line under the control: what a good value looks like. An error takes its place. */
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
} & React.HTMLAttributes<HTMLDivElement>) {
  // The visible label has to reach the control itself: a bare <label> next to an input is not a
  // name for it, so a screen reader announced these fields by their placeholder or not at all.
  const labelId = React.useId();
  // A control cloned directly takes the label on its own attributes; anything else - a wrapper that
  // holds the control beside a button - gets it through the context instead, so the label reaches
  // the input rather than the box around it.
  // A host element that is not a control - the row the password field wraps around its input - is
  // the one case the label cannot go on directly; every component and every input, select or
  // textarea still takes it as an attribute, which is what the rest of the app already expects.
  const hostTag = React.isValidElement(children) && typeof children.type === 'string' ? (children.type as string) : null;
  const direct = React.isValidElement(children) && (hostTag === null || ['input', 'select', 'textarea'].includes(hostTag));
  const child = direct
    ? React.cloneElement(children as React.ReactElement<{ 'aria-labelledby'?: string }>, {
        'aria-labelledby': [
          (children.props as { 'aria-labelledby'?: string })['aria-labelledby'],
          labelId,
        ]
          .filter(Boolean)
          .join(' '),
      })
    : children;
  return (
    <div className={cn('flex flex-col gap-[var(--card-label-gap)]', className)} data-field-label={label} {...props}>
      <label id={labelId} className="text-xs font-medium text-[var(--muted-foreground)]">
        {label}
        {/* The marker is drawn inside the label, and the control is named by that label through
            aria-labelledby, so without aria-hidden every required input was announced as
            "star" and an exact accessible-name selector could only match the asterisk. */}
        {required && (
          <span aria-hidden="true" className="text-[var(--error-text)] ms-1">
            *
          </span>
        )}
      </label>
      <FieldLabelContext.Provider value={direct ? null : labelId}>{child}</FieldLabelContext.Provider>
      {error ? (
        <span className="text-xs text-[var(--error-text)]">{error}</span>
      ) : (
        hint && <span className="text-xs text-[var(--muted-foreground)]">{hint}</span>
      )}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { variant?: 'default' | 'bare' }
>(function Input({ className = '', onWheel, variant = 'default', ...props }, ref) {
  // A field that wraps its control in a row hands the label down through the context, so the input
  // is named by the visible label even when it is not the field's direct child.
  const fieldLabelId = React.useContext(FieldLabelContext);
  if (fieldLabelId && !props['aria-labelledby'] && !props['aria-label']) {
    props = { ...props, 'aria-labelledby': fieldLabelId };
  }
  // A number input draws the platform's spinner arrows and silently changes its value on
  // a scroll wheel pass. Both are the platform default rather than our control, so the
  // arrows are hidden and the wheel cannot edit a field the user did not mean to touch.
  const isNumber = props.type === 'number';
  return (
    <input
      ref={ref}
      className={cn(
        variant === 'bare'
          ? 'h-9 w-full bg-transparent px-0 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/70 focus:outline-none disabled:opacity-50'
          : 'h-9 w-full rounded-lg border border-[var(--input)] bg-[var(--canvas)] px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/60 transition-all duration-150 focus:border-[var(--accent)] focus:ring-2 focus:ring-[color-mix(in_oklab,var(--accent)_45%,transparent)] focus:outline-none disabled:opacity-50',
        isNumber &&
          '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
        className,
      )}
      onWheel={
        isNumber
          ? (event) => {
              onWheel?.(event);
              event.currentTarget.blur();
            }
          : onWheel
      }
      {...props}
    />
  );
});

/**
 * A native checkbox with a real label.
 *
 * The button-based toggle this replaces announced itself as a checkbox but was not one: a keyboard
 * could focus it, a form could not submit it, and a test could not set it. Here the `input` owns the
 * state and a `label htmlFor` gives it its accessible name, so clicking the text, pressing space and
 * driving it from a test all take the same path.
 */
export function LabelledCheckbox({
  checked,
  onCheckedChange,
  label,
  disabled,
  className = '',
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const id = React.useId();
  return (
    <div className={cn('flex items-center gap-2 text-xs', className)}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
        className="h-4 w-4 shrink-0 rounded border border-[var(--border)] accent-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}

/** A file picker that matches the text inputs, so a view never hand-rolls one. */
export const FileInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function FileInput({ className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      type="file"
      className={cn(
        'block w-full text-xs text-[var(--muted-foreground)] file:me-2 file:rounded-md file:border file:border-[var(--border)] file:bg-[var(--surface-muted)] file:px-3 file:py-1.5 file:text-xs file:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        className,
      )}
      {...props}
    />
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = '', ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'min-h-[var(--textarea-min-block)] w-full resize-y max-h-[var(--textarea-max-block)] rounded-lg border border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] text-sm leading-6 text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/70 transition-colors duration-150 hover:border-[var(--accent)]/40 focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 focus:outline-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
});

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

function extractNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function parseSelectChildren(
  children: React.ReactNode,
  group?: string,
): SelectOptionItem[] {
  const items: SelectOptionItem[] = [];
  React.Children.forEach(children, (child) => {
    if (!child) return;
    if (Array.isArray(child)) {
      items.push(...parseSelectChildren(child, group));
      return;
    }
    if (!React.isValidElement(child)) return;

    if (child.type === React.Fragment) {
      const fragProps = child.props as { children?: React.ReactNode };
      items.push(...parseSelectChildren(fragProps.children, group));
      return;
    }

    if (typeof child.type === 'string' && child.type === 'optgroup') {
      const ogProps = child.props as { label?: string; children?: React.ReactNode };
      items.push(...parseSelectChildren(ogProps.children, ogProps.label));
      return;
    }

    if (typeof child.type === 'string' && child.type === 'option') {
      const optProps = child.props as {
        value?: string | number;
        disabled?: boolean;
        children?: React.ReactNode;
      };
      const label = extractNodeText(optProps.children).trim();
      const val =
        optProps.value !== undefined && optProps.value !== null
          ? String(optProps.value)
          : label;
      items.push({
        value: val,
        label: label || val,
        disabled: Boolean(optProps.disabled),
        group,
      });
    }
  });
  return items;
}

export interface SelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: React.ChangeEventHandler<HTMLSelectElement>;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  placeholder?: string;
  searchable?: boolean;
  className?: string;
  'aria-label'?: string;
  /** FormField hands the visible label's id down; a combobox takes its name from it. */
  'aria-labelledby'?: string;
  children?: React.ReactNode;
}

export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    value,
    defaultValue,
    onChange,
    onValueChange,
    disabled = false,
    required = false,
    name,
    id,
    placeholder,
    searchable,
    className = '',
    'aria-label': ariaLabel,
    'aria-labelledby': labelledBy,
    children,
  },
  ref,
) {
  const options = useMemo(() => parseSelectChildren(children), [children]);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() =>
    defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ''),
  );
  const currentValue = isControlled ? String(value ?? '') : internalValue;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const reduceMotion = useReducedMotion();
  const canAnimate = reduceMotion === false;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === currentValue) ?? null,
    [options, currentValue],
  );

  const showSearch = searchable ?? options.length > 8;

  const filteredOptions = useMemo(() => filterSelectOptions(options, query), [options, query]);

  const setCombinedRef = (el: HTMLButtonElement | null) => {
    triggerRef.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) (ref as React.MutableRefObject<HTMLButtonElement | null>).current = el;
  };

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpwards = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(288, openUpwards ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, 176);
    const isRtl =
      (el.closest('[dir]')?.getAttribute('dir') || document.documentElement.dir) === 'rtl';

    let left = isRtl ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    if (left < 8) left = 8;

    setMenuStyle({
      position: 'fixed',
      left,
      width,
      ...(openUpwards
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      maxHeight,
      zIndex: 'var(--z-menu)',
    });
  };

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    updatePosition();
    const idx = filteredOptions.findIndex((o) => o.value === currentValue && !o.disabled);
    setHighlightedIdx(idx >= 0 ? idx : 0);

    if (showSearch) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const commitValue = (nextVal: string) => {
    if (!isControlled) {
      setInternalValue(nextVal);
    }
    onValueChange?.(nextVal);
    if (onChange) {
      const syntheticEvent = {
        target: { value: nextVal, name: name ?? '' },
        currentTarget: { value: nextVal, name: name ?? '' },
      } as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => {
        for (let i = prev + 1; i < filteredOptions.length; i++) {
          const option = filteredOptions[i];
          if (option && !option.disabled) return i;
        }
        return prev;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => {
        for (let i = prev - 1; i >= 0; i--) {
          const option = filteredOptions[i];
          if (option && !option.disabled) return i;
        }
        return prev;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredOptions[highlightedIdx];
      if (target && !target.disabled) {
        commitValue(target.value);
      }
    }
  };

  const displayLabel =
    selectedOption?.label ?? placeholder ?? (options[0]?.label || '—');
  const isPlaceholder = !selectedOption || selectedOption.value === '';
  const isArabic =
    typeof document !== 'undefined' &&
    (document.documentElement.lang === 'ar' || document.documentElement.dir === 'rtl');

  const hasCustomW = /(?:^|\s)(?:w-|min-w-)/.test(className);
  const hasCustomH = /(?:^|\s)h-/.test(className);
  const hasCustomText = /(?:^|\s)text-/.test(className);

  return (
    <>
      <button
        ref={setCombinedRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          !hasCustomH && 'h-9',
          !hasCustomW && 'w-full',
          !hasCustomText && 'text-sm',
          'inline-flex items-center justify-between gap-2 rounded-lg border border-[var(--input)] bg-[var(--canvas)] ps-3 pe-2.5 text-start transition-all duration-150 cursor-pointer hover:border-[var(--muted-foreground)]/60 focus-visible:outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:opacity-50 disabled:pointer-events-none',
          open && 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20',
          className,
        )}
      >
        <span
          className={cn(
            'truncate min-w-0 flex-1',
            isPlaceholder && !selectedOption
              ? 'text-[var(--muted-foreground)]'
              : 'text-[var(--foreground)]',
          )}
        >
          {displayLabel}
        </span>
        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0 transition-transform duration-150',
            open && 'rotate-180 text-[var(--accent-text)]',
          )}
        />
      </button>

      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          name={name}
          value={currentValue}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence initial={false}>
            {open && (
          <motion.div
            ref={menuRef}
            role="listbox"
            dir={
              triggerRef.current?.closest('[dir]')?.getAttribute('dir') ||
              document.documentElement.dir ||
              'rtl'
            }
            style={menuStyle}
            onKeyDown={handleKeyDown}
            initial={{ opacity: 0, y: canAnimate ? -4 : 0, scale: canAnimate ? 0.985 : 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: canAnimate ? -3 : 0, scale: canAnimate ? 0.99 : 1 }}
            transition={{ duration: canAnimate ? DURATION.ui : 0, ease: EASE_OUT }}
            className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--popover)] p-1.5 text-[var(--popover-foreground)] shadow-[var(--shadow-popover)] backdrop-blur-md overflow-hidden"
          >
            {showSearch && (
              <div className="relative mb-1 shrink-0">
                <Search className="w-3.5 h-3.5 text-[var(--muted-foreground)] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setHighlightedIdx(0);
                  }}
                  placeholder={isArabic ? 'ابحث في القائمة...' : 'Filter options...'}
                  className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--canvas)] ps-8 pe-2.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/60 focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <div className="overflow-y-auto flex-1 space-y-0.5 pe-0.5">
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-[var(--muted-foreground)]">
                  {isArabic ? 'لا توجد نتائج' : 'No matching options'}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === currentValue;
                  const isHighlighted = idx === highlightedIdx;
                  const prevGroup = idx > 0 ? filteredOptions[idx - 1]?.group : undefined;
                  const showGroup = opt.group && opt.group !== prevGroup;

                  return (
                    <React.Fragment key={`${opt.value}-${idx}`}>
                      {showGroup && (
                        <div className="px-2.5 pt-2 pb-1 text-3xs font-semibold text-[var(--muted-foreground)]">
                          {opt.group}
                        </div>
                      )}
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => setHighlightedIdx(idx)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!opt.disabled) commitValue(opt.value);
                        }}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs transition-colors duration-100 cursor-pointer disabled:opacity-40 disabled:pointer-events-none',
                          isSelected
                            ? 'bg-[var(--accent)]/14 text-[var(--accent-text)] font-semibold'
                            : isHighlighted
                              ? 'bg-[var(--surface-secondary)] text-[var(--foreground)]'
                              : 'text-[var(--foreground)] hover:bg-[var(--surface-secondary)]',
                        )}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
});

const MONTH_NAMES_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS_AR = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DatePicker({
  value,
  onChange,
  placeholder,
  disabled = false,
  required = false,
  clearable = true,
  className = '',
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  className?: string;
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}) {
  const fieldLabelId = React.useContext(FieldLabelContext);
  const valueId = React.useId();
  const labelId = ariaLabelledBy ?? (ariaLabel ? undefined : fieldLabelId ?? undefined);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const parsedDate = useMemo(() => {
    if (!value) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return null;
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }, [value]);

  const [viewYear, setViewYear] = useState(() => (parsedDate ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parsedDate ?? new Date()).getMonth());

  useEffect(() => {
    if (parsedDate) {
      setViewYear(parsedDate.getFullYear());
      setViewMonth(parsedDate.getMonth());
    }
  }, [parsedDate]);

  const isArabic =
    typeof document !== 'undefined' &&
    (document.documentElement.lang === 'ar' || document.documentElement.dir === 'rtl');

  const { t } = useOptionalI18n();

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const width = 280;
    const heightApprox = 320;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpwards = spaceBelow < heightApprox && spaceAbove > spaceBelow;
    const isRtl =
      (el.closest('[dir]')?.getAttribute('dir') || document.documentElement.dir) === 'rtl';

    let left = isRtl ? rect.right - width : rect.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    if (left < 8) left = 8;

    setPopoverStyle({
      position: 'fixed',
      left,
      width,
      ...(openUpwards
        ? { bottom: window.innerHeight - rect.top + 6 }
        : { top: rect.bottom + 6 }),
      zIndex: 'var(--z-menu)',
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrev = new Date(viewYear, viewMonth, 0).getDate();

    const cells: Array<{ date: Date; inMonth: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      cells.push({ date: new Date(viewYear, viewMonth - 1, daysInPrev - i), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: new Date(viewYear, viewMonth, d), inMonth: true });
    }
    while (cells.length < 42) {
      const nextDay = cells.length - (startWeekday + daysInMonth) + 1;
      cells.push({ date: new Date(viewYear, viewMonth + 1, nextDay), inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const todayIso = toIsoDateStr(new Date());

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <>
      <div className={cn('relative flex items-center w-full', className)}>
        <button
          ref={triggerRef}
          id={id}
          type="button"
          // The field's label, then the date it holds: the label alone would hide the value.
          aria-label={ariaLabel ? `${ariaLabel} ${value}`.trim() : undefined}
          aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
          aria-expanded={open}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            if (!disabled) setOpen((prev) => !prev);
          }}
          className={cn(
            'h-9 w-full inline-flex items-center justify-between gap-2 rounded-lg border border-[var(--input)] bg-[var(--canvas)] ps-3 pe-2.5 text-sm text-start transition-all duration-150 cursor-pointer hover:border-[var(--muted-foreground)]/60 focus-visible:outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:opacity-50 disabled:pointer-events-none',
            open && 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20',
          )}
        >
          <span className="inline-flex items-center gap-2 min-w-0 truncate">
            <Calendar className="w-3.5 h-3.5 text-[var(--muted-foreground)] shrink-0" />
            <span
              id={valueId}
              dir="ltr"
              className={cn(
                'truncate font-mono-tech tabular-nums text-xs',
                value ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]/70',
              )}
            >
              {value || placeholder || (isArabic ? 'اختر التاريخ...' : 'Select date...')}
            </span>
          </span>
        </button>

        {value && clearable && !required && !disabled && (
          <Tooltip label={t('common.clearDate')} side="top">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              aria-label={t('common.clearDate')}
              className="absolute end-2 p-1 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        )}
      </div>

      {required && (
        <input
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="group"
            aria-label={isArabic ? 'اختيار التاريخ' : 'Choose a date'}
            dir={isArabic ? 'rtl' : 'ltr'}
            style={popoverStyle}
            className="rounded-xl border border-[var(--border)] bg-[var(--popover)] p-3 text-[var(--popover-foreground)] shadow-[var(--shadow-popover)] backdrop-blur-md"
          >
            <div className="crm-row pb-2.5 mb-2 border-b border-[var(--border)]" data-wrap="false" data-justify="between">
              <IconButton
                label={isArabic ? 'الشهر السابق' : 'Previous month'}
                variant="outline"
                size="sm"
                onClick={prevMonth}
              >
                {isArabic ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
              </IconButton>
              <span className="text-xs font-semibold text-[var(--foreground)] tabular-nums">
                {(isArabic ? MONTH_NAMES_AR : MONTH_NAMES_EN)[viewMonth]} {viewYear}
              </span>
              <IconButton
                label={isArabic ? 'الشهر التالي' : 'Next month'}
                variant="outline"
                size="sm"
                onClick={nextMonth}
              >
                {isArabic ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </IconButton>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-1">
              {(isArabic ? WEEKDAYS_AR : WEEKDAYS_EN).map((wd) => (
                <div
                  key={wd}
                  className="h-7 flex items-center justify-center text-2xs font-medium text-[var(--muted-foreground)]"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map(({ date, inMonth }) => {
                const iso = toIsoDateStr(date);
                const isSelected = value === iso;
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onChange(iso);
                      setOpen(false);
                    }}
                    className={cn(
                      'h-8 w-full rounded-lg text-xs font-mono-tech tabular-nums transition-colors duration-100 cursor-pointer',
                      isSelected
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold'
                        : isToday
                          ? 'border border-[var(--accent)]/60 text-[var(--accent-text)] hover:bg-[var(--surface-secondary)]'
                          : inMonth
                            ? 'text-[var(--foreground)] hover:bg-[var(--surface-secondary)]'
                            : 'text-[var(--muted-foreground)]/40 hover:bg-[var(--surface-secondary)]/50',
                    )}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayIso);
                    setOpen(false);
                  }}
                  className="px-2 py-1 rounded-md text-2xs font-medium bg-[var(--surface-secondary)] text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                >
                  {isArabic ? 'اليوم' : 'Today'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextWeek = new Date();
                    nextWeek.setDate(nextWeek.getDate() + 7);
                    onChange(toIsoDateStr(nextWeek));
                    setOpen(false);
                  }}
                  className="px-2 py-1 rounded-md text-2xs font-medium bg-[var(--surface-secondary)] text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                >
                  {isArabic ? '+7 أيام' : '+7 days'}
                </button>
              </div>
              {value && !required && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="px-2 py-1 rounded-md text-2xs text-[var(--muted-foreground)] hover:text-[var(--error-text)] cursor-pointer"
                >
                  {isArabic ? 'مسح' : 'Clear'}
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const { t } = useOptionalI18n();
  return (
    <div className={cn('relative flex items-center', className)}>
      <Search className="w-4 h-4 text-[var(--muted-foreground)] absolute start-3 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-[var(--input)] bg-[var(--canvas)] ps-9 pe-8 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)]/60 transition-all duration-150 focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 focus:outline-none"
      />
      {value && (
        <Tooltip label={t('common.clearSearch')} side="top">
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label={t('common.clearSearch')}
            className="absolute end-2 p-1 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </Tooltip>
      )}
    </div>
  );
}

// =============================================================================
// Checkbox & Switch (shadcn accessible rounded controls)
// =============================================================================
export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  'aria-label': ariaLabel,
  className = '',
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onCheckedChange(!checked);
      }}
      className={cn(
        'relative inline-flex h-4 w-4 before:absolute before:-inset-1 before:content-[""] shrink-0 items-center justify-center rounded-[var(--radius-xs)] border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] disabled:opacity-45 disabled:pointer-events-none',
        // A 16px box is a hard tap target on a phone. The extra hit area is invisible and
        // belongs to the control, so the visual size stays the same.
        'before:absolute before:-inset-1 before:content-[""]',
        checked
          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
          : 'border-[var(--muted-foreground)]/50 bg-[var(--canvas)] hover:border-[var(--accent)]/80',
        className,
      )}
    >
      {checked && <Check className="w-3 h-3 stroke-[var(--icon-stroke-strong)]" />}
    </button>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  'aria-label': ariaLabel,
  className = '',
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 before:absolute before:-inset-1 before:content-[""] shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-45 disabled:pointer-events-none',
        checked
          ? 'border-[var(--accent)] bg-[var(--accent)]'
          : 'border-[var(--border)] bg-[var(--canvas)]',
        className,
      )}
    >
      <span
        className={cn(
          'pointer-events-none block h-3.5 w-3.5 rounded-full shadow-sm transition-transform duration-150',
          checked
            ? 'translate-x-4 rtl:-translate-x-4 bg-[var(--accent-foreground)]'
            : 'translate-x-0.5 rtl:-translate-x-0.5 bg-[var(--muted-foreground)]',
        )}
      />
    </button>
  );
}

// =============================================================================
// DropdownMenu (shadcn floating menu, RTL-safe & keyboard Escape support)
// =============================================================================
interface DropdownContextValue {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
  triggerRef: React.RefObject<HTMLDivElement | null>;
  menuRef: React.RefObject<HTMLDivElement | null>;
}

const DropdownContext = createContext<DropdownContextValue | null>(null);

export function DropdownMenu({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <DropdownContext.Provider value={{ open, setOpen, triggerRef, menuRef }}>
      <div ref={triggerRef} className={cn('relative inline-block', className)}>
        {children}
      </div>
    </DropdownContext.Provider>
  );
}

export function DropdownMenuTrigger({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ctx = useContext(DropdownContext);
  if (!ctx) return <>{children}</>;
  // a11y-ok: the control is the child (a Button); this wrapper only catches a click that lands on
  // the padding around it, and the child keeps the keyboard path.
  return (
    <div
      className={cn('inline-flex', className)}
      onClick={(e) => {
        e.stopPropagation();
        ctx.setOpen((prev) => !prev);
      }}
    >
      {children}
    </div>
  );
}

export function DropdownMenuContent({
  children,
  align = 'end',
  className = '',
}: {
  children: React.ReactNode;
  align?: 'start' | 'end';
  className?: string;
}) {
  const ctx = useContext(DropdownContext);
  const [style, setStyle] = useState<React.CSSProperties>({});
  const reduceMotion = useReducedMotion();
  const canAnimate = reduceMotion === false;

  useEffect(() => {
    if (!ctx?.open) return;
    const update = () => {
      const el = ctx.triggerRef.current;
      if (!el || typeof window === 'undefined') return;
      const rect = el.getBoundingClientRect();
      const isRtl =
        (el.closest('[dir]')?.getAttribute('dir') || document.documentElement.dir) === 'rtl';
      const minW = Math.max(rect.width, 200);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const openUpwards = spaceBelow < 180 && spaceAbove > spaceBelow;

      const alignRight =
        (align === 'end' && !isRtl) || (align === 'start' && isRtl);

      let left = alignRight ? rect.right - minW : rect.left;
      if (left + minW > window.innerWidth - 8) {
        left = Math.max(8, window.innerWidth - minW - 8);
      }
      if (left < 8) left = 8;

      setStyle({
        position: 'fixed',
        left,
        minWidth: minW,
        ...(openUpwards
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
        zIndex: 'var(--z-menu)',
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [ctx?.open, align]);

  if (!ctx || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence initial={false}>
      {ctx.open && (
        <motion.div
          ref={ctx.menuRef}
          role="menu"
          dir={
            ctx.triggerRef.current?.closest('[dir]')?.getAttribute('dir') ||
            document.documentElement.dir ||
            'rtl'
          }
          style={style}
          initial={{ opacity: 0, y: canAnimate ? -4 : 0, scale: canAnimate ? 0.985 : 1 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: canAnimate ? -3 : 0, scale: canAnimate ? 0.99 : 1 }}
          transition={{ duration: canAnimate ? DURATION.ui : 0, ease: EASE_OUT }}
          className={cn(
            'min-w-[var(--control-min-width)] rounded-xl border border-[var(--border)] bg-[var(--popover)] p-1.5 text-[var(--popover-foreground)] shadow-[var(--shadow-popover)] backdrop-blur-md',
            className,
          )}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function DropdownMenuLabel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('px-2.5 py-1.5 text-2xs font-semibold text-[var(--muted-foreground)]', className)}>
      {children}
    </div>
  );
}

export function DropdownMenuSeparator() {
  return <div className="my-1 h-px bg-[var(--border)]" />;
}

export function DropdownMenuItem({
  children,
  onClick,
  disabled = false,
  danger = false,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  className?: string;
}) {
  const ctx = useContext(DropdownContext);
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onClick?.();
        ctx?.setOpen(false);
      }}
      className={cn(
        'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-medium transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none',
        danger
          ? 'text-[var(--error-text)] hover:bg-[var(--error-muted)]'
          : 'text-[var(--foreground)] hover:bg-[var(--surface-secondary)]',
        className,
      )}
    >
      {children}
    </button>
  );
}

// =============================================================================
// Progress & Separator
// =============================================================================
export function Progress({
  value,
  max = 100,
  tone = 'accent',
  label,
  className = '',
}: {
  value: number;
  max?: number;
  tone?: 'accent' | 'info' | 'warning' | 'error';
  /** Required: a progressbar announces nothing but "progress bar" without it. */
  label: string;
  className?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const fillCls: Record<typeof tone, string> = {
    accent: 'bg-[var(--accent)]',
    info: 'bg-[var(--info)]',
    warning: 'bg-[var(--warning)]',
    error: 'bg-[var(--error)]',
  };

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-[var(--canvas)] border border-[var(--border)]', className)}
    >
      <div
        className={cn('crm-progress-fill h-full rounded-full transition-all duration-300 motion-reduce:transition-none', fillCls[tone])}
        style={{ '--meter-value': `${pct}%` } as React.CSSProperties}
      />
    </div>
  );
}

export function Separator({
  orientation = 'horizontal',
  className = '',
}: {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}) {
  return (
    <div
      className={cn(
        orientation === 'horizontal' ? 'h-px w-full' : 'w-px h-full',
        'bg-[var(--border)] shrink-0',
        className,
      )}
    />
  );
}

// =============================================================================
// SegmentedControl (rounded-xl shell, rounded-lg tabs)
// =============================================================================
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="crm-segment-scroll">
      <div className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-1">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                'h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer',
                active
                  ? 'bg-[var(--surface-secondary)] text-[var(--foreground)] border border-[var(--border)] shadow-xs'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// Semantic Inline Status Text (Zero-Pill Discipline)
// =============================================================================
export function StatusText({
  tone = 'neutral',
  wrap = false,
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'error' | 'info';
  /** A sentence rather than a chip: let it use more than one line on a narrow screen. */
  wrap?: boolean;
  children: React.ReactNode;
}) {
  const toneClass: Record<string, string> = {
    neutral: 'text-[var(--muted-foreground)]',
    success: 'text-[var(--success-text)]',
    warning: 'text-[var(--warning-text)]',
    error: 'text-[var(--error-text)]',
    info: 'text-[var(--info-text)]',
  };
  return (
    <span className={cn('text-xs font-medium', wrap ? 'whitespace-normal break-words' : 'whitespace-nowrap', toneClass[tone])}>
      {children}
    </span>
  );
}

// =============================================================================
// Dialog & ConfirmationDialog (rounded-2xl + backdrop blur)
// =============================================================================
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidthClass = 'max-w-xl',
  closeLabel = 'Close',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closeLabel?: string;
  children: React.ReactNode;
  /** Action row pinned under the scroll area, so the buttons never scroll away. */
  footer?: React.ReactNode;
  maxWidthClass?: string;
}) {
  // Dialogs fade and lift in on the shared UI curve; reduced motion keeps the fade
  // but drops the transform, so nothing moves on screen.
  const reduce = useReducedMotion();
  const canAnimate = reduce === false;
  // Capture the opener during render, before the panel's own autoFocus runs: an effect-time
  // capture already sees the first field inside the dialog and loses the trigger.
  const openerRef = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const [isExiting, setIsExiting] = useState(false);
  if (open && !wasOpen.current) {
    openerRef.current = document.activeElement as HTMLElement | null;
    if (isExiting) setIsExiting(false);
  } else if (!open && wasOpen.current) {
    setIsExiting(true);
  }
  wasOpen.current = open;
  const modalActive = open || isExiting;
  const panelRef = useFocusTrap<HTMLDivElement>(modalActive, openerRef);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Lock the page behind the dialog. The scrollbar gutter is reserved in the stylesheet,
  // so hiding the scrollbar does not change the width of anything behind the dialog and
  // there is no compensation padding to apply (which used to move the layout itself).
  useEffect(() => {
    if (!modalActive) return;
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    return () => {
      body.style.overflow = previousOverflow;
    };
  }, [modalActive]);

  // Rendered on the body, over the whole shell: inside the page the overlay sat under the sidebar,
  // which stayed lit beside a dimmed screen.
  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence initial={false} onExitComplete={() => setIsExiting(false)}>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: canAnimate ? DURATION.ui : 0, ease: EASE_OUT }}
          className="fixed inset-0 z-[var(--z-overlay)] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: canAnimate ? 0.96 : 1, y: canAnimate ? 8 : 0 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: canAnimate ? 0.985 : 1, y: canAnimate ? 4 : 0 }}
            transition={{ duration: reduce ? 0 : DURATION.ui, ease: EASE_OUT }}
            className={cn(
              'w-full max-h-[var(--dialog-max-block)] flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.04)]',
              maxWidthClass,
            )}
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-4">
              <div className="min-w-0">
                <h2 id="dialog-title" className="text-base font-semibold tracking-tight text-[var(--foreground)]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">{subtitle}</p>
                )}
              </div>
              <IconButton label={closeLabel} size="sm" onClick={onClose}>
                <X className="w-4 h-4" />
              </IconButton>
            </div>
            <div className="dialog-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
              {children}
            </div>
            {footer ? (
              <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-6 py-3">
                {footer}
              </div>
            ) : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel,
  loading = false,
  danger = true,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  loading?: boolean;
  danger?: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title} maxWidthClass="max-w-md">
      <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">{description}</p>
      <div className="mt-5 flex items-center justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          size="sm"
          onClick={onConfirm}
          loading={loading}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

// =============================================================================
// EmptyState, LoadingState, ErrorState
// =============================================================================
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  headingLevel = 3,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** The card around it supplies the h2; a screen whose only content is this passes 2. */
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="crm-empty-state">
      <span className="crm-icon-tile" data-tone="muted" aria-hidden="true">
        <Icon />
      </span>
      <Heading className="text-sm font-semibold text-[var(--foreground)]">{title}</Heading>
      {description && (
        <p className="mt-1 max-w-md text-xs text-[var(--muted-foreground)]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ rows = 6 }: { rows?: number }) {
  return (
    <div className="crm-loading-state">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-10 w-full rounded-lg bg-[var(--surface-muted)] motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  /**
   * Optional. When a caller has no words of its own the dictionary supplies "retry", in the
   * language the page is already in, so a control that offers a way out is never silently
   * dropped. Twelve call sites passed onRetry without a label and rendered no button at all.
   */
  retryLabel?: string;
}) {
  const { t } = useOptionalI18n();
  const label = retryLabel ?? t('common.retry');
  return (
    <div className="rounded-xl border border-[var(--error)]/40 bg-[var(--error-muted)] p-4 flex items-center justify-between gap-4">
      <p className="text-sm text-[var(--error-text)]">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {label}
        </Button>
      )}
    </div>
  );
}
