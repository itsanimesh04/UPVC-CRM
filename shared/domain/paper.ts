import { z } from 'zod'

// Only embed local raster images. Never load a customer-supplied remote URL in a printout.
export const paperSchema = z.object({
  company: z.string().trim().min(1, 'Enter the company name.').max(72),
  contact: z.string().trim().max(180),
  logo: z
    .string()
    .max(145000)
    .regex(/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/)
    .optional(),
  validity: z.number().int().min(1).max(365),
  terms: z.string().trim().max(600),
  signer: z.string().trim().max(72),
  site: z.string().trim().max(200),
  prefix: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,10}$/, 'Use 1–10 letters, digits or hyphens for the label prefix.'),
  columns: z.union([z.literal(2), z.literal(3)]),
  areaUnit: z.enum(['m²', 'ft²']),
})
export type Paper = z.infer<typeof paperSchema>
export const samplePaper: Paper = {
  company: 'Grove Workshop',
  contact: 'Pune · hello@example.com',
  validity: 14,
  terms: '50% deposit on approval. Balance on installation. Dimensions subject to a final site survey.',
  signer: 'Workshop manager',
  site: '',
  prefix: 'GW',
  columns: 2,
  areaUnit: 'm²',
}
export const taskKeys = ['survey', 'fit', 'seal', 'handover'] as const
export const installationSchema = z.record(
  z.string(),
  z.object({
    size: z.string(),
    done: z.array(z.enum(taskKeys)).max(taskKeys.length),
  }),
)
