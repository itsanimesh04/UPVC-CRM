import { useState } from 'react'
import { Actions, Heading, TextField } from '@/components/controls'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { samplePaper, paperSchema, type Paper } from '@shared'
import { useWorkspace } from '@/store'

async function readLogo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 102400)
    throw Error('Choose a PNG, JPEG or WebP logo up to 100 KB.')
  const result = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Unable to read this file.'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = result
  await image.decode()
  if (image.width > 2400 || image.height > 2400) throw Error('Scale the logo to at most 2400 pixels per side.')
  return result
}

export function ReportSettings({ close }: { close: () => void }) {
  const { draft, quotes, editQuote } = useWorkspace()
  const [paper, setPaper] = useState<Paper>(draft.paper ?? samplePaper)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const change = (values: Partial<Paper>) => setPaper((p) => ({ ...p, ...values }))
  const saved = quotes.filter((q) => q.id !== draft.id && q.paper)
  function apply() {
    if (busy) return
    const result = paperSchema.safeParse(paper)
    if (!result.success) return setError(result.error.issues[0].message)
    editQuote({ ...draft, paper: result.data })
    close()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[620px]">
        <Heading title="Report settings">
          Apply to {draft.number}, then save the quote to keep these settings in this browser. Use sample
          information only.
        </Heading>
        <form
          className="report-settings"
          onSubmit={(e) => {
            e.preventDefault()
            apply()
          }}
        >
          {saved.length > 0 && (
            <label className="col-span-full">
              Copy company and terms
              <select
                value=""
                disabled={busy}
                onChange={(e) => {
                  const template = saved.find((q) => q.id === e.target.value)?.paper
                  if (template) {
                    setPaper({ ...template, site: paper.site })
                    setError('')
                  }
                }}
              >
                <option value="">Choose a saved quote…</option>
                {saved.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.number} · {q.paper?.company}
                  </option>
                ))}
              </select>
            </label>
          )}
          <TextField
            label="Company name"
            required
            maxLength={72}
            value={paper.company}
            onChange={(e) => change({ company: e.target.value })}
          />
          <TextField
            label="Contact details"
            maxLength={180}
            value={paper.contact}
            onChange={(e) => change({ contact: e.target.value })}
          />
          <div className="col-span-full flex flex-wrap items-center gap-3">
            <label className="min-w-0 flex-1 text-sm font-medium">
              Company logo
              <input
                type="file"
                aria-label="Company logo"
                disabled={busy}
                className="mt-1 block w-full text-xs file:mr-2 file:rounded-md file:border file:px-2 file:py-1.5"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  setBusy(true)
                  setError('')
                  try {
                    change({ logo: await readLogo(file) })
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Invalid logo.')
                  } finally {
                    setBusy(false)
                  }
                }}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                PNG, JPG or WebP · up to 100 KB
              </span>
            </label>
            {paper.logo && (
              <>
                <img className="h-12 max-w-24 object-contain" src={paper.logo} alt="Selected logo" />
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => change({ logo: undefined })}
                >
                  Remove logo
                </Button>
              </>
            )}
          </div>
          <div className="col-span-full">
            <TextField
              label="Installation site"
              placeholder="Use customer address"
              maxLength={200}
              value={paper.site}
              onChange={(e) => change({ site: e.target.value })}
            />
          </div>
          <TextField
            label="Validity in days"
            required
            min={1}
            max={365}
            type="number"
            value={paper.validity || ''}
            onChange={(e) => change({ validity: Number(e.target.value) })}
          />
          <TextField
            label="Authorized signer"
            maxLength={72}
            value={paper.signer}
            onChange={(e) => change({ signer: e.target.value })}
          />
          <label className="col-span-full">
            Payment &amp; terms
            <textarea
              aria-label="Payment &amp; terms"
              value={paper.terms}
              maxLength={600}
              rows={3}
              onChange={(e) => change({ terms: e.target.value })}
            />
          </label>
          <div className="col-span-full grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label>
              Area unit
              <select
                aria-label="Area unit"
                value={paper.areaUnit}
                onChange={(e) => change({ areaUnit: e.target.value === 'm²' ? 'm²' : 'ft²' })}
              >
                <option>m²</option>
                <option>ft²</option>
              </select>
            </label>
            <TextField
              label="Label prefix"
              required
              maxLength={10}
              value={paper.prefix}
              onChange={(e) => change({ prefix: e.target.value })}
            />
            <label>
              Labels per row
              <select aria-label="Labels per row" value={paper.columns} onChange={(e) => change({ columns: e.target.value === '2' ? 2 : 3 })}>
                <option>2</option>
                <option>3</option>
              </select>
            </label>
          </div>
          {error && (
            <p role="alert" className="col-span-full text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="col-span-full">
            <Actions cancel={close} submit={busy ? 'Reading logo…' : 'Apply settings'}>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                className="mr-auto"
                onClick={() => {
                  setPaper(samplePaper)
                  setError('')
                }}
              >
                Reset sample
              </Button>
            </Actions>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
