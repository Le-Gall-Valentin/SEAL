// API publique de la tranche send-receipts (ADR 0012, ADR 0049) : accusés signés du lecteur (NR-04).
export {
  createSendReceiptsApi,
  type ISendReceiptsApi,
  type OutgoingReceipt,
} from './api/sendReceiptsApi'
export { SendReceiptsApiProvider } from './model/sendReceiptsPort'
export { usePreviewReceipts, useReceiptSender } from './model/useReceiptSender'
