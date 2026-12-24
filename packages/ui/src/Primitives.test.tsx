// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorState, FormField, Input } from './Primitives';

/**
 * A required field keeps its visible marker and drops it from the accessible name.
 *
 * The marker is drawn inside the label element and the control is named by that label through
 * aria-labelledby, so without aria-hidden on the marker every required input was named
 * "<label>*" and announced with a trailing "star". An exact accessible-name selector could only
 * match by including the asterisk, which is a property of the decoration, not of the field.
 */

afterEach(cleanup);

describe('a required field', () => {
  it('names the control by its label alone, with no marker in the name', () => {
    render(
      <FormField label="اسم المشروع" required>
        <Input />
      </FormField>,
    );

    expect(screen.getByRole('textbox', { name: 'اسم المشروع' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'اسم المشروع*' })).toBeNull();
  });

  it('still draws the marker, hidden from assistive technology', () => {
    const { container } = render(
      <FormField label="اسم المشروع" required>
        <Input />
      </FormField>,
    );

    const marker = container.querySelector('label span');
    expect(marker?.textContent).toBe('*');
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws no marker on a field that is not required', () => {
    const { container } = render(
      <FormField label="العميل">
        <Input />
      </FormField>,
    );

    expect(container.querySelector('label span')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'العميل' })).toBeTruthy();
  });
});

/**
 * An error state always offers the way out.
 *
 * The primitive used to render its retry button only when the caller passed both onRetry and
 * retryLabel. Twelve call sites passed the handler and no label, so the customer saw a red bar
 * naming a failure with nothing to press. The label now falls back to the dictionary, and these
 * cases fail on the old behaviour because no button was rendered at all.
 */
describe('an error state', () => {
  it('offers the retry control when the caller passes a handler and no label', () => {
    render(<ErrorState message="تعذر تحميل الشركات" onRetry={() => {}} />);

    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeTruthy();
  });

  it('runs the handler when the control is pressed', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="تعذر تحميل الشركات" onRetry={onRetry} />);

    screen.getByRole('button', { name: 'إعادة المحاولة' }).click();

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps the caller's own words when it passes a label", () => {
    render(<ErrorState message="تعذر التحميل" onRetry={() => {}} retryLabel="جرّب تاني" />);

    expect(screen.getByRole('button', { name: 'جرّب تاني' })).toBeTruthy();
  });

  it('renders no control when there is nothing to retry', () => {
    render(<ErrorState message="تعذر التحميل" />);

    expect(screen.queryByRole('button')).toBeNull();
  });
});
