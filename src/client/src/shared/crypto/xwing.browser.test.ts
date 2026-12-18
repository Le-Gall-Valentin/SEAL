import { commands } from 'vitest/browser'
import { describeXWingVectors } from './testing/xwingVectorSuite'
import { record } from './testing/vectorReader'

// QA-02, MSG-50 : xwing.json rejoué dans Chromium (BoringSSL), et non seulement sous Node.
// Chemins relatifs à la racine du client (src/client), comme les résout commands.readFile.
async function vectors(name: string) {
  return record(JSON.parse(await commands.readFile(`../protocol/vectors/${name}`)))
}

describeXWingVectors(
  await vectors('xwing.json'),
  await vectors('envelope.json'),
  await vectors('identity.json'),
  'Chromium',
)
