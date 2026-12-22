import {
  adjustmentsSchema, describePart, rateIds, ratesSchema, type Adjustments, type Book, type Rates,
} from '@shared'

export const adjustmentNames = { markup: 'Markup', discount: 'Discount', tax: 'Tax' }
export const adjustmentKeys = Object.keys(adjustmentNames) as (keyof Adjustments)[]

export function pricingFields(rates: Rates, adjustments: Adjustments) {
  const values = { ...rates, ...adjustments }
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value ?? '')]))
}

function decimal(value: string, blank: number | null) {
  const input = value.trim()
  if (!input) return blank
  return /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(input) ? Number(input) : NaN
}

// Use the same validated values for the live preview and the single undoable Apply action.
export function parsePricing(fields: Record<string, string>,book?:Book) {
  const adjustments = adjustmentsSchema.safeParse(Object.fromEntries(
    adjustmentKeys.map(id => [id, decimal(fields[id], 0)]),
  ))
  if (!adjustments.success) {
    const id = adjustments.error.issues[0].path[0] as keyof Adjustments
    return { error: { id, message: adjustmentNames[id] + ' must be 0–100% with up to two decimals.' } }
  }
  const rates = ratesSchema.safeParse(Object.fromEntries(
    (book?.definitions.parts.map(p=>p.id)??rateIds).map(id => [id, decimal(fields[id]??"", null)]),
  ))
  if (!rates.success) {
    const id = rates.error.issues[0].path[0] as string
    return { error: { id, message: 'Enter a rate between ₹0 and ₹10,00,000 with up to two decimals for ' + describePart(book,id).name + '.' } }
  }
  return { data: { rates: rates.data, adjustments: adjustments.data } }
}
