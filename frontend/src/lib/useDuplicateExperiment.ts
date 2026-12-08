import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import type { Experiment } from '../api/types'

/** Copy an experiment as a new draft (same setup and seed) and open the copy in the editor to change and run. */
export function useDuplicateExperiment() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: (id: number) => api.post<Experiment>(`/api/experiments/${id}/duplicate`, {}),
    onSuccess: (copy) => {
      qc.invalidateQueries({ queryKey: ['experiments'] })
      navigate(`/experiments/${copy.experiment_id}/edit`)
    },
  })
}
