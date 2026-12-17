import { createPort } from '@/shared/lib'
import type { ICamera } from '../api/ICamera'

const port = createPort<ICamera>('CameraProvider')

/** KEY-53, ADR 0059 : la caméra, injectée par la racine de composition, remplacée dans les tests. */
export const CameraProvider = port.Provider
export const useCamera = port.usePort
