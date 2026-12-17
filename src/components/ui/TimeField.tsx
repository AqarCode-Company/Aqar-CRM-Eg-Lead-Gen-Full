import { useI18n } from '../../i18n/I18nContext';
import { Select } from './Primitives';

/**
 * A time, from two of the app's own selects.
 *
 * The native time input opens the platform's clock picker, which is unthemed and differs per browser
 * and per operating system. Two selects carry the same value with the app's own styling, and are
 * usable with the keyboard and on a phone without a wheel.
 */
export function TimeField({
  value,
  onChange,
  disabled,
  minuteStep = 5,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  minuteStep?: number;
}) {
  const { t } = useI18n();
  const [hour, minute] = (value || '00:00').split(':');
  const hours = Array.from({ length: 24 }, (_, index) => `${index}`.padStart(2, '0'));
  const minutes = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, index) =>
    `${index * minuteStep}`.padStart(2, '0'),
  );

  return (
    <div className="flex items-center gap-[var(--space-2)]" dir="ltr">
      <Select
        aria-label={t('common.hour')}
        value={hour}
        onValueChange={(next: string) => onChange(`${next}:${minute ?? '00'}`)}
        disabled={disabled}
      >
        {hours.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
      <span className="text-[var(--muted-foreground)]">:</span>
      <Select
        aria-label={t('common.minute')}
        value={minute}
        onValueChange={(next: string) => onChange(`${hour ?? '00'}:${next}`)}
        disabled={disabled}
      >
        {minutes.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
    </div>
  );
}
