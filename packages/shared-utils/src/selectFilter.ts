import { normalizeArabicText } from './normalization';

/**
 * Type-ahead matching for the Select listbox.
 *
 * The query and the option are both run through `normalizeArabicText`, the same
 * normaliser the search and location layers use, so a query typed without hamza, with a
 * bare alef, with a final haa instead of taa marbuta, with tatweel or with Arabic-Indic
 * digits still matches the label the user is looking for. Latin text is compared
 * case-insensitively because the normaliser lowercases.
 */
export interface SelectFilterable {
  value: string;
  label: string;
  group?: string;
}

export function selectOptionMatches(normalizedQuery: string, option: SelectFilterable): boolean {
  if (!normalizedQuery) return true;
  if (normalizeArabicText(option.label).includes(normalizedQuery)) return true;
  if (normalizeArabicText(option.value).includes(normalizedQuery)) return true;
  if (option.group && normalizeArabicText(option.group).includes(normalizedQuery)) return true;
  return false;
}

export function filterSelectOptions<T extends SelectFilterable>(
  options: readonly T[],
  query: string,
): T[] {
  const normalizedQuery = normalizeArabicText(query);
  if (!normalizedQuery) return options.slice();
  return options.filter((option) => selectOptionMatches(normalizedQuery, option));
}
