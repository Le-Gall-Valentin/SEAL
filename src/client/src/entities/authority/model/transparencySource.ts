import type { TransparencySource } from '@/shared/crypto'
import type { IAuthorityApi } from '../api/IAuthorityApi'

/** KEY-15 : les trois routes du journal, sous un signal d'annulation facultatif. */
export function transparencySource(api: IAuthorityApi, signal?: AbortSignal): TransparencySource {
  return {
    head: () => api.fetchTreeHead(signal),
    inclusion: (serial, treeSize) => api.fetchInclusion(serial, treeSize, signal),
    consistency: (from, to) => api.fetchConsistency(from, to, signal),
  }
}
