// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FormField, Input } from './Primitives';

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
