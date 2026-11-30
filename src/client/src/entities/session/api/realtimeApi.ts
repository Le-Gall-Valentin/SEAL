import { NetworkError } from '@/shared/lib'
import { createRealtimeConnection, type RealtimeConnection, type SocketFactory } from '@/shared/ws'
import type { IRealtimeApi } from './IRealtimeApi'

/** TRN-10, TRN-02 : même origine que la page, donc même cookie de session et même hôte autorisé par la CSP. */
export function realtimeUrl(location: Pick<Location, 'protocol' | 'host'>): string {
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`
}

/** L'adaptateur du port ; les tests injectent une fausse WebSocket. */
export function createRealtimeApi(
  createSocket?: SocketFactory,
  location?: Pick<Location, 'protocol' | 'host'>,
): IRealtimeApi {
  let current: RealtimeConnection | null = null
  return {
    connect(listener) {
      let cut = false
      const connection = createRealtimeConnection({
        url: realtimeUrl(location ?? window.location),
        onFrame: listener.onEvent,
        onOpen: () => {
          if (cut) {
            cut = false
            listener.onStatus('restored')
          }
          listener.onOpen()
        },
        onCut: () => {
          if (!cut) {
            cut = true
            listener.onStatus('cut')
          }
        },
        onEnd: listener.onEnd,
        beforeReconnect: listener.beforeReconnect,
        onUnreachable: listener.onUnreachable,
        ...(createSocket === undefined ? {} : { createSocket }),
      })
      current = connection
      return () => {
        connection.close()
        if (current === connection) {
          current = null
        }
      }
    },
    send(type, payload, replyType) {
      return current === null
        ? Promise.reject(new NetworkError())
        : current.send(type, payload, replyType)
    },
  }
}

export const realtimeApi: IRealtimeApi = createRealtimeApi()
