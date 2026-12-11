import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

const CHANNEL = 'seal-settings'

/** Distingue cet onglet des autres ; aucun secret, seulement l'origine temporelle du document. */
const SOURCE = String(performance.timeOrigin)

interface SettingsSaved {
  readonly source: string
  readonly key: readonly string[]
}

function isSettingsSaved(data: unknown): data is SettingsSaved {
  if (typeof data !== 'object' || data === null || !('source' in data) || !('key' in data)) {
    return false
  }
  const { source, key } = data
  return (
    typeof source === 'string' &&
    Array.isArray(key) &&
    key.length > 0 &&
    key[0] === 'account' &&
    key.every((part) => typeof part === 'string')
  )
}

/**
 * ACC-05, ACC-06, ADR 0056 (décision 20) : prévient les autres onglets qu'un réglage du compte vient d'être enregistré.
 * Le message ne porte que la clé de la requête, aucun contenu.
 */
export function announceSettingsSaved(queryKey: readonly string[]): void {
  if (typeof BroadcastChannel === 'undefined') {
    return
  }
  const channel = new BroadcastChannel(CHANNEL)
  const message: SettingsSaved = { source: SOURCE, key: queryKey }
  channel.postMessage(message)
  channel.close()
}

/**
 * ACC-05, ACC-06 : un réglage enregistré dans un autre onglet rend celui de cet onglet périmé : il est relu, et le
 * prochain choix d'ici n'écrase pas celui de là-bas avec une copie ancienne.
 */
export function useSettingsSync(): void {
  const client = useQueryClient()
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') {
      return
    }
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = (event: MessageEvent) => {
      const data: unknown = event.data
      if (isSettingsSaved(data) && data.source !== SOURCE) {
        void client.invalidateQueries({ queryKey: data.key })
      }
    }
    return () => {
      channel.close()
    }
  }, [client])
}
