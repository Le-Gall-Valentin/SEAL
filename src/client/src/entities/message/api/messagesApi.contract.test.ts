import { describe, expect, it } from 'vitest'
import { contractMismatches } from '@/shared/api/testing/openapiContract'
import {
  GROUP_OP,
  GROUP_OPS,
  HISTORY_PAGE,
  RECEIPT,
  RECEIPTS,
  RECORDED_CERTIFICATE,
  STORED_ENVELOPE,
} from './messagesApi'

describe('entities/message : contrat des réponses de /api/v1 (API-03, ADR 0057 décision 12)', () => {
  it('API-03 : STORED_ENVELOPE suit MessageView de src/protocol/openapi.json', () => {
    expect(contractMismatches(STORED_ENVELOPE, 'MessageView')).toEqual([])
  })

  it('API-03 : HISTORY_PAGE suit MessagesPageView de src/protocol/openapi.json', () => {
    expect(contractMismatches(HISTORY_PAGE, 'MessagesPageView')).toEqual([])
  })

  it('API-03 : RECORDED_CERTIFICATE suit RecordedCertificateView de src/protocol/openapi.json', () => {
    expect(contractMismatches(RECORDED_CERTIFICATE, 'RecordedCertificateView')).toEqual([])
  })

  it('API-03 : GROUP_OP suit GroupOpView de src/protocol/openapi.json', () => {
    expect(contractMismatches(GROUP_OP, 'GroupOpView')).toEqual([])
  })

  it('API-03 : GROUP_OPS suit GroupOpsPageView de src/protocol/openapi.json', () => {
    expect(contractMismatches(GROUP_OPS, 'GroupOpsPageView')).toEqual([])
  })

  it('API-03 : RECEIPT suit ReceiptView de src/protocol/openapi.json', () => {
    expect(contractMismatches(RECEIPT, 'ReceiptView')).toEqual([])
  })

  it('API-03 : RECEIPTS suit ReceiptsPageView de src/protocol/openapi.json', () => {
    expect(contractMismatches(RECEIPTS, 'ReceiptsPageView')).toEqual([])
  })
})
