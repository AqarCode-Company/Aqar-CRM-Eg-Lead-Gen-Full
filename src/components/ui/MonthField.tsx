import { useI18n } from '../../i18n/I18nContext';
import { Select } from './Primitives';

/**
 * A month, from two of the app's own selects.
 *
 * The native month input opens the platform's own grid, which is unthemed and differs per browser.
 * A report month and a calendar month are both a year and a month, so two selects carry the same
 * value with the app's own styling and no platform UI.
 *
 * The value stays `yyyy-mm`, the shape the native input gave.
 */
export function MonthField({
  value,
  onChange,
  disabled,
  yearsBack = 2,
  yearsForward = 2,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  yearsBack?: number;
  yearsForward?: number;
}) {
  const { t, locale } = useI18n();
  const [yearPart, monthPart] = (value || '').split('-');
  const now = new Date();
  const year = Number(yearPart) || now.getFullYear();
  const month = Number(monthPart) || now.getMonth() + 1;
  const monthNames = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    month: 'long',
  });
  const years = Array.from(
    { length: yearsBack + yearsForward + 1 },
    (_, index) => now.getFullYear() - yearsBack + index,
  );

  const emit = (nextYear: number, nextMonth: number) =>
    onChange(`${nextYear}-${`${nextMonth}`.padStart(2, '0')}`);

  return (
    <div className="flex items-center gap-[var(--space-2)]">
      <Select
        aria-label={t('common.month')}
        value={`${month}`}
        onValueChange={(next: string) => emit(year, Number(next))}
        disabled={disabled}
      >
        {Array.from({ length: 12 }, (_, index) => index + 1).map((option) => (
          <option key={option} value={`${option}`}>
            {monthNames.format(new Date(2024, option - 1, 1))}
          </option>
        ))}
      </Select>
      <Select
        aria-label={t('common.year')}
        value={`${year}`}
        onValueChange={(next: string) => emit(Number(next), month)}
        disabled={disabled}
      >
        {years.map((option) => (
          <option key={option} value={`${option}`}>
            {option}
          </option>
        ))}
      </Select>
    </div>
  );
}
