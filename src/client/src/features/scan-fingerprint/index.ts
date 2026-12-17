// API publique de la tranche scan-fingerprint (ADR 0012) : vérification d'une empreinte par QR et caméra (KEY-53,
// ADR 0059).
export { browserCamera } from './api/browserCamera'
export { type ICamera } from './api/ICamera'
export { CameraProvider } from './model/cameraPort'
export { type ScannedContact } from './ui/ScanFingerprintDialog'
export { ScanFingerprintButton } from './ui/ScanFingerprintButton'
