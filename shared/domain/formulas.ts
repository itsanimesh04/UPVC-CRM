import Decimal from 'decimal.js'
import { z } from 'zod'

// TODO: confirm production deduction/hardware formulas with a fabricator before real use.
export const formulaVariables = [
  'W',
  'H',
  'INSIDE_W',
  'INSIDE_H',
  'SW',
  'SH',
  'GW',
  'GH',
  'P',
  'Q',
  'FRAME_W',
  'SASH_W',
  'OVERLAP',
  'GLASS_GAP',
  'FRAME_TRIM',
  'STEEL_TRIM',
  'CUT',
  'EXPOSED_M',
  'SEALANT_COVERAGE',
] as const

export type FormulaVar = (typeof formulaVariables)[number]
export type FormulaScope = Record<FormulaVar, number>

const allowedFunctions = ['min', 'max', 'ceil', 'floor', 'round', 'abs'] as const
type AllowedFn = (typeof allowedFunctions)[number]

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; name: string }
  | { kind: 'op'; op: '+' | '-' | '*' | '/' }
  | { kind: 'paren'; value: '(' | ')' }
  | { kind: 'comma' }

const maxFormulaLength = 160
const maxTokens = 96

function tokenize(source: string): Token[] {
  if (source.length > maxFormulaLength) throw new Error(`Formula exceeds ${maxFormulaLength} characters.`)
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9.]/.test(ch)) {
      const slice = source.slice(i)
      const match = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(slice)
      if (!match) throw new Error(`Invalid number near "${source.slice(i, i + 8)}".`)
      tokens.push({ kind: 'num', value: Number(match[0]) })
      i += match[0].length
      continue
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(i))!
      tokens.push({ kind: 'id', name: match[0] })
      i += match[0].length
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ kind: 'op', op: ch })
      i++
      continue
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ kind: 'paren', value: ch })
      i++
      continue
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma' })
      i++
      continue
    }
    throw new Error(`Unsupported character "${ch}" in formula.`)
  }
  if (tokens.length > maxTokens) throw new Error('Formula is too complex.')
  return tokens
}

// Pure recursive-descent arithmetic evaluator using Decimal; never uses eval or Function.
export function evaluateFormula(expression: string, vars: Partial<FormulaScope>): number {
  const tokens = tokenize(expression.trim())
  if (!tokens.length) throw new Error('Formula cannot be empty.')
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseExpr(): Decimal {
    let left = parseTerm()
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op.match(/^[+-]$/)) {
      const op = (consume() as { kind: 'op'; op: '+' | '-' }).op
      const right = parseTerm()
      left = op === '+' ? left.plus(right) : left.minus(right)
    }
    return left
  }

  function parseTerm(): Decimal {
    let left = parseUnary()
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; op: string }).op.match(/^[*/]$/)) {
      const op = (consume() as { kind: 'op'; op: '*' | '/' }).op
      const right = parseUnary()
      if (op === '/') {
        if (right.isZero()) throw new Error('Division by zero in formula.')
        left = left.div(right)
      } else {
        left = left.times(right)
      }
    }
    return left
  }

  function parseUnary(): Decimal {
    const t = peek()
    if (t?.kind === 'op' && (t.op === '+' || t.op === '-')) {
      consume()
      const val = parseUnary()
      return t.op === '-' ? val.negated() : val
    }
    return parsePrimary()
  }

  function applyFn(fn: AllowedFn, args: Decimal[]): Decimal {
    if (fn === 'min' || fn === 'max') {
      if (args.length < 1) throw new Error(`${fn}() requires at least one argument.`)
      return args.reduce((acc, v) => (fn === 'min' ? Decimal.min(acc, v) : Decimal.max(acc, v)))
    }
    if (args.length !== 1) throw new Error(`${fn}() takes exactly one argument.`)
    const x = args[0]
    if (fn === 'ceil') return x.ceil()
    if (fn === 'floor') return x.floor()
    if (fn === 'round') return x.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    return x.abs()
  }

  function parsePrimary(): Decimal {
    const t = consume()
    if (!t) throw new Error('Unexpected end of formula.')
    if (t.kind === 'num') return new Decimal(t.value)
    if (t.kind === 'paren' && t.value === '(') {
      const value = parseExpr()
      const close = consume()
      if (close?.kind !== 'paren' || close.value !== ')') throw new Error('Missing closing parenthesis.')
      return value
    }
    if (t.kind === 'id') {
      if (peek()?.kind === 'paren' && (peek() as { kind: 'paren'; value: string }).value === '(') {
        if (!(allowedFunctions as readonly string[]).includes(t.name)) {
          throw new Error(`Unsupported function "${t.name}".`)
        }
        consume() // '('
        const args: Decimal[] = []
        if (peek()?.kind !== 'paren' || (peek() as { kind: 'paren'; value: string }).value !== ')') {
          args.push(parseExpr())
          while (peek()?.kind === 'comma') {
            consume()
            args.push(parseExpr())
          }
        }
        const close = consume()
        if (close?.kind !== 'paren' || close.value !== ')') {
          throw new Error(`Missing closing parenthesis after ${t.name}().`)
        }
        return applyFn(t.name as AllowedFn, args)
      }
      if (!(formulaVariables as readonly string[]).includes(t.name)) {
        throw new Error(`Unknown variable "${t.name}".`)
      }
      const value = vars[t.name as FormulaVar]
      if (value === undefined || !Number.isFinite(value)) {
        throw new Error(`Variable "${t.name}" is not available in this context.`)
      }
      return new Decimal(value)
    }
    throw new Error('Unexpected token in formula.')
  }

  const result = parseExpr()
  if (pos < tokens.length) throw new Error('Unexpected trailing input in formula.')
  const num = result.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber()
  if (!Number.isFinite(num)) throw new Error('Formula produced a non-finite number.')
  return num
}

const sampleTestScope: FormulaScope = {
  W: 1800,
  H: 1200,
  INSIDE_W: 1716,
  INSIDE_H: 1116,
  SW: 858,
  SH: 1116,
  GW: 778,
  GH: 1036,
  P: 2,
  Q: 1,
  FRAME_W: 42,
  SASH_W: 40,
  OVERLAP: 0,
  GLASS_GAP: 0,
  FRAME_TRIM: 0,
  STEEL_TRIM: 24,
  CUT: 1800,
  EXPOSED_M: 6,
  SEALANT_COVERAGE: 8,
}

export function validateFormula(expression: string): string | null {
  const trimmed = expression.trim()
  if (!trimmed) return null
  try {
    const out = evaluateFormula(trimmed, sampleTestScope)
    if (out < 0) return 'Formula must not evaluate to a negative value on standard dimensions.'
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Invalid formula.'
  }
}

export const formulaExprSchema = z
  .string()
  .max(maxFormulaLength)
  .superRefine((expr, ctx) => {
    const message = validateFormula(expr)
    if (message) ctx.addIssue({ code: 'custom', message })
  })

// Optional catalog-level overrides. Blank or omitted formulas retain the built-in workshop logic.
export const formulasSchema = z
  .object({
    frameCut: formulaExprSchema.optional(),
    sashCut: formulaExprSchema.optional(),
    reinforcementCut: formulaExprSchema.optional(),
    beadCut: formulaExprSchema.optional(),
    interlockCut: formulaExprSchema.optional(),
    screwCount: formulaExprSchema.optional(),
    gasketLength: formulaExprSchema.optional(),
    sealantCartridges: formulaExprSchema.optional(),
  })
  .optional()

export type Formulas = z.infer<typeof formulasSchema>

export const defaultFormulaHints: Record<
  keyof NonNullable<Formulas>,
  { label: string; placeholder: string; unit: string }
> = {
  frameCut: { label: 'Frame cut length', placeholder: 'CUT - FRAME_TRIM', unit: 'mm' },
  sashCut: { label: 'Sash cut length', placeholder: 'CUT', unit: 'mm' },
  reinforcementCut: { label: 'Steel reinforcement cut', placeholder: 'CUT - STEEL_TRIM', unit: 'mm' },
  beadCut: { label: 'Glass bead cut', placeholder: 'CUT', unit: 'mm' },
  interlockCut: { label: 'Interlock / astragal cut', placeholder: 'SH', unit: 'mm' },
  screwCount: { label: 'Corner screws per sash', placeholder: '16', unit: 'pc' },
  gasketLength: { label: 'Glazing seal per pane', placeholder: '(GW + GH) * 2 / 1000', unit: 'm' },
  sealantCartridges: {
    label: 'Sealant cartridges',
    placeholder: 'ceil(EXPOSED_M / SEALANT_COVERAGE)',
    unit: 'pc',
  },
}
