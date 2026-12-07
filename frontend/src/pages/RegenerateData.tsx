import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import type { SeedStats } from '../api/types'
import { Alert, Button, Card, ConfirmDialog, Field, PageHeader } from '../components/ui'
import { count, decimal } from '../lib/format'
import { fieldErrors, num } from '../lib/forms'

/** Rebuild the synthetic world from a seed. Its own page, under Data, so it doesn't sit beside everyday settings. */
export default function RegenerateData() {
  const qc = useQueryClient()
  const [seed, setSeed] = useState('42')
  const [customers, setCustomers] = useState('50000')
  const [confirm, setConfirm] = useState(false)
  const regen = useMutation({
    mutationFn: () => api.post<SeedStats>('/api/admin/regenerate', { seed: num(seed), n_customers: num(customers) }),
    onSuccess: () => {
      setConfirm(false)
      qc.invalidateQueries()
    },
    onError: () => setConfirm(false),
  })
  const errors = fieldErrors(regen.error)

  return (
    <>
      <PageHeader title="Regenerate data" />
      <Alert tone="danger" title="This deletes every experiment and resets the market model.">
        Customers and 12 months of history are rebuilt from the seed. Segment definitions are kept. The same seed always gives
        the same data.
      </Alert>
      <Card title="New data">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Seed" className="w-40" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value)} error={errors.seed} />
          <Field
            label="Customers"
            className="w-48"
            inputMode="numeric"
            value={customers}
            onChange={(e) => setCustomers(e.target.value)}
            error={errors.n_customers}
            hint="100 to 100,000"
          />
          <Button variant="danger" onClick={() => setConfirm(true)} disabled={regen.isPending}>
            Regenerate data…
          </Button>
        </div>
        {regen.isSuccess && (
          <Alert tone="info" title="Data regenerated.">
            {count(regen.data.customers)} customers and {count(regen.data.transfers)} transfers in {decimal(regen.data.seconds, 1)} s.
          </Alert>
        )}
        {regen.isError && Object.keys(errors).length === 0 && <Alert tone="danger" title="Regeneration failed." />}
      </Card>

      <ConfirmDialog
        open={confirm}
        title="Regenerate the data?"
        confirmLabel="Delete experiments and regenerate"
        danger
        busy={regen.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => regen.mutate()}
      >
        <p>This deletes all experiments. Segment definitions are kept.</p>
        <p className="mt-2">Market model settings go back to the defaults (version 1). This takes a few seconds.</p>
      </ConfirmDialog>
    </>
  )
}
