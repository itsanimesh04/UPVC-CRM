import { createContext, useContext, useId, type ComponentProps, type ReactNode } from 'react'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'

export const InDialogContext = createContext(false)

export function TextField({ label, suffix, ...props }: ComponentProps<typeof Input> & { label: string; suffix?: string }) {
  const id = useId()
  return <Field data-invalid={props['aria-invalid']}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="relative">
      <Input id={id} className={suffix ? 'pr-10' : ''} {...props} />
      {suffix && <span className="input-suffix">{suffix}</span>}
    </div>
  </Field>
}

export function Choice<T extends string>({ label, value, choices, onChange, placeholder }: {
  label: string; value: T | ''; choices: Record<T, string>; onChange(value: T): void; placeholder?: string
}) {
  const id = useId()
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select value={value} onValueChange={v => onChange(v as T)}>
      <SelectTrigger className="w-full" id={id} aria-label={label}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={4}>
        <SelectGroup>
          {(Object.keys(choices) as T[]).map(k => <SelectItem key={k} value={k}>{choices[k]}</SelectItem>)}
        </SelectGroup>
      </SelectContent>
    </Select>
  </Field>
}

export function Heading({ title, children }: { title: string; children: ReactNode }) {
  const inDialog = useContext(InDialogContext)
  if (!inDialog) {
    return (
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
        <p className="text-sm text-muted-foreground">{children}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2 pr-5">
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{children}</DialogDescription>
    </div>
  )
}

export function Actions({ cancel, submit, children }: { cancel(): void; submit: string; children?: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-2">
    {children}
    <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
    <Button type="submit">{submit}</Button>
  </div>
}
