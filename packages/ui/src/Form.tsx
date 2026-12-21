import React, { useCallback, useRef, useState } from 'react';
import { cn } from '@aqar/shared-utils';

/**
 * A form with the browser's own validation bubble turned off.
 *
 * `noValidate` stops the platform from drawing "Please fill out this field" in the
 * browser's language, in a bubble that ignores our RTL layout and our tokens. The form
 * still reports what is missing: every empty required control is marked
 * `aria-invalid`, the first one takes focus, and one message above the fields names them
 * in a live region so a screen reader announces it on submit.
 *
 * The message follows the document's language, the same way the Select primitive does,
 * because this file is a primitive and does not read the app's i18n context.
 */
type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isFormControl(element: Element): element is FormControl {
  return (
    element.tagName === 'INPUT' || element.tagName === 'SELECT' || element.tagName === 'TEXTAREA'
  );
}

function isMissing(control: FormControl): boolean {
  if (control instanceof HTMLInputElement) {
    if (control.type === 'checkbox' || control.type === 'radio') return !control.checked;
  }
  return control.value.trim() === '';
}

function controlLabel(control: FormControl): string {
  const field = control.closest('[data-field-label]');
  const fromField = field?.getAttribute('data-field-label')?.trim();
  if (fromField) return fromField;
  return control.getAttribute('aria-label')?.trim() ?? '';
}

/**
 * A required Select keeps its value in an `sr-only` input so the value reaches the form;
 * the control the user can see is the button before it, so that is what gets marked.
 */
function visibleTarget(control: FormControl): HTMLElement {
  if (control.classList.contains('sr-only')) {
    const sibling = control.previousElementSibling;
    if (sibling instanceof HTMLElement) return sibling;
  }
  return control;
}

export interface FormProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, 'onSubmit'> {
  onSubmit?: React.FormEventHandler<HTMLFormElement>;
  /** Replaces the generated message. Use when a screen needs its own wording. */
  invalidMessage?: string;
}

export const Form = React.forwardRef<HTMLFormElement, FormProps>(function Form(
  { children, className = '', onSubmit, invalidMessage, ...props },
  forwardedRef,
) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const messageId = React.useId();

  const setRef = (element: HTMLFormElement | null) => {
    formRef.current = element;
    if (typeof forwardedRef === 'function') forwardedRef(element);
    else if (forwardedRef) {
      (forwardedRef as React.MutableRefObject<HTMLFormElement | null>).current = element;
    }
  };

  const clearInvalid = useCallback(() => {
    const form = formRef.current;
    if (form) {
      form.querySelectorAll('[aria-invalid="true"]').forEach((element) => {
        element.removeAttribute('aria-invalid');
        element.removeAttribute('aria-describedby');
      });
    }
    setMessage(null);
  }, []);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    const missing = Array.from(form.elements)
      .filter(isFormControl)
      .filter((control) => control.required && !control.disabled && isMissing(control));

    if (missing.length > 0) {
      event.preventDefault();
      const labels = missing.map(controlLabel).filter(Boolean);
      const isArabic =
        typeof document !== 'undefined' &&
        (document.documentElement.lang === 'ar' || document.documentElement.dir === 'rtl');
      const list = labels.join(isArabic ? '، ' : ', ');
      const generated = isArabic
        ? list
          ? `أكمل الحقول المطلوبة: ${list}`
          : 'أكمل الحقول المطلوبة'
        : list
          ? `Complete the required fields: ${list}`
          : 'Complete the required fields';

      missing.forEach((control) => {
        const target = visibleTarget(control);
        target.setAttribute('aria-invalid', 'true');
        target.setAttribute('aria-describedby', messageId);
      });

      setMessage(invalidMessage ?? generated);
      const firstMissing = missing[0];
      if (firstMissing) visibleTarget(firstMissing).focus();
      return;
    }

    onSubmit?.(event);
  };

  return (
    <form
      {...props}
      ref={setRef}
      noValidate
      className={cn(className)}
      onSubmit={handleSubmit}
      onInputCapture={(event) => {
        if (message) clearInvalid();
        props.onInputCapture?.(event);
      }}
      onChangeCapture={(event) => {
        if (message) clearInvalid();
        props.onChangeCapture?.(event);
      }}
    >
      {message && (
        <div
          id={messageId}
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-muted)] px-3 py-2 text-xs leading-relaxed text-[var(--error-text)]"
        >
          {message}
        </div>
      )}
      {children}
    </form>
  );
});
