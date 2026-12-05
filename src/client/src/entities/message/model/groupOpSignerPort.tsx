import type { ReactNode } from 'react'
import { createPort } from '@/shared/lib'
import { type IGroupOpSigner, useGroupOpSigner } from './groupOpSigner'

// ADR 0024, point 7 : le signataire des actions de groupe, fourni par la racine de composition ou par une doublure.
const port = createPort<IGroupOpSigner>('GroupOpSignerProvider')
export const GroupOpSignerProvider = port.Provider
export const useGroupOpSignerPort = port.usePort

/** GRP-10 : fournit le signataire réel, sous les ports des messages, du trousseau et le cache de requêtes. */
export function GroupOpSigning({ children }: { readonly children: ReactNode }) {
  const signer = useGroupOpSigner()
  return <GroupOpSignerProvider api={signer}>{children}</GroupOpSignerProvider>
}
