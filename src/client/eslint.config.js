import { fileURLToPath } from 'node:url'
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import boundaries from 'eslint-plugin-boundaries'
import { importX } from 'eslint-plugin-import-x'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// ADR 0012, point 2 : chaque capacité sensible du navigateur n'est atteinte que depuis son segment de shared. Une
// globale est aussi refusée comme propriété de n'importe quel objet (window.fetch, globalThis.window.crypto).
const CAPABILITIES = {
  // WebCrypto, HPKE et le coffre des clés en IndexedDB (KEY-40, KEY-41).
  crypto: {
    folder: 'src/shared/crypto',
    message:
      'Seul src/shared/crypto/ appelle WebCrypto, HPKE et IndexedDB (ADR 0012, KEY-40) : passez par son API publique.',
    globals: ['crypto', 'indexedDB'],
    properties: [],
    // navigator.storage.persist() protège le coffre de l'éviction (ADR 0012, audit, Q6).
    qualifiedProperties: [{ object: 'navigator', property: 'storage' }],
    // mlkem : primitive ML-KEM de la bibliothèque X-Wing, hissée dans node_modules (MSG-50, ADR 0060, décision 2).
    importPaths: ['crypto', 'node:crypto', 'idb', 'mlkem'],
    importPatterns: ['@hpke/*', '@noble/*', 'idb/*', 'mlkem/*'],
    // Mêmes cibles pour import(), que no-restricted-imports ne voit pas (esquery n'admet pas « / » dans un motif).
    dynamicImport: String.raw`/^(node:)?crypto$|^(idb|mlkem)\b|^@(hpke|noble)\b/`,
  },
  // Toutes les voies HTTP du navigateur, et le cookie XSRF-TOKEN que le client HTTP renvoie en en-tête.
  http: {
    folder: 'src/shared/api',
    message:
      'Seul src/shared/api/ appelle le réseau HTTP (ADR 0012) : passez par le segment api/ de la tranche.',
    globals: ['fetch', 'XMLHttpRequest', 'EventSource', 'WebTransport'],
    properties: ['sendBeacon', 'cookie'],
    qualifiedProperties: [],
    importPaths: [],
    importPatterns: [],
    dynamicImport: null,
  },
  // ADR 0056 (décision 10), exception au point 2 de l'ADR 0012 : deux drapeaux du verrou de l'écran, sans secret.
  screenLock: {
    folder: 'src/shared/lib/screen-lock',
    message:
      'Aucun stockage web persistant (KEY-41) : seul src/shared/lib/screen-lock/ garde les drapeaux du verrou dans sessionStorage (ADR 0056).',
    globals: ['sessionStorage'],
    properties: [],
    qualifiedProperties: [],
    importPaths: [],
    importPatterns: [],
    dynamicImport: null,
  },
  ws: {
    folder: 'src/shared/ws',
    message:
      'Seul src/shared/ws/ ouvre une WebSocket (ADR 0012) : passez par le segment api/ de la tranche.',
    globals: ['WebSocket'],
    properties: [],
    qualifiedProperties: [],
    importPaths: [],
    importPatterns: [],
    dynamicImport: null,
  },
}
const PEER_TO_PEER =
  'Aucun canal pair à pair (ADR 0012) : la CSP ne borne pas WebRTC, qui contournerait shared/api et shared/ws.'
const STORAGE =
  'Aucun stockage web persistant (KEY-41) : ni texte clair ni secret hors du coffre IndexedDB de shared/crypto.'
const RAW_HTML = 'Aucun rendu HTML brut (SEC-02, A05) : affichez du texte, React l’échappe.'
const CONSOLE =
  'Aucune écriture dans la console (SEC-21) : elle pourrait révéler un secret ou un texte clair.'
const GLOBAL_OBJECT =
  "L'objet global ne s'utilise que par un accès nommé, comme globalThis.addEventListener (ADR 0012) : un alias, un " +
  'accès calculé ou un passage en paramètre contourneraient les frontières de la cryptographie et du réseau.'
// ADR 0016 (Q3) : une valeur arbitraire de Tailwind n'est qu'une dimension. Un jeton qui a la forme d'une classe
// (variantes, utilitaire, valeur entre crochets ou parenthèses, ou propriété arbitraire) est examiné ; les autres
// chaînes (textes, sélecteurs) ne le sont pas.
const DIMENSION_UNITS =
  'px|rem|em|%|vh|vw|dvh|svh|lvh|dvw|svw|lvw|vmin|vmax|ch|ex|lh|fr|deg|turn|ms|s'
const CLASS_TOKEN =
  /^(?:[a-z0-9-]+:)*!?(?:-?[a-z][a-z0-9.-]*-(?:\[([^\]]*)\]|\(([^)]*)\))|(\[[a-z-]+:[^\]]*\]))!?$/
const NUMBER_WITH_UNIT = new RegExp(String.raw`-?\d*\.?\d+(?:${DIMENSION_UNITS})?`, 'g')

function isDimension(value) {
  const reduced = value
    .replace(/var\(--[a-z0-9-]+\)/g, '0')
    .replace(/\b(?:calc|min|max|clamp|repeat)\(/g, '(')
    .replace(/\bauto\b/g, '0')
    .replace(NUMBER_WITH_UNIT, '0')
  return /^[0()+\-*/_,]*$/.test(reduced)
}

function arbitraryValueProblem(token) {
  const match = CLASS_TOKEN.exec(token)
  if (match === null) return null
  const [, bracket, paren, property] = match
  if (property !== undefined) return 'property'
  if (paren !== undefined) return /^--[a-z0-9-]+$/.test(paren) ? null : 'value'
  return bracket !== undefined && isDimension(bracket) ? null : 'value'
}

// ADR 0017 : un texte affiché ou lu (entre balises, ou dans un attribut lu par les aides techniques) passe par t().
const TEXT_ATTRIBUTES = new Set([
  'alt',
  'aria-braillelabel',
  'aria-brailleroledescription',
  'aria-description',
  'aria-label',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
])
// Props d'un composant qui ne portent jamais de texte affiché (Q1) ; toute autre prop à mots passe par t().
const TECHNICAL_PROPS = new Set([
  'as',
  'autoComplete',
  'border',
  'className',
  'dir',
  'heading',
  'href',
  'htmlFor',
  'id',
  'inputMode',
  'key',
  'lang',
  'language',
  'method',
  'name',
  'rel',
  'role',
  'spacing',
  'src',
  'target',
  'to',
  'type',
  'variant',
])
const BUTTON_INPUT_TYPES = new Set(['button', 'reset', 'submit'])
const HAS_WORD = /[\p{L}\p{N}]/u

// Un texte à mots, même enveloppé dans une expression : ternaire, &&, concaténation, tableau, as, satisfies, !.
function hasWords(node) {
  switch (node?.type) {
    case 'Literal':
      return typeof node.value === 'string' && HAS_WORD.test(node.value)
    case 'TemplateLiteral':
      return node.quasis.some((quasi) => HAS_WORD.test(quasi.value.raw))
    case 'TaggedTemplateExpression':
      return hasWords(node.quasi)
    case 'ConditionalExpression':
      return hasWords(node.consequent) || hasWords(node.alternate)
    case 'LogicalExpression':
      return hasWords(node.left) || hasWords(node.right)
    case 'BinaryExpression':
      return node.operator === '+' && (hasWords(node.left) || hasWords(node.right))
    case 'ArrayExpression':
      return node.elements.some((element) => hasWords(element))
    case 'SequenceExpression':
      return hasWords(node.expressions.at(-1))
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
      return hasWords(node.expression)
    default:
      return false
  }
}

function attributeValue(node) {
  return node.value?.type === 'JSXExpressionContainer' ? node.value.expression : node.value
}

function isComponent(openingElement) {
  const { name } = openingElement
  return (
    name.type === 'JSXMemberExpression' ||
    (name.type === 'JSXIdentifier' && /^[A-Z]/.test(name.name))
  )
}

function isButtonInput(openingElement) {
  if (openingElement.name.type !== 'JSXIdentifier' || openingElement.name.name !== 'input')
    return false
  const type = openingElement.attributes.find(
    (attribute) => attribute.type === 'JSXAttribute' && attribute.name.name === 'type',
  )
  const value = type === undefined ? undefined : attributeValue(type)
  return value?.type === 'Literal' && BUTTON_INPUT_TYPES.has(value.value)
}

function isTextAttribute(node) {
  if (node.name.type !== 'JSXIdentifier') return false
  const name = node.name.name
  if (TEXT_ATTRIBUTES.has(name)) return true
  const element = node.parent
  if (name === 'value') return isButtonInput(element)
  if (!isComponent(element)) return false
  return !(
    TECHNICAL_PROPS.has(name) ||
    name.startsWith('data-') ||
    name.startsWith('on') ||
    name.startsWith('aria-')
  )
}

const noJsxLiteralText = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      text: 'Texte brut dans le JSX (ADR 0017) : passez par t(), avec les textes du segment i18n de la tranche.',
    },
  },
  create(context) {
    const report = (node) => context.report({ node, messageId: 'text' })
    return {
      JSXText: (node) => {
        if (HAS_WORD.test(node.value)) report(node)
      },
      'JSXElement > JSXExpressionContainer, JSXFragment > JSXExpressionContainer': (node) => {
        if (hasWords(node.expression)) report(node)
      },
      JSXAttribute: (node) => {
        if (isTextAttribute(node) && hasWords(attributeValue(node))) report(node)
      },
    }
  },
}

// ADR 0017 (Q2) : defineMessages ne s'importe que dans un segment i18n de tranche, un fichier *Messages.ts d'un
// segment de shared autre que shared/i18n, ou un test.
const MESSAGES_FILE =
  /\/src\/(?:(?:pages|widgets|features|entities)\/[^/]+\/i18n\/|shared\/(?!i18n\/)[^/]+\/[^/]*Messages\.ts$)|\.test\.tsx?$/

const messagesInI18n = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      place:
        'Les textes se déclarent dans le segment i18n de la tranche, ou dans un fichier *Messages.ts du segment de shared qui les affiche (ADR 0017).',
    },
  },
  create(context) {
    if (MESSAGES_FILE.test(context.filename.replaceAll('\\', '/'))) return {}
    return {
      ImportSpecifier: (node) => {
        const imported =
          node.imported.type === 'Identifier' ? node.imported.name : node.imported.value
        if (imported === 'defineMessages') context.report({ node, messageId: 'place' })
      },
    }
  },
}

const sealPlugin = {
  rules: {
    'messages-in-i18n': messagesInI18n,
    'no-jsx-literal-text': noJsxLiteralText,
    'tailwind-arbitrary-values': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          value:
            '« {{token}} » : une valeur arbitraire de Tailwind n’est qu’une dimension (ADR 0016) ; une couleur, une ombre ou une URL passe par les jetons du thème.',
          property:
            '« {{token}} » : aucune propriété arbitraire (ADR 0016) ; prenez une classe du thème.',
        },
      },
      create(context) {
        const check = (node, text) => {
          for (const token of text.split(/\s+/)) {
            const problem = arbitraryValueProblem(token)
            if (problem !== null) context.report({ node, messageId: problem, data: { token } })
          }
        }
        return {
          Literal: (node) => {
            if (typeof node.value === 'string') check(node, node.value)
          },
          TemplateElement: (node) => check(node, node.value.cooked ?? node.value.raw),
        }
      },
    },
  },
}

const CSS_FILE =
  "Aucun fichier CSS de composant (ADR 0016) : classes Tailwind et jetons ; seul app importe sa feuille d'entrée."
const COOKIE_STORE =
  'Aucun cookie par cookieStore (ADR 0012, KEY-41) : seul src/shared/api/ lit XSRF-TOKEN, par document.cookie.'
const NODE_MODULES =
  'Une bibliothèque s’importe par son nom, jamais par son chemin dans node_modules (ADR 0012) : sinon les frontières ne la voient pas.'
// Autres noms de la fenêtre : SEAL n'est jamais encadré, donc frames, top, parent et opener désignent l'objet global.
const WINDOW_NAMES = ['frames', 'top', 'parent', 'opener']

// ADR 0012, point 2 : puits interdits dans tout le code du navigateur, shared compris.
const SINK_GLOBALS = [
  ...['localStorage', 'caches'].map((name) => ({ name, message: STORAGE })),
  { name: 'RTCPeerConnection', message: PEER_TO_PEER },
  { name: 'cookieStore', message: COOKIE_STORE },
  ...WINDOW_NAMES.map((name) => ({ name, message: GLOBAL_OBJECT })),
]
// Comme valeur, console ne sert qu'à l'espionner dans un test (vi.spyOn) : la règle des tests l'omet.
const CONSOLE_GLOBAL = { name: 'console', message: CONSOLE }
const SINK_PROPERTIES = [
  ...['localStorage', 'caches'].map((property) => ({
    property,
    message: STORAGE,
  })),
  { property: 'getDirectory', message: STORAGE },
  { property: 'RTCPeerConnection', message: PEER_TO_PEER },
  { property: 'cookieStore', message: COOKIE_STORE },
  ...[
    'innerHTML',
    'outerHTML',
    'insertAdjacentHTML',
    'setHTMLUnsafe',
    'createContextualFragment',
    'parseFromString',
    'parseHTMLUnsafe',
    'srcdoc',
  ].map((property) => ({ property, message: RAW_HTML })),
  ...['write', 'writeln'].map((property) => ({ object: 'document', property, message: RAW_HTML })),
  { property: 'console', message: CONSOLE },
  ...['defaultView', 'window', 'self', 'globalThis', 'frames', 'contentWindow'].map((property) => ({
    property,
    message: GLOBAL_OBJECT,
  })),
  // Pas sur tout objet : rect.top et node.parent sont légitimes.
  ...['window', 'self', 'globalThis'].flatMap((object) =>
    WINDOW_NAMES.map((property) => ({ object, property, message: GLOBAL_OBJECT })),
  ),
]
// ACC-05, ADR 0062 (décisions 1 et 8) : une taille de police fixe échapperait au réglage « Taille du texte ». Toute
// taille `text-` est refusée, valeur arbitraire (`text-[…]`, les couleurs l'étant déjà par l'ADR 0016) ou nommée,
// préfixe `!` et variantes compris ; seule `fs-[Npx]` fixe une taille.
const TEXT_SIZE = String.raw`(^|\s|:|!)text-(\[|(xs|sm|base|lg|xl|[2-9]xl)(\s|$|!|\/))`
const TEXT_SIZE_SYNTAX = ['Literal[value', 'TemplateElement[value.raw'].map((attribute) => ({
  selector: `${attribute}=/${TEXT_SIZE}/]`,
  message:
    'Taille de police par fs-[Npx], jamais text-[…] ni une taille nommée : elle suit la taille du texte (ACC-05, ADR 0062).',
}))
const SINK_SYNTAX = [
  {
    selector: 'JSXAttribute[name.name=/^(dangerouslySetInnerHTML|srcDoc)$/]',
    message: RAW_HTML,
  },
  { selector: "Property[key.name='dangerouslySetInnerHTML']", message: RAW_HTML },
  {
    selector: "JSXAttribute[name.name='style']",
    message:
      'Aucun style en ligne (TRN-21) : classes Tailwind et jetons de la maquette (ADR 0016).',
  },
  {
    selector:
      'Identifier[name=/^(globalThis|window|self)$/]:not(MemberExpression[computed=false] > Identifier.object, ' +
      'MemberExpression[computed=false] > Identifier.property, Property > Identifier.key)',
    message: GLOBAL_OBJECT,
  },
  {
    selector: "ImportExpression[source.type!='Literal']",
    message:
      'Un import dynamique nomme sa cible en clair (ADR 0012) : sinon les frontières ne la voient pas.',
  },
  { selector: 'ImportExpression[source.value=/node_modules/]', message: NODE_MODULES },
  {
    selector: "MemberExpression[object.type='MetaProperty'][property.name='glob']",
    message:
      'import.meta.glob est refusé (ADR 0012) : il chargerait des fichiers sans passer par les frontières.',
  },
  {
    selector:
      ':matches(ExportAllDeclaration, ExportNamedDeclaration)[source.value=/shared.crypto/]',
    message:
      'shared/crypto ne se réexporte pas (ADR 0012) : seul un segment model/ ou app l’atteint, par son index.ts.',
  },
]

const deniedTo = (allowed) =>
  Object.entries(CAPABILITIES)
    .filter(([name]) => name !== allowed)
    .map(([, capability]) => capability)

function restrictedGlobals(allowed, { inTests }) {
  return [
    'error',
    ...SINK_GLOBALS,
    ...(inTests ? [] : [CONSOLE_GLOBAL]),
    ...deniedTo(allowed).flatMap(({ globals, message }) =>
      globals.map((name) => ({ name, message })),
    ),
  ]
}

// Règles d'une zone : les puits, plus les capacités des autres segments. Un bloc par zone, car ESLint remplace les
// options d'une règle d'un bloc à l'autre au lieu de les fusionner.
// ADR 0027, point 13 : les doublures et lecteurs des dossiers testing/ ne servent qu'aux tests.
const TESTING_FOLDER = {
  regex: String.raw`(^|/)testing/`,
  message:
    "Un dossier testing/ ne s'importe que depuis un test ou un autre dossier testing/ (ADR 0027).",
}

function restrictionsExcept(allowed, { inTests } = { inTests: false }) {
  const denied = deniedTo(allowed)
  return {
    'no-restricted-globals': restrictedGlobals(allowed, { inTests: false }),
    // Sans objet : window.fetch, globalThis.crypto ou globalThis.window.crypto sont tous refusés.
    'no-restricted-properties': [
      'error',
      ...SINK_PROPERTIES,
      ...denied.flatMap(({ globals, properties, qualifiedProperties, message }) => [
        ...[...globals, ...properties].map((property) => ({ property, message })),
        ...qualifiedProperties.map((qualified) => ({ ...qualified, message })),
      ]),
    ],
    'no-restricted-imports': [
      'error',
      {
        paths: denied.flatMap(({ importPaths, message }) =>
          importPaths.map((name) => ({ name, message })),
        ),
        patterns: [
          { regex: '(^|/)node_modules/', message: NODE_MODULES },
          { regex: String.raw`(?<!^\./styles/global)\.css$`, message: CSS_FILE },
          ...(inTests ? [] : [TESTING_FOLDER]),
          // Un test exporterait console (permise dans les tests) et embarquerait Vitest dans l'application.
          {
            regex: String.raw`\.test(\.tsx?)?$`,
            message:
              "Aucun fichier n'importe un test (ADR 0012) : il en sortirait console et Vitest.",
          },
          ...denied.flatMap(({ importPatterns, message }) =>
            importPatterns.map((pattern) => ({ group: [pattern], message })),
          ),
        ],
      },
    ],
    'no-restricted-syntax': [
      'error',
      ...SINK_SYNTAX,
      ...TEXT_SIZE_SYNTAX,
      ...denied.flatMap(({ dynamicImport, message }) =>
        dynamicImport
          ? [{ selector: `ImportExpression[source.value=${dynamicImport}]`, message }]
          : [],
      ),
    ],
  }
}

// ADR 0012 : couches de Feature-Sliced Design. Une tranche n'expose que son index.ts et se découpe en segments
// déclarés, plus @x pour les entités ; shared se découpe en segments déclarés. Tout autre fichier est refusé
// (boundaries/no-unknown-files) : un dossier non déclaré contournerait le sens ui → model → api.
const LAYER_FOLDERS = { page: 'pages', widget: 'widgets', feature: 'features', entity: 'entities' }
const SLICE_LAYERS = Object.keys(LAYER_FOLDERS)
const SLICE_SEGMENTS = ['ui', 'model', 'api', 'lib', 'config', 'i18n']
const SHARED_SEGMENTS = ['crypto', 'api', 'ws', 'i18n', 'ui', 'styles', 'lib', 'config']
// src/protocol, hors de la racine du client : boundaries le décrit par son chemin absolu.
const PROTOCOL_DIR = fileURLToPath(new URL('../protocol', import.meta.url))
const SEGMENTS = SLICE_LAYERS.map((layer) => `${layer}-segment`)
const segmentsOf = (layer) => (layer === 'entity' ? [...SLICE_SEGMENTS, '@x'] : SLICE_SEGMENTS)
// Tranches des couches strictement inférieures, atteintes par leur index.ts ; shared, par l'index.ts d'un segment.
const LOWER_SLICES = {
  app: ['pages', 'widgets', 'features', 'entities'],
  page: ['widgets', 'features', 'entities'],
  widget: ['features', 'entities'],
  feature: ['entities'],
  entity: [],
}
const publicApi = (folders) => ({
  file: { categories: 'public-api', captured: folders.map((layer) => ({ layer })) },
})
const sharedIndex = { element: { type: 'shared', fileInternalPath: 'index.ts' } }
const sharedSegment = (segment) => ({ element: { type: 'shared', captured: { segment } } })
// API-03, ADR 0057 (décisions 12 et 13) : l'aide de contrat OpenAPI, seule à lire la spécification versionnée.
const CONTRACT_HELPER = {
  element: {
    type: 'shared',
    captured: { segment: 'api' },
    fileInternalPath: 'testing/openapiContract.ts',
  },
}
const segment = (name) => ({ element: { type: SEGMENTS, captured: { segment: name } } })

export default defineConfig(
  // eslint-fixtures/ : mini-projet témoin, linté par eslint.config.test.ts seulement.
  globalIgnores(['dist', 'coverage', 'playwright-report', 'test-results', 'eslint-fixtures']),

  {
    files: ['**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  // QA-10 (ADR 0012, audit) : sous src/, seulement du TypeScript ; un .mts ou un .js échapperait aux règles ci-dessous.
  {
    files: ['src/**/*.{js,jsx,mjs,cjs,mts,cts}'],
    languageOptions: { parser: tseslint.parser },
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Program',
          message:
            'Sous src/, seuls les fichiers .ts et .tsx sont admis (ADR 0012) : les autres échapperaient aux frontières.',
        },
      ],
    },
  },

  // QA-10 : analyse statique typée et stricte, aucun any.
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      importX.flatConfigs.recommended,
      importX.flatConfigs.typescript,
    ],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver()],
    },
    rules: {
      'import-x/no-cycle': 'error',
      'import-x/no-duplicates': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },

  // Code du navigateur : règles React et accessibilité.
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], jsxA11y.flatConfigs.recommended],
    languageOptions: { globals: globals.browser },
  },

  // ADR 0012, points 2 et 3 : puits interdits, rigueur, et capacités du navigateur réservées à leur segment.
  {
    files: ['src/**/*.{ts,tsx}'],
    // Aucune directive eslint-disable en ligne ne lève une frontière ou un puits (audit).
    linterOptions: { noInlineConfig: true },
    plugins: { seal: sealPlugin },
    rules: {
      'seal/tailwind-arbitrary-values': 'error',
      'seal/messages-in-i18n': 'error',
      'no-console': 'error',
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'import-x/no-relative-packages': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: Object.values(CAPABILITIES).map(({ folder }) => `${folder}/**`),
    rules: restrictionsExcept(null),
  },
  ...Object.entries(CAPABILITIES).map(([name, { folder }]) => ({
    files: [`${folder}/**/*.{ts,tsx}`],
    rules: restrictionsExcept(name),
  })),
  // Les tests et les dossiers testing/ importent les dossiers testing/ ; le reste des restrictions d'import tient.
  {
    files: ['src/**/*.test.{ts,tsx}', 'src/**/testing/**/*.{ts,tsx}'],
    ignores: Object.values(CAPABILITIES).map(({ folder }) => `${folder}/**`),
    rules: {
      'no-restricted-imports': restrictionsExcept(null, { inTests: true })['no-restricted-imports'],
    },
  },
  ...Object.entries(CAPABILITIES).map(([name, { folder }]) => ({
    files: [`${folder}/**/*.test.{ts,tsx}`, `${folder}/**/testing/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': restrictionsExcept(name, { inTests: true })['no-restricted-imports'],
    },
  })),
  {
    files: ['src/**/*.test.{ts,tsx}'],
    ignores: Object.values(CAPABILITIES).map(({ folder }) => `${folder}/**`),
    rules: { 'no-restricted-globals': restrictedGlobals(null, { inTests: true }) },
  },
  ...Object.entries(CAPABILITIES).map(([name, { folder }]) => ({
    files: [`${folder}/**/*.test.{ts,tsx}`],
    rules: { 'no-restricted-globals': restrictedGlobals(name, { inTests: true }) },
  })),

  // ADR 0017 : aucun texte brut dans le JSX livré ; les tests rendent librement leurs témoins.
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.test.tsx'],
    rules: { 'seal/no-jsx-literal-text': 'error' },
  },

  // QA-10, ADR 0057 (avenant) : un composant fait une chose et tient en 150 lignes, lignes vides et commentaires non
  // comptés ; au-delà, il se découpe en composants ou en hooks de model/. Tout .tsx y est soumis, pour qu'un composant
  // ne s'y soustraie pas en sortant de ui/ ; les tests en sont exemptés.
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.test.tsx'],
    rules: {
      'max-lines-per-function': ['error', { max: 150, skipBlankLines: true, skipComments: true }],
    },
  },

  // ADR 0012 : frontières de Feature-Sliced Design et frontière entre cryptographie et réseau. Les politiques
  // s'appliquent dans l'ordre et la dernière qui correspond l'emporte : les interdictions viennent donc après les
  // permissions qu'elles restreignent. Chaque frontière est éprouvée par eslint.config.test.ts.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { typescript: { alwaysTryTypes: true } },
      'boundaries/elements': [
        ...SLICE_LAYERS.map((layer) => ({
          type: `${layer}-segment`,
          pattern: `src/${LAYER_FOLDERS[layer]}/*/{${segmentsOf(layer).join(',')}}`,
          capture: ['slice', 'segment'],
          partialMatch: false,
        })),
        {
          type: 'shared',
          pattern: `src/shared/{${SHARED_SEGMENTS.join(',')}}`,
          capture: ['segment'],
          partialMatch: false,
        },
        { type: 'app', pattern: 'src/app', partialMatch: false },
        // ADR 0024 (point 6 bis) : src/protocol, dont le client n'importe que la liste de blocage d'AUTH-11.
        { type: 'protocol', pattern: PROTOCOL_DIR, partialMatch: false },
      ],
      'boundaries/files': [
        { pattern: 'src/main.tsx', category: 'entry' },
        // Racine d'une tranche : son API publique, index.ts, et rien d'autre.
        {
          pattern: `src/{${Object.values(LAYER_FOLDERS).join(',')}}/*/index.ts`,
          category: 'public-api',
          capture: ['layer', 'slice'],
        },
      ],
    },
    rules: {
      // Tout fichier appartient à une couche, et aucun import ne vise un fichier hors des couches.
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // Fichiers d'un même élément.
            { allow: { dependency: { relationship: { to: 'internal' } } } },
            // Le point d'entrée monte app.
            {
              from: { file: { categories: 'entry' } },
              allow: { to: { element: { type: 'app', fileInternalPath: 'index.ts' } } },
            },
            // Une tranche : ses segments se voient entre eux, et son index.ts les expose.
            ...SLICE_LAYERS.map((layer) => ({
              from: { element: { type: `${layer}-segment` } },
              allow: {
                to: {
                  element: {
                    type: `${layer}-segment`,
                    captured: { slice: '{{ from.element.captured.slice }}' },
                  },
                },
              },
            })),
            ...SLICE_LAYERS.map((layer) => ({
              from: publicApi([LAYER_FOLDERS[layer]]),
              allow: {
                to: {
                  element: {
                    type: `${layer}-segment`,
                    captured: { slice: '{{ from.file.captured.slice }}' },
                  },
                },
              },
            })),
            // Couches strictement inférieures : l'index.ts d'une tranche, ou celui d'un segment de shared.
            ...Object.entries(LOWER_SLICES).map(([layer, lowers]) => ({
              from: { element: { type: layer === 'app' ? 'app' : `${layer}-segment` } },
              allow: { to: lowers.length > 0 ? [publicApi(lowers), sharedIndex] : sharedIndex },
            })),
            // Segments de shared entre eux, par leur index.ts.
            { from: { element: { type: 'shared' } }, allow: { to: sharedIndex } },
            // Deux entités ne se parlent que par l'API @x dédiée.
            {
              from: { element: { type: 'entity-segment' } },
              allow: {
                to: {
                  element: {
                    type: 'entity-segment',
                    captured: { segment: '@x' },
                    fileInternalPath: '{{ from.element.captured.slice }}.ts',
                  },
                },
              },
            },
            // Une entité n'importe pas son propre @x, qui servirait de relais vers api/ (audit).
            {
              from: { element: { type: 'entity-segment' } },
              disallow: {
                to: {
                  element: {
                    type: 'entity-segment',
                    captured: { slice: '{{ from.element.captured.slice }}', segment: '@x' },
                  },
                },
              },
            },
            // Clean architecture dans une tranche : ui → model → api.
            { from: segment('ui'), disallow: { to: segment('api') } },
            { from: segment('model'), disallow: { to: segment('ui') } },
            { from: segment('api'), disallow: { to: [segment('ui'), segment('model')] } },
            // Seule l'interface touche les composants de shared/ui : une règle métier ne dépend pas d'un composant.
            {
              from: [
                segment('model'),
                segment('api'),
                segment('lib'),
                segment('config'),
                sharedSegment('!ui'),
              ],
              disallow: { to: sharedSegment('ui') },
            },
            // ADR 0017 : i18n est une feuille privée de sa tranche. Il n'importe que shared/i18n ; seuls ui et model
            // l'importent, jamais l'index.ts ni le @x qui l'exposeraient ; api, lib et config ne produisent pas de texte.
            {
              from: segment('i18n'),
              disallow: {
                to: [
                  segment('!i18n'),
                  publicApi(Object.values(LAYER_FOLDERS)),
                  sharedSegment('!i18n'),
                ],
              },
            },
            {
              from: [
                segment('api'),
                segment('lib'),
                segment('config'),
                segment('@x'),
                publicApi(Object.values(LAYER_FOLDERS)),
              ],
              disallow: { to: segment('i18n') },
            },
            {
              from: [segment('api'), segment('lib'), segment('config')],
              disallow: { to: sharedSegment('i18n') },
            },
            // lib et config sont des feuilles : sinon ui → lib → api sauterait model.
            {
              from: [segment('lib'), segment('config')],
              disallow: { to: [segment('ui'), segment('model'), segment('api')] },
            },
            // Réseau : seul un segment api/ atteint shared/api et shared/ws.
            {
              from: { element: { type: [...SEGMENTS, 'app'] } },
              disallow: { to: [sharedSegment('api'), sharedSegment('ws')] },
            },
            { from: sharedSegment('!api'), disallow: { to: sharedSegment('api') } },
            { from: sharedSegment('!ws'), disallow: { to: sharedSegment('ws') } },
            {
              from: segment('api'),
              allow: {
                to: [
                  {
                    element: {
                      type: 'shared',
                      captured: { segment: 'api' },
                      fileInternalPath: 'index.ts',
                    },
                  },
                  {
                    element: {
                      type: 'shared',
                      captured: { segment: 'ws' },
                      fileInternalPath: 'index.ts',
                    },
                  },
                ],
              },
            },
            // API-03, ADR 0057 (décision 12) : le test de contrat d'un segment api/ lit l'aide de shared/api/testing,
            // que la règle des dossiers testing/ (ADR 0027) réserve déjà aux tests.
            {
              from: segment('api'),
              allow: { to: CONTRACT_HELPER },
            },
            // L'aide de contrat lit la spécification versionnée du serveur ; le code de production de shared/api,
            // jamais (API-03 : la spécification n'est servie qu'en développement, elle n'entre pas dans le bundle).
            {
              from: CONTRACT_HELPER,
              allow: { to: { element: { type: 'protocol', fileInternalPath: 'openapi.json' } } },
            },
            // ADR 0024 (point 6 bis) : la liste de blocage ne se lit que par le segment api/ de entities/password.
            {
              from: {
                element: {
                  type: 'entity-segment',
                  captured: { slice: 'password', segment: 'api' },
                },
              },
              allow: {
                to: { element: { type: 'protocol', fileInternalPath: 'password-blocklist.txt' } },
              },
            },
            // Cryptographie : shared/crypto ne s'atteint que depuis un segment model/ ou depuis app, et
            // n'importe aucun autre segment.
            {
              from: { element: { type: SEGMENTS } },
              disallow: { to: sharedSegment('crypto') },
            },
            { from: sharedSegment('!crypto'), disallow: { to: sharedSegment('crypto') } },
            {
              from: segment('model'),
              allow: {
                to: {
                  element: {
                    type: 'shared',
                    captured: { segment: 'crypto' },
                    fileInternalPath: 'index.ts',
                  },
                },
              },
            },
            { from: sharedSegment('crypto'), disallow: { to: sharedSegment('!crypto') } },
          ],
        },
      ],
    },
  },

  // Fichiers de configuration, tests de bout en bout et outils de la CI : exécutés par Node.
  {
    files: ['*.config.ts', 'eslint.config.test.ts', 'e2e/**/*.ts', 'tools/**/*.ts'],
    languageOptions: { globals: globals.node },
  },

  // TRN-22, ADR 0057 (décision 2) : un test de bout en bout passe par la garde des violations de CSP.
  {
    files: ['e2e/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test', 'expect'],
              message:
                'TRN-22, ADR 0057 : importer test et expect depuis ./support/csp, qui porte la garde des violations de CSP.',
            },
          ],
        },
      ],
    },
  },

  prettier,
)
