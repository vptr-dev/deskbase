import { SourceSelect } from './ui'

const common = ['GBP', 'USD', 'EUR', 'CAD', 'AUD', 'JPY', 'INR', 'CHF', 'CNY', 'NZD', 'SEK', 'PLN']
const currencies = [...new Set([...common, ...Intl.supportedValuesOf('currency')])]
const names = new Intl.DisplayNames(undefined, { type: 'currency' })
const labelOf = (code: string): string => `${code} · ${names.of(code) || code}`
const options = currencies.map(code => ({ value: code, label: labelOf(code), group: common.includes(code) ? 'Common' : 'All currencies' }))

export function CurrencySelect({ label, value, onChange }: { label: string; value: string; onChange: (code: string) => void }): JSX.Element {
  return <SourceSelect label={label} value={value} onChange={onChange}
    options={currencies.includes(value) ? options : [{ value, label: labelOf(value) }, ...options]} />
}
