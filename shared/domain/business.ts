import Decimal from 'decimal.js'
import { z } from 'zod'
import { paperSchema, samplePaper, type Paper } from './paper'
import { decimalField } from './stock'

export const orgRoles = ['owner', 'admin', 'estimator', 'workshop', 'viewer'] as const
export type OrgRole = (typeof orgRoles)[number]

export const orgRoleLabels: Record<OrgRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  estimator: 'Estimator',
  workshop: 'Workshop',
  viewer: 'Viewer',
}

export function rolePermissions(role: OrgRole) {
  const admin = role === 'owner' || role === 'admin'
  const sales = admin || role === 'estimator'
  const shop = sales || role === 'workshop'
  return {
    canEditCatalog: admin,
    canEditBusinessSettings: admin,
    canManageTeam: admin,
    canApproveRevisions: admin,
    canEditQuotes: sales,
    canConvertOrder: sales,
    canEditCustomers: sales,
    canViewCosts: sales,
    canUpdateProduction: shop,
  }
}

export const currencies = ['INR', 'USD', 'EUR', 'GBP', 'AED'] as const
export type Currency = (typeof currencies)[number]

export const currencyConfig: Record<Currency, { locale: string; symbol: string; label: string }> = {
  INR: { locale: 'en-IN', symbol: '₹', label: 'INR (₹)' },
  USD: { locale: 'en-US', symbol: '$', label: 'USD ($)' },
  EUR: { locale: 'de-DE', symbol: '€', label: 'EUR (€)' },
  GBP: { locale: 'en-GB', symbol: '£', label: 'GBP (£)' },
  AED: { locale: 'en-AE', symbol: 'AED ', label: 'AED' },
}

export function formatCurrency(amount: number, currency: Currency = 'INR'): string {
  const { locale } = currencyConfig[currency]
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount)
}

export const businessSettingsSchema = z.object({
  company: z.string().trim().min(1, 'Enter a business name.').max(72),
  legalName: z.string().trim().max(100).default(''),
  gstin: z.string().trim().max(32).default(''),
  contact: z.string().trim().max(180).default(''),
  address: z.string().trim().max(240).default(''),
  website: z.string().trim().max(120).default(''),
  logo: paperSchema.shape.logo,
  signer: z.string().trim().max(72).default('Workshop manager'),
  currency: z.enum(currencies).default('INR'),
  quotePrefix: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,8}$/, 'Use 1–8 letters, digits or hyphens.')
    .default('QT'),
  orderPrefix: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,8}$/, 'Use 1–8 letters, digits or hyphens.')
    .default('ORD'),
  labelPrefix: paperSchema.shape.prefix.default('GW'),
  validityDays: z.number().int().min(1).max(365).default(14),
  terms: z.string().trim().max(600).default(samplePaper.terms),
  areaUnit: z.enum(['m²', 'ft²']).default('m²'),
  defaultUnit: z.enum(['mm', 'ft']).default('mm'),
  defaultWaste: decimalField(100).default(0),
  defaultMarkup: decimalField(100).default(0),
  defaultTax: decimalField(100).default(0),
})

export type BusinessSettings = z.infer<typeof businessSettingsSchema>

export const sampleBusiness: BusinessSettings = businessSettingsSchema.parse({
  company: samplePaper.company,
  legalName: '',
  gstin: '',
  contact: samplePaper.contact,
  address: '',
  website: '',
  signer: samplePaper.signer,
  currency: 'INR',
  quotePrefix: 'QT',
  orderPrefix: 'ORD',
  labelPrefix: samplePaper.prefix,
  validityDays: samplePaper.validity,
  terms: samplePaper.terms,
  areaUnit: samplePaper.areaUnit,
  defaultUnit: 'mm',
  defaultWaste: 0,
  defaultMarkup: 0,
  defaultTax: 0,
})

export function paperFromBusiness(business: BusinessSettings, current?: Paper): Paper {
  return paperSchema.parse({
    company: business.company,
    contact: business.contact,
    logo: business.logo ?? current?.logo,
    validity: business.validityDays,
    terms: business.terms,
    signer: business.signer,
    site: current?.site ?? '',
    prefix: business.labelPrefix,
    columns: current?.columns ?? samplePaper.columns,
    areaUnit: business.areaUnit,
  })
}

export function formatOrderNumber(prefix: string, seq: number): string {
  return `${prefix}-${String(new Decimal(seq).toNumber()).padStart(4, '0')}`
}
