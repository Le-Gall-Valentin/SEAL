/**
 * MSG-50, ADR 0060 (décision 8) : fige les encapsulations X-Wing des vecteurs. gen_vectors.py écrit ses demandes
 * (clé publique, info, AAD, CEK, aléa de 64 octets) dans src/protocol/tools/xwing-requests.json ; ce script les scelle
 * par @hpke/hybridkem-x-wing, à aléa fixé, et écrit src/protocol/tools/xwing-wraps.json, que le générateur rouvre
 * ensuite par cryptography, implémentation indépendante. Depuis src/client : node tools/xwing-wraps.ts
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { Aes256Gcm, CipherSuite, HkdfSha256 } from '@hpke/core'
import { XWing } from '@hpke/hybridkem-x-wing'

interface Request {
  readonly publicKey: string
  readonly info: string
  readonly aad: string
  readonly cek: string
  readonly eseed: string
}

const TOOLS = new URL('../../protocol/tools/', import.meta.url)
const bytes = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'))
const text = (data: ArrayBuffer) => Buffer.from(data).toString('base64url')

const kem = new XWing()
const suite = new CipherSuite({ kem, kdf: new HkdfSha256(), aead: new Aes256Gcm() })
const requests = JSON.parse(
  readFileSync(new URL('xwing-requests.json', TOOLS), 'utf8'),
) as Request[]
const frozen = []
for (const request of requests) {
  const sealed = await suite.seal(
    {
      recipientPublicKey: await kem.deserializePublicKey(bytes(request.publicKey)),
      info: bytes(request.info),
      ekm: bytes(request.eseed),
    },
    bytes(request.cek),
    bytes(request.aad),
  )
  frozen.push({ request, enc: text(sealed.enc), wrappedCek: text(sealed.ct) })
}
writeFileSync(new URL('xwing-wraps.json', TOOLS), `${JSON.stringify(frozen, null, 2)}\n`)
console.log(`${String(frozen.length)} encapsulations X-Wing figées`)
