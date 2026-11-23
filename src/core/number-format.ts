/** Common precision for numeric labels and newly authored numeric values. */
export const studioNumberFormat: Intl.NumberFormatOptions = {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
}

const decimal = new Intl.NumberFormat("en-US", studioNumberFormat)
const currencies = new Map<string, Intl.NumberFormat>()

/** Quantize at an authoring boundary. Source measurements and calculations stay precise. */
export function normalizeAuthoredNumber(value: number): number {
  if (!Number.isFinite(value)) return value
  return Number(decimal.format(value)) || 0
}

export function formatStudioNumber(value: number, currency?: string): string {
  let formatter = decimal
  if (currency) {
    const cached = currencies.get(currency)
    if (cached) formatter = cached
    else {
      formatter = new Intl.NumberFormat("en-US", { style: "currency", currency, ...studioNumberFormat })
      currencies.set(currency, formatter)
    }
  }
  // Keep a negative sign only when a nonzero digit survives display rounding.
  const displayed = formatter.format(value)
  return displayed.startsWith("-") && !/[1-9]/.test(displayed) && Number.isFinite(value)
    ? formatter.format(0)
    : displayed
}
