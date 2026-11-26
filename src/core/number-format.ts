/** Common precision for numeric labels and newly authored numeric values. */
export const studioNumberFormat: Intl.NumberFormatOptions = {
  useGrouping: false,
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
}

const decimal = new Intl.NumberFormat("en-US", studioNumberFormat)
const currencies = new Map<string, Intl.NumberFormat>()

/** Parse a complete decimal without accepting prefixes such as "12px". */
export function parseStudioNumberDraft(text: string): number | null {
  const hanDigits = "〇一二三四五六七八九"
  const decimalText = text.trim().replace(/\p{Cf}/gu, "")
    .replace(/[０-９٠-٩۰-۹]/gu, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[零〇一二三四五六七八九]/gu, digit => String(Math.max(0, hanDigits.indexOf(digit))))
    .replace(/[−－‒–—﹣]/gu, "-").replace(/[＋﹢]/gu, "+")
    .replace(/[，٬]/gu, ",").replace(/[．٫]/gu, ".")
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)$/u.test(decimalText)) return null
  const value = Number(decimalText.replaceAll(",", ""))
  return Number.isFinite(value) ? value : null
}

const layoutAxes = new Set(["layout.x", "layout.y", "layout.width", "layout.height"])
export const geometryDraftLimit = 8192
export function supportsLayoutExpression(field: string | undefined): boolean {
  return field !== undefined && layoutAxes.has(field)
}

type NumberDraft = {value: number; error: null} | {value: null; error: string}

/** A leading '=' opts into absolute layout arithmetic. Bare signs remain numeric signs. */
export function parsePropertyNumberDraft(text: string, field?: string): NumberDraft {
  const source = text.trim()
  if (!supportsLayoutExpression(field) || !source.startsWith("=")) {
    const value = parseStudioNumberDraft(source)
    return value === null ? {value, error: "Enter a complete number."} : {value, error: null}
  }

  const tooLong = "Shorten the calculation to 256 characters and 64 numbers, operators and parentheses."
  if (source.length > 256) return {value: null, error: tooLong}
  const tokens = source.slice(1).match(/\d+(?:\.\d+)?|\.\d+|[^\s]/gu) ?? []
  if (tokens.length > 64) return {value: null, error: tooLong}
  let index = 0
  let error = "Use decimal numbers, parentheses and the operators +, -, * or /."
  function factor(): number {
    const sign = tokens[index] === "-" ? -1 : 1
    if (tokens[index] === "+" || tokens[index] === "-") index++
    if (tokens[index] === "(") {
      index++
      const value = sum()
      if (tokens[index++] !== ")") return NaN
      return sign * value
    }
    return sign * Number(tokens[index++])
  }
  function product(): number {
    let value = factor()
    while (tokens[index] === "*" || tokens[index] === "/") {
      const operator = tokens[index++]
      const next = factor()
      if (operator === "/" && next === 0) {
        error = "Use a divisor other than zero."
        return NaN
      }
      value = operator === "*" ? value * next : value / next
      if (!Number.isFinite(value)) return NaN
    }
    return value
  }
  function sum(): number {
    let value = product()
    while (tokens[index] === "+" || tokens[index] === "-") {
      const operator = tokens[index++]
      const next = product()
      value = operator === "+" ? value + next : value - next
      if (!Number.isFinite(value)) return NaN
    }
    return value
  }
  const value = sum()
  return index === tokens.length && Number.isFinite(value) ? {value, error: null} : {value: null, error}
}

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
