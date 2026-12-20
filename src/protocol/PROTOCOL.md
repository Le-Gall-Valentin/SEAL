# Protocole SEAL v1

Ce document est la référence publique du protocole de SEAL : conformément au principe de Kerckhoffs,
sa sécurité ne repose que sur les clés. Il précise, à l'octet près, les sections 6 à 9 du cahier des
charges ; client (TypeScript) et serveur (Java) DOIVENT produire exactement les encodages décrits ici.

Les mots DOIT, NE DOIT PAS et PEUT ont le sens de la RFC 2119. Les sections sur les groupes et la
non-répudiation s'ajouteront avec leurs lots ; toute modification d'un format met à
jour, dans le même commit, ce document, les vecteurs de `vectors/` et les tests Java et TypeScript.

## 1. Conventions

- Octets dans le JSON : base64url sans remplissage (RFC 4648, section 5). L'hexadécimal est réservé à
  l'affichage des empreintes.
- Identifiants : UUID (RFC 9562), UUIDv7 pour ceux que crée SEAL.
- Dates : millisecondes Unix dans toute structure signée, ISO 8601 UTC dans l'API.
- Texte : UTF-8, normalisé NFC avant toute signature.

## 2. Encodage canonique

Toute structure signée ou hachée est encodée en octets selon la grammaire ci-dessous, identique en
Java (`fr.vlegall.seal.crypto.Canonical`) et en TypeScript (`src/client/src/shared/crypto/canonical.ts`).
Le JSON n'est jamais signé ni haché directement.

### 2.1 Primitives

| Primitive | Octets | Domaine (ADR 0006) |
| --- | --- | --- |
| `u8(x)` | 1 octet | 0 à 255 |
| `u32(x)` | 4 octets, gros-boutiste | 0 à 2³²−1 |
| `u64(x)` | 8 octets, gros-boutiste | 0 à 2⁶³−1 |
| `bytes(b)` | `u32(longueur de b) ‖ b` | longueur au plus 2³²−1 |
| `text(s)` | `bytes(UTF-8(NFC(s)))` | chaîne sans demi-caractère Unicode isolé |
| `uuid(u)` | 16 octets, dans l'ordre réseau | forme textuelle `8-4-4-4-12` |
| `list(T, xs)` | `u32(nombre d'éléments) ‖ T(x1) ‖ … ‖ T(xn)` | au plus 2³²−1 éléments |
| `struct(label, f1, …, fn)` | `text(label) ‖ f1 ‖ … ‖ fn` | étiquette non vide |

`‖` désigne la concaténation. Un élément de liste PEUT être composé de plusieurs primitives
concaténées, comme une encapsulation `uuid(recipientId) ‖ bytes(ekId) ‖ bytes(enc) ‖ bytes(wrappedCek)`.

**Version d'Unicode (ADR 0006, point 2).** NFC dépend de la version d'Unicode du moteur.
- La référence est Unicode 15.0, celle du générateur des vecteurs, et toute implémentation testée est au moins
  à cette version.
- Un texte fait de caractères attribués dans une version garde le même verdict NFC dans toutes les versions
  suivantes. Le générateur s'arrête donc sur tout caractère non attribué dans la sienne.
- Limite admise : un texte qui contient un caractère inconnu du moteur de l'émetteur peut être jugé hors NFC par
  un lecteur plus récent. Le message est alors refusé (`integrity_failed`), jamais affiché.

### 2.2 Règles (MSG-01)

1. Les champs sont encodés exactement dans l'ordre documenté par chaque structure.
2. Aucun champ n'est optionnel : un champ absent est une chaîne d'octets vide, `bytes()` ou `text("")`,
   soit `00 00 00 00`.
3. L'étiquette ouvre toujours la structure. Chaque type de structure a la sienne (`SEAL-msg-v1`,
   `SEAL-cert-v1`…), ce qui empêche de faire passer une signature d'un type pour un autre.
4. Le tri d'une liste, quand une structure l'exige (destinataires, encapsulations), est fait par la
   structure avant l'encodage, jamais par l'encodeur.

### 2.3 Valeurs rejetées (ADR 0006)

Une implémentation DOIT rejeter, sans rien encoder :

- un entier négatif, non entier ou au-delà du maximum de sa primitive ; en TypeScript, un `number`
  au-delà de 2⁵³−1 passé à `u64` (il faut alors un `bigint`) ;
- un texte contenant un demi-caractère Unicode isolé (*surrogate*), que Java et `TextEncoder`
  remplaceraient sinon en silence ;
- un UUID hors de la forme `8-4-4-4-12` en hexadécimal (majuscules ou minuscules acceptées) : sans
  tirets, entre accolades, préfixé par `urn:uuid:`, ou aux groupes raccourcis ;
- une `struct` d'étiquette vide.

La version d'un UUID n'est pas vérifiée par l'encodeur : les structures le font quand le CDC l'exige
(DATA-03).

### 2.4 Exemple

`struct("SEAL-test-v1", u8(1), text("é"))`, où `é` est écrit `e` suivi de l'accent combinant U+0301 :

```
00 00 00 0c  53 45 41 4c 2d 74 65 73 74 2d 76 31   text("SEAL-test-v1")
01                                                  u8(1)
00 00 00 02  c3 a9                                  text("é"), après NFC : U+00E9
```

### 2.5 Vecteurs de référence (MSG-02)

`vectors/canonical-encoding.json` contient des cas valides, chacun avec ses octets attendus, et des
cas à rejeter. Les tests Java et TypeScript les relisent tous.

```json
{
  "format": "seal-vectors-v1",
  "valid": [
    { "name": "…", "input": { "type": "u8", "value": 255 }, "expected": "_w" }
  ],
  "invalid": [
    { "name": "…", "input": { "type": "uuid", "value": "1-2-3-4-5" }, "reason": "…" }
  ]
}
```

Un descripteur `input` a pour `type` l'une des primitives : `u8` et `u32` portent un nombre, `u64`
une chaîne décimale (`JSON.parse` perd la précision au-delà de 2⁵³), `bytes` une chaîne base64url,
`text` et `uuid` une chaîne ; `list` porte ses `items`, `concat` ses `parts` et `struct` son `label`
et ses `fields`, eux-mêmes des descripteurs. Les caractères hors ASCII sont échappés en `\uXXXX`.

Les vecteurs sont produits par `tools/gen_vectors.py`, une troisième implémentation en Python,
indépendante de Java et de TypeScript : bibliothèque standard seule, plus `cryptography` 50.0.2 pour
les signatures de la section 4, le coffre de la section 5 et l'HPKE de la section 6. Pour les régénérer,
depuis `src/protocol` :

```bash
python3 tools/gen_vectors.py           # réécrit les fichiers de vectors/
python3 tools/gen_vectors.py --check   # échoue si un fichier n'est pas à jour (CI)
```

Une exception : `cryptography` n'offre pas d'encapsulation X-Wing à aléa fixé. Les encapsulations de
`vectors/xwing.json` (MSG-50, ADR 0060) sont donc produites une fois par la bibliothèque du client, à partir d'un
aléa que fixe `gen_vectors.py`, puis figées dans `tools/xwing-wraps.json` ; chaque génération les rouvre par
`cryptography` et échoue si l'une ne redonne pas sa CEK. Le générateur contrôle aussi sa propre dérivation de clé et
sa décapsulation X-Wing sur le vecteur officiel du brouillon. Quand le message X-Wing change, la génération s'arrête
après avoir écrit les requêtes (`tools/xwing-requests.json`) ; on fige alors leurs encapsulations, puis on relance :

```bash
python3 tools/gen_vectors.py                  # écrit xwing-requests.json et s'arrête
(cd ../client && node tools/xwing-wraps.ts)   # écrit xwing-wraps.json
python3 tools/gen_vectors.py                  # rouvre les encapsulations figées et écrit les vecteurs
```

## 3. Mots de passe (AUTH-11)

Client et serveur DOIVENT appliquer la même politique : le client affiche les règles en direct, le
serveur refuse (`PASSWORD_TOO_WEAK`). Algorithme (ADR 0019, point 2) :

1. `p` = mot de passe normalisé en NFKC. `p` est une suite de points de code valide, sans demi-paire
   isolée (`isWellFormed()` en TypeScript), et sa longueur en points de code est comprise entre 15
   et 128.
2. `m` = `p` en minuscules, par la correspondance de casse par défaut d'Unicode (`Locale.ROOT` en
   Java, `toLowerCase()` en TypeScript). `m` ne figure pas dans la liste de blocage, dont chaque
   entrée est normalisée de la même façon.
3. Mots du contexte : l'identifiant, la partie locale du courriel (avant le premier `+` ou `@`),
   `seal` et `uqac`, normalisés comme `m`. Un mot de moins de 3 points de code est ignoré, et un
   doublon n'est gardé qu'une fois, à sa première place.
4. Les mots sont rangés du plus long au plus court en points de code ; à longueur égale, ils gardent
   l'ordre de l'étape 3. Une passe prend chaque mot dans cet ordre et retire toutes ses occurrences
   de `m`, de gauche à droite et sans chevauchement (`String.replace` en Java, `replaceAll` avec une
   chaîne en TypeScript). On recommence tant qu'une passe a retiré quelque chose. Il reste au moins
   15 points de code.

L'ordre de l'étape 4 change le résultat quand deux mots se chevauchent, même à longueur égale (deux
dernières lignes du tableau). Avec l'identifiant `ann` et
la partie locale `annabelle`, `annabelle sur le pont` est refusé : retirer `annabelle` d'abord
laisse ` sur le pont`, 12 points de code. Retirer `ann` d'abord aurait laissé `abelle sur le pont`,
18 points de code, et accepté un mot de passe bâti sur la partie locale.

| Mot de passe | Identifiant | Partie locale | Résultat |
| --- | --- | --- | --- |
| `sealsealsealseal` | `valentin` | `valentin` | refusé (rien ne reste) |
| `sesealalsesealalsesealal` | `valentin` | `valentin` | refusé (passes répétées) |
| `valentin.le.gall2026` | `valentin.le.gall` | `v` | refusé (`2026` reste) |
| `annabelle sur le pont` | `ann` | `annabelle` | refusé (12 points de code restent) |
| `annabelle sur le pont du lac` | `ann` | `annabelle` | accepté (19 restent) |
| `abababzzzzzzzzzzzzz` | `aba` | `bab` | refusé (`aba` d'abord : 13 restent) |
| `abababzzzzzzzzzzzzz` | `bab` | `aba` | accepté (`bab` d'abord : 16 restent) |
| `le phoque nage dans le port de seal` | `valentin` | `valentin` | accepté |
| `fjord-tuque-raquette` précédé de U+D800 seul | `valentin` | `valentin` | refusé (demi-paire isolée) |

`vectors/password-policy.json`, produit par le même générateur (ADR 0024, point 6), reprend ce tableau et
y ajoute les bornes : 14, 15, 128 et 129 points de code, en ASCII comme en phoques U+1F9AD (deux unités UTF-16
chacun), pleine chasse et ligatures ramenées par NFKC, entrées de la liste de blocage, casse, `+` dans le courriel,
mot du contexte trop court, « uqac », partie locale en majuscules (les mots du contexte sont repliés), « seal » logé
dans l'identifiant (la repasse retire l'identifiant reformé). Son format est `seal-password-policy-v1` ; son champ
`unicode` donne la version d'Unicode du générateur, dont NFKC et les minuscules dépendent : régénérer sous une autre
version fait échouer `--check`, et la CI épingle Python. Chaque cas donne `password`, `username`, `email`,
`localPart`, l'état des trois règles affichées par le client et le verdict du serveur :

```json
{
  "name": "longueur : 15 points de code",
  "password": "fjord-tuque-rak",
  "username": "valentin",
  "email": "valentin@exemple.ca",
  "localPart": "valentin",
  "rules": { "length": true, "context": true, "blocklist": true },
  "accepted": true
}
```

`rules.length` vaut l'étape 1, `rules.context` l'étape 4 (sur une suite valide) et `rules.blocklist`
l'étape 2, comptée respectée seulement quand l'étape 1 l'est. `accepted` est vrai si les trois le sont.
Le serveur relit `accepted` et `localPart` (par `EmailAddress`), le client les trois règles, `localPart` et
`accepted`.

### 3.1 Liste de blocage

`password-blocklist.txt` compte les 10 000 premiers mots de passe de 15 caractères ou plus, dans
l'ordre de `Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt` de
[SecLists](https://github.com/danielmiessler/SecLists) (ADR 0007, point 4), qui en compte 10 908.
Une entrée par ligne, en UTF-8, fins de ligne `\n`, toutes en ASCII.

| Élément | Valeur |
| --- | --- |
| Fichier source, SHA-256 | `424a3e03a17df0a2bc2b3ca749d81b04e79d59cb7aeec8876a5a3f308d0caf51` |
| `password-blocklist.txt`, SHA-256 | `0e44bfef3adb46364f09225c8e8bc2299169b1df1f020c49538a6aeafe12006d` |
| Taille | 176 195 octets, 10 000 lignes |
| Licence | MIT, copyright 2018 Daniel Miessler (`password-blocklist.LICENSE`) |

Le serveur l'embarque comme ressource Maven et un test vérifie son empreinte ; le client l'importe en
morceau séparé, chargé seulement par les écrans qui affichent les règles (ADR 0024, point 6 bis).


## 4. Identité : certificat, preuve de possession, sous-clé (KEY-03 à KEY-05, ADR 0025)

Chaque compte a une clé d'identité Ed25519 (IK), certifiée par l'Autorité SEAL (CA, Ed25519), qui signe une
sous-clé de chiffrement X25519 (EK). Toute signature est Ed25519 pur (RFC 8032), sur les octets canoniques de
la structure. L'étiquette de chaque structure fixe son algorithme : aucun champ ne le négocie, et un autre
algorithme serait une nouvelle version de l'étiquette (ADR 0025, point 11).

Toute vérification refuse d'abord une clé publique ou un `R` (les 32 premiers octets de la signature) d'ordre
faible ou non canonique, comme libsodium : bit de signe effacé, `y` lu en petit-boutiste ne DOIT être ni supérieur ou
égal à p = 2²⁵⁵ − 19, ni l'un des `y` des 8 points d'ordre faible (0, 1, p − 1 et les deux `y` d'ordre 8). La section
`smallOrder` de `vectors/identity.json` donne ces 8 points et 6 autres encodages des mêmes points. Avec eux, l'équation de vérification
tient pour tout message, et des bibliothèques courantes, dont la JCA de la JDK 25, acceptent la signature : une clé
sans clé privée serait certifiée (ADR 0025, point 14).

### 4.1 Autorité

| Élément | Valeur |
| --- | --- |
| Clé | Ed25519, générée au premier démarrage : `data/ca/seal-ca.p8` (clé privée, PKCS#8) et `data/ca/seal-ca.pub` (clé publique, SubjectPublicKeyInfo), droits 600 dans un dossier en 700 (KEY-10) |
| `issuerKeyId` | les 8 premiers octets de SHA-256(clé publique brute de 32 octets) |
| Empreinte | SHA-256(clé publique brute), 64 caractères hexadécimaux majuscules |
| `GET /api/v1/pki/ca` | `{publicKey, keyId, fingerprint}`, octets en base64url |

### 4.2 Certificat d'identité (KEY-04)

```
SealCertificate = struct("SEAL-cert-v1",
    bytes(serial),        // 16 octets aléatoires
    bytes(issuerKeyId),   // 8 octets
    uuid(subjectId),      // identifiant interne du compte
    text(username),       // identifiant définitif (AUTH-01, AUTH-03)
    bytes(ikPublic),      // 32 octets, Ed25519
    u64(notBefore),       // millisecondes Unix
    u64(notAfter),        // notBefore + 397 jours
    u8(usage))            // 0b11 : bit 0 signature et non-répudiation, bit 1 certification de sous-clés
signature = Ed25519.sign(clé CA, SealCertificate)
```

Un compte a au plus un certificat non révoqué. Après son expiration, une nouvelle publication de la **même** clé
d'identité révoque l'ancien, motif « remplacé » (code 4 de X.509) ; une autre clé est refusée, car changer de clé
est une réinitialisation, réservée au mode sudo (KEY-12, KEY-34, ADR 0025, point 4 ; section 5.6).

### 4.3 Preuve de possession (KEY-03)

```
ProofOfPossession = struct("SEAL-pop-v1", uuid(userId), bytes(ikPublic), bytes(challenge))
signature = Ed25519.sign(IK, ProofOfPossession)
```

`challenge` fait 32 octets, tirés par le serveur (`POST /api/v1/keys/challenge`), valables 5 minutes et pour
un seul usage. `userId` est celui de la session : une preuve faite pour un compte ne vaut pour aucun autre.

### 4.4 Liaison de sous-clé (KEY-05)

```
SubkeyBinding = struct("SEAL-subkey-v1",
    uuid(userId), bytes(certSerial), bytes(ekId),   // ekId : 16 octets aléatoires
    text(kem),            // "DHKEM-X25519-HKDF-SHA256" ou, en P2, "X-WING" (MSG-50, ADR 0060)
    bytes(ekPublic),      // 32 octets (X25519) ou 1 216 octets (X-Wing : pk_M de ML-KEM-768 ‖ pk_X de X25519)
    u64(createdAt), u64(expiresAt))                 // expiresAt = createdAt + 45 jours
signature = Ed25519.sign(IK, SubkeyBinding)
```

Le serveur ramène `createdAt` et `expiresAt` à la milliseconde, comme la signature, puis refuse une liaison dont
`certSerial` n'est pas le certificat courant de l'appelant, un `ekId` déjà utilisé, un `createdAt` à plus de
5 minutes de son horloge, une validité autre que 45 jours (ADR 0025, point 7), un autre `kem`, ou une `ekPublic`
d'une autre taille que celle de son `kem`. Un compte a au plus trois
sous-clés non expirées pour son certificat courant : au-delà, la publication est refusée (403, ADR 0025,
point 15) ; celles d'un ancien certificat ne comptent pas. Le serveur ne vérifie de
`ekPublic` que sa longueur. Sous la suite X25519, l'émetteur rejette un secret partagé nul (RFC 9180) ; sous X-Wing,
la bibliothèque refuse à l'encapsulation une clé ML-KEM dont un coefficient dépasse le modulo (FIPS 203, 7.2).

X-Wing (MSG-50, ADR 0060) suit draft-connolly-cfrg-xwing-kem-11 : la clé privée est une graine de 32 octets, étendue
par SHAKE256 en 96 octets (64 pour ML-KEM-768, 32 pour X25519). À partir de la version qui la prend en charge,
l'appareil publie une sous-clé X-Wing à son premier lancement, puis ne publie plus que celles-là, à la rotation comme
à la reprise d'une publication (une sous-clé X25519 n'est jamais redatée) ; ses sous-clés X25519 encore valides le
restent jusqu'à leur expiration (45 jours au plus). Un trousseau neuf, à l'inscription ou après une réinitialisation
(5.6), porte une sous-clé X-Wing et une sous-clé X25519 de transition, publiée juste avant la X-Wing si elle a moins de
4 minutes, pour les membres pas encore passés à X-Wing ; elle n'est jamais renouvelée (ADR 0060, décision 10). La
rotation (KEY-21) se juge sur les seules sous-clés X-Wing : aucune valide de moins de 30 jours.

`GET /api/v1/users/{userId}/keys` sert les sous-clés sans leur `certSerial` : ce sont celles du certificat servi avec
elles, et un client qui vérifie l'une de ces liaisons la reconstruit avec le numéro de série de ce certificat
(ADR 0029, point 4).

### 4.5 Vecteurs (QA-01, QA-02)

- `vectors/ed25519-rfc8032.json` : les tests 1 à 3 de la RFC 8032, section 7.1, en hexadécimal.
- `vectors/identity.json` : la CA, deux certificats, une preuve, une liaison, chacun avec ses champs, ses
  octets canoniques et sa signature, plus huit falsifications que toute implémentation DOIT refuser, et les 8 points
  d'ordre faible (`smallOrder`) : aucune clé ni aucun `R` pris parmi eux ne DOIT vérifier. Les dates (`u64`) y sont
  des chaînes décimales, comme en 2.5 ; les octets, du base64url. Les clés sont les graines publiques de la
  RFC 8032 (CA : test 1, IK : test 2, autre clé : test 3).

`gen_vectors.py` les signe, et chiffre le coffre de la section 5, avec la bibliothèque `cryptography`, épinglée avec
ses empreintes :

```bash
python3 -m pip install --require-hashes -r tools/requirements.txt
```

### 4.6 Empreinte de la clé d'identité (KEY-52, ADR 0054)

```
fp = SHA-256(struct("SEAL-fpr-v1", bytes(ikPublic)))   // ikPublic : 32 octets, Ed25519
```

L'empreinte s'affiche en 64 caractères hexadécimaux majuscules, en 16 blocs de 4, police monospace ; le motif 4×4
en dérive comme le décrit le CDC (KEY-52, étape 3) et n'aide qu'à repérer un changement : seule l'empreinte complète
fait foi. Une clé d'une autre longueur n'a pas d'empreinte. Le client (`identityFingerprint`), le serveur
(`Fingerprints.of`) et le générateur la calculent par l'encodeur canonique. L'empreinte de l'Autorité (4.1) est
autre : SHA-256 de la clé brute, sans structure.

`vectors/fingerprint.json` donne, pour trois clés (l'IK et la CA de `identity.json`, puis l'autre clé), les octets
canoniques et l'empreinte attendue, et une clé de 31 octets que toute implémentation DOIT refuser.

**QR de l'empreinte (KEY-53, ADR 0059 décision 5).** Le QR de « Mes clés » et de « Votre clé » porte le texte
`SEAL-fpr-v1:<userId>:<empreinte>`, l'`userId` en UUID minuscule et l'empreinte en 64 caractères hexadécimaux
minuscules, rien d'autre (niveau de correction M). Le lecteur refuse tout autre texte (casse, espaces, saut de ligne,
champ en trop) ; un QR valide d'un autre compte que le contact ouvert ne vérifie rien. Le QR est lu et comparé sur
l'appareil : aucune image ne quitte le navigateur.

## 5. Coffre de clés (KEY-30 à KEY-33, ADR 0027)

Le trousseau est sauvegardé chiffré sur le serveur, qui ne peut pas le lire (CDC, section 6.4). La clé de coffre
VDK chiffre le trousseau ; la clé de récupération RK, que seul l'utilisateur connaît, chiffre la VDK. RK ne quitte
jamais le client (KEY-31). Aucune signature : AES-GCM authentifie chaque niveau, et son AAD l'attache au compte.

### 5.1 Clé de récupération (KEY-30)

RK vaut 20 octets de `crypto.getRandomValues`, affichés en base32 de Crockford (alphabet
`0123456789ABCDEFGHJKMNPQRSTVWXYZ`, 5 bits par caractère, poids fort d'abord) : 32 caractères en 8 groupes de 4. À la
saisie, la casse, les espaces et les tirets sont ignorés, `O` se lit `0`, `I` et `L` se lisent `1` ; `U` et tout
autre caractère sont refusés, et la clé DOIT faire exactement 32 caractères utiles.

### 5.2 Trousseau

```
{ "v": 2, "userId": "<UUID>", "ik": "<PKCS#8 d'IK>",
  "eks": [{ "ekId": "<16 octets>", "kem": "DHKEM-X25519-HKDF-SHA256", "pkcs8": "<PKCS#8 d'EK>",
            "createdAt": <ms>, "expiresAt": <ms> },
          { "ekId": "<16 octets>", "kem": "X-WING", "seed": "<graine de 32 octets>",
            "createdAt": <ms>, "expiresAt": <ms> }],
  "createdAt": <ms> }
```

La version 2 (MSG-50, ADR 0060) ajoute les sous-clés X-Wing : leur entrée porte `seed` à la place de `pkcs8`. Le
client écrit toujours la version 2 et relit encore la version 1, dont les entrées sont toutes X25519. Sur l'appareil,
la graine X-Wing n'est gardée que chiffrée en AES-256-GCM par une `CryptoKey` non extractable de l'appareil, et n'est
déchiffrée que le temps d'un décapsulage ou d'un scellement du coffre.

JSON compact, champs dans cet ordre, octets en base64url, dates en millisecondes Unix (nombres JSON). À l'ouverture,
DOIVENT être refusés : un champ inconnu ou manquant ; un `v` autre que 1 ou 2 ; un `userId` autre que celui du compte ;
une liste `eks` vide ; un `ekId` d'une autre taille que 16 octets ; un `kem` autre que `DHKEM-X25519-HKDF-SHA256`
(avec `pkcs8`) ou, en version 2, `X-WING` (avec un `seed` de 32 octets) ;
un base64url invalide ou non canonique ; une clé privée que WebCrypto refuse. Les clés publiques ne sont pas
stockées : elles se relisent dans la clé privée (le `x` de son JWK).

### 5.3 Chiffrement

```
blob       = AES-256-GCM(VDK, nonceB, trousseau,
                 AAD = struct("SEAL-vault-v1", uuid(userId), u64(vaultVersion)))
KEK        = HKDF-SHA256(ikm = RK, salt, info = struct("SEAL-kek-v1", uuid(userId)), longueur 32)
wrappedVdk = AES-256-GCM(KEK, nonceK, VDK, AAD = struct("SEAL-kek-aad-v1", uuid(userId)))
serveur   ← { vaultVersion, salt, nonceK, wrappedVdk, nonceB, blob }
```

VDK : 32 octets aléatoires ; sel de 32 octets ; nonces de 12 ; `wrappedVdk` de 48 (VDK et étiquette GCM). Chaque
nouvelle version tire un nouveau `nonceB`. Le premier coffre a la version 1, chaque écriture la suivante (ADR 0025,
point 6). Une étiquette GCM fausse, à l'un ou l'autre niveau, fait échouer l'ouverture, sans trousseau partiel.

**Limite : le rejeu d'une ancienne version.** L'AAD lie le blob à la version que porte la charge, pas à une version
attendue : une version réétiquetée est refusée, mais un serveur malveillant peut resservir une ancienne version
authentique, qui s'ouvre avec moins de sous-clés. La restauration (KEY-33) et la reprise d'une publication
(ADR 0029, point 3) vérifient donc que le trousseau ouvert contient toutes les sous-clés non expirées que
`GET /api/v1/users/{moi}/keys` sert pour le certificat courant (ADR 0027, point 10) ; sinon le coffre est refusé.
Ce contrôle ne détecte qu'un serveur incohérent : un serveur qui resservirait une ancienne version en taisant, de façon
cohérente, les sous-clés publiées depuis (ou en répondant 404 sur les clés) ferait perdre à l'appareil restauré les
messages chiffrés pour elles. Ni la confidentialité ni l'IK, authentifiée par RK, ne sont atteintes.

### 5.4 Vecteurs (QA-02)

`vectors/vault.json` donne RK et ses groupes, la VDK, les trois structures (`kekInfo`, `kekAad`, `vaultAad`), la KEK,
le trousseau et ses octets, les clés publiques attendues, la charge envoyée au serveur (`payload`, corps de
`PUT /api/v1/keys/vault`) et onze falsifications (`forgeries`) qu'aucune implémentation NE DOIT ouvrir. Chacune nomme
l'étage qui DOIT la refuser (`rejectedBy`) : `key` (la VDK ne se désenveloppe pas), `blob` (le trousseau ne se
déchiffre pas) ou `keyring` (il se déchiffre, et sa relecture stricte le refuse) ; le générateur le vérifie. IK est la
graine du test 2 de la RFC 8032, EK la clé privée d'Alice de la RFC 7748 (section 6.1) : jamais de vraies clés.

`vectors/hkdf-rfc5869.json` (RFC 5869, annexe A, cas 1 à 3) et `vectors/x25519-rfc7748.json` (RFC 7748, section 6.1)
sont les vecteurs officiels des deux primitives du coffre et des sous-clés (QA-01). `gen_vectors.py` les recopie des
RFC et les recalcule avec `cryptography` avant de les écrire ; WebCrypto (Node et Chromium) et la JCA les rejouent.

### 5.5 Version suivante (KEY-32, ADR 0029)

Une nouvelle sous-clé (rotation, ou reprise d'une publication interrompue) s'écrit dans une nouvelle version du coffre,
sans la clé de récupération : le client déchiffre le blob avec la VDK de son trousseau, ajoute la sous-clé au trousseau
et le rechiffre avec la même VDK, sous l'AAD de la version suivante (`vaultVersion + 1`) et avec un `nonceB` neuf.
`salt`, `nonceK` et `wrappedVdk` ne changent pas ; seules la régénération de RK (KEY-35) et la réinitialisation (5.6)
les renouvellent. Le trousseau relu DOIT contenir toutes les sous-clés du trousseau de l'appareil : une version plus
ancienne, resservie, en perdrait. Le serveur n'accepte que la version qui suit l'enregistrée, et à partir de la
version 2 que si `salt`, `nonceK` et `wrappedVdk` sont ceux du coffre enregistré (409 `VAULT_VERSION_CONFLICT` sinon,
ADR 0054 décision 15) : changer la clé de récupération passe par la route de 5.7, sous sudo.

**Sous-clé jamais publiée (ADR 0029, point 11).** Quand la sous-clé la plus récente a plus de 4 minutes, la reprise
la redate au lieu d'en ajouter une, si elle est tenue pour jamais publiée : `GET /api/v1/users/{moi}/keys` ne la sert
pas, et elle a été créée plus de 5 minutes après le `notBefore` du certificat servi et il y a moins de 30 jours
(`createdAt` et horloge de l'appareil). Une sous-clé d'un certificat précédent, ou expirée, n'est plus servie mais a pu
servir : les deux bornes la gardent, et une sous-clé neuve est ajoutée. Redater écrit, dans la version suivante, la
même sous-clé (même `ekId`, même clé) avec `createdAt` à l'heure de l'appareil et 45 jours de validité ; aucune
sous-clé n'est retirée, et la relecture garde tout son contrôle anti-rejeu. Des reprises qui échouent (horloge
décalée, panne, refus du serveur) ne font donc plus grossir le coffre. Une erreur de jugement, par un serveur qui tait
une sous-clé publiée ou par un autre appareil qui la publie au même moment, ne retire rien : le serveur refuse de
republier un `ekId` (400 `VALIDATION_FAILED`), et la reprise suivante relit la sous-clé publiée. Les dates du coffre
diffèrent alors de la liaison publiée, qui seule fait foi pour les correspondants. Un serveur qui continue de taire la
sous-clé bloque la reprise, ce qu'il peut déjà faire en refusant toute publication.

Un client qui reçoit 409 relit le coffre : identique à celui qu'il envoyait, il a été écrit par une requête dont la
réponse s'est perdue. Différent au premier coffre, un autre appareil a créé le trousseau entre-temps, et le client
passe à la restauration (KEY-33) ; différent à une version suivante, la reprise s'arrête en erreur, et la suivante
repart du coffre relu.

`vectors/vault.json` donne la version 2 dans `nextVersion` : l'AAD (`vaultAad`), les octets du trousseau à deux
sous-clés (`keyringBytes`), la clé publique de la seconde (`ekPublic`, celle de Bob dans la RFC 7748) et la charge
(`payload`), qui s'ouvre aussi par RK.

### 5.6 Réinitialisation de l'identité (KEY-34, ADR 0036)

Sans sa clé de récupération, un compte remplace son identité : le client tire une nouvelle RK, la fait confirmer
(5.1), puis génère une nouvelle IK, une nouvelle EK et une nouvelle VDK, et chiffre le nouveau trousseau comme en 5.3,
sous l'AAD de la version qui suit celle du coffre enregistré (`vaultVersion + 1`). Il envoie en une seule requête,
`POST /api/v1/keys/identity/reset`, en mode sudo, la preuve de possession de la nouvelle IK (4.3, sur un défi neuf) et
le nouveau coffre. Le serveur, dans une transaction, consomme le défi, vérifie la preuve, écrit le coffre s'il suit la
version enregistrée (409 `VAULT_VERSION_CONFLICT` sinon), révoque le certificat courant, motif « remplacé » (code 4),
et émet celui de la nouvelle IK. La sous-clé se publie ensuite comme à la première connexion (4.4, 5.5).

Le trousseau n'est enregistré sur l'appareil qu'une fois la réinitialisation acquise : une réponse perdue se tranche
en relisant `GET /api/v1/users/{moi}/keys`, dont le certificat porte alors la nouvelle IK. L'ancienne RK n'ouvre plus
le coffre ; les messages chiffrés pour les anciennes sous-clés deviennent illisibles, et les correspondants voient une
nouvelle IK (KEY-51). Les formats ne changent pas : aucun vecteur nouveau.

### 5.7 Régénération de la clé de récupération (KEY-35, ADR 0054)

En mode sudo, le client tire une nouvelle RK et une nouvelle VDK, rechiffre le trousseau de l'appareil avec la
nouvelle VDK comme en 5.3, sous l'AAD de la version qui suit celle du coffre enregistré (`vaultVersion + 1`), puis
protège la nouvelle VDK par la nouvelle RK (`salt`, `nonceK`, `wrappedVdk` et `nonceB` neufs). Il envoie ce coffre par
`PUT /api/v1/keys/vault/recovery`, même corps que `PUT /keys/vault` : 204, 403 `REAUTH_REQUIRED` hors du mode sudo,
404 `KEY_NOT_FOUND` sans coffre, 409 `VAULT_VERSION_CONFLICT` si la version ne suit pas. L'ancienne RK n'ouvre plus le
coffre ; l'identité et les sous-clés ne changent pas.

Les autres appareils du compte gardent l'ancienne VDK, qui n'ouvre plus le coffre servi : au premier besoin de le
relire (rotation des sous-clés, 5.5), l'appareil le constate et redemande la clé de récupération ; la nouvelle RK
rouvre le coffre et le trousseau de l'appareil est remplacé (ADR 0054, décision 11). Seul un blob que la VDK de
l'appareil ne déchiffre plus mène là ; un coffre qui se déchiffre mais perd une sous-clé est un rejeu (5.3), refusé
comme tel. Le trousseau de l'appareil n'est remplacé que par un trousseau de même IK qui contient toutes ses sous-clés
(décision 16) : un serveur qui resservirait un ancien coffre ne peut pas, par ce chemin, faire perdre de sous-clé. L'appareil qui régénère n'adopte
la nouvelle VDK qu'une fois le coffre écrit ; interrompu entre les deux, il suit le même chemin.

`GET /api/v1/keys/vault` rend aussi `recoveryKeyCreatedAt` (ISO 8601), date de la clé de récupération : le serveur la
pose à la création du coffre, à la réinitialisation (5.6) et par cette route ; la version suivante de 5.5 la garde.
Les formats ne changent pas : aucun vecteur nouveau.

## 6. Messages (CDC 7 ; KEY-20, QA-02 à QA-04, ADR 0030)

Chaque message est signé par son auteur, chiffré avec une clé de contenu (CEK) à usage unique, et cette CEK est
encapsulée par HPKE pour chaque destinataire, émetteur compris. Le serveur ne voit que l'enveloppe.

### 6.1 Suite et enveloppe

Suite `SEAL1-X25519-A256GCM-ED25519` : signature Ed25519 ; encapsulation HPKE (RFC 9180) en mode base,
DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM ; chiffrement du message en AES-256-GCM.

Suite `SEAL1-XWING-A256GCM-ED25519` (P2, MSG-50, ADR 0060) : la même, dont seul le KEM change : X-Wing (identifiant
HPKE 0x647a, X25519 et ML-KEM-768), contre la récolte pour déchiffrement futur ; `enc` y fait 1 120 octets. Sous les
deux suites, la signature reste Ed25519 (MSG-51) : la falsifier exigerait un ordinateur quantique au moment même de
l'attaque. L'enveloppe :

```json
{
  "v": 1,
  "suite": "SEAL1-X25519-A256GCM-ED25519",
  "messageId": "UUIDv7 généré par le client",
  "conversationId": "UUID",
  "senderId": "UUID",
  "senderCertSerial": "base64url, 16 octets",
  "nonce": "base64url, 12 octets",
  "ciphertext": "base64url",
  "wraps": [
    { "recipientId": "UUID", "ekId": "base64url, 16 octets",
      "enc": "base64url, 32 octets (1 120 sous X-Wing)", "wrappedCek": "base64url, 48 octets" }
  ]
}
```

### 6.2 Structures

```
SignedPayload = struct("SEAL-msg-v1",
    u8(v), text(suite), uuid(messageId), uuid(conversationId),
    u8(conversationType),             // 1 : direct, 2 : groupe
    uuid(senderId), bytes(senderCertSerial),
    u64(sentAt),                      // horloge de l'émetteur, ms
    u64(senderSeq),                   // compteur de l'émetteur dans cette conversation, dès 1
    u64(groupSeq),                    // dernière opération de groupe connue, 0 en direct
    bytes(salt),                      // 16 octets aléatoires
    list(uuid, recipientIds),         // triés par ordre des octets
    text(contentType),                // "text/plain" en v1
    text(body))                       // 4 000 points de code au plus après NFC
signature  = Ed25519.sign(IK de l'émetteur, SignedPayload)
Plaintext  = bytes(SignedPayload) || bytes(signature) || bytes(padding)
AAD        = struct("SEAL-aad-v1", u8(v), text(suite), uuid(messageId),
                 uuid(conversationId), uuid(senderId), bytes(senderCertSerial))
ciphertext = AES-256-GCM(CEK, nonce, Plaintext, AAD)
info_r     = struct("SEAL-wrap-v1", text(suite), uuid(messageId),
                 uuid(conversationId), uuid(recipientId), bytes(ekId))
(enc, wrappedCek) = HPKE.SealBase(pkR = EK_r, info = info_r, aad = AAD, pt = CEK)
```

- `messageId` est un UUIDv7 dont l'horodatage est `sentAt` ; CEK de 32 octets, nonce de 12 et sel de 16, tirés par
  `crypto.getRandomValues` à chaque message.
- `recipientIds` compte de 1 à 50 identifiants, triés par ordre des octets et distincts ; l'émetteur y figure.
- `senderSeq` commence à 1 ; `groupSeq` vaut 0 en conversation directe. Le scellement refuse ce que la relecture
  refuserait, ces règles comprises (ADR 0030, point 4).
- Le corps se compte en points de code après NFC : un émoji compte pour un (ADR 0030, point 6).
- `padding` est vide au scellement en P0 ; à la lecture, toute longueur est acceptée et ignorée, dans la limite de
  MSG-21 (chiffré de 24 576 octets au plus) : il est chiffré mais non signé, et n'a aucun sens (ADR 0030, point 7).
- La CEK, `Plaintext` et `SignedPayload` sont remis à zéro dès qu'ils ont servi, refus compris : chaque copie que SEAL
  maîtrise, tampons de l'encodage canonique compris, et la CEK confiée à `@hpke` en `ArrayBuffer` exact, que la
  bibliothèque ne recopie pas. La CEK n'existe
  qu'en mémoire. Restent hors de portée : les chaînes JavaScript (le corps décodé), les copies internes de WebCrypto
  et le contenu rendu au lecteur (ADR 0030, point 9).

### 6.3 Sous-clé d'un destinataire (KEY-20)

L'émetteur relit `GET /api/v1/users/{userId}/keys` et vérifie :

1. le certificat : signature de l'Autorité épinglée, sujet égal au destinataire, usage, validité à cet instant avec
   5 minutes de tolérance d'horloge ;
2. chaque liaison de sous-clé, par l'IK du certificat, sur `SubkeyBinding` avec le numéro de série de ce
   certificat (4.4) : `kem` attendu, 45 jours exacts, `createdAt` au plus 5 minutes après cet instant (le serveur
   refuse une sous-clé datée dans le futur, ADR 0025, point 7).

Il prend, parmi les sous-clés non expirées, celle dont `createdAt` est le plus récent. Suite (MSG-50, ADR 0060) : le
message part en `SEAL1-XWING-A256GCM-ED25519` si chaque destinataire, l'émetteur compris, a une sous-clé X-Wing valide,
et chacun reçoit alors sa sous-clé X-Wing la plus récente ; sinon en `SEAL1-X25519-A256GCM-ED25519`, avec la sous-clé
X25519 valide la plus récente de chacun. Un destinataire sans sous-clé valide du `kem` de la suite rend la clé
indisponible. Un certificat ou une seule
liaison invalides refusent toutes les clés du destinataire, et l'envoi est annulé (« clé indisponible ») : une
signature fausse n'est jamais normale (ADR 0030, point 5). Le scellement n'accepte que les sous-clés ainsi choisies,
et les refuse à leur tour si la sous-clé ou son certificat ont expiré à `sentAt` (ADR 0030, point 8).

### 6.4 Scellement (CDC 7.5, étapes 3 à 7)

1. `SignedPayload` : `messageId` en UUIDv7, `sentAt`, `senderSeq`, `groupSeq`, un sel neuf, les destinataires triés.
2. Signature par l'IK de l'émetteur.
3. CEK et nonce neufs ; `Plaintext` chiffré en AES-256-GCM sous l'AAD.
4. CEK encapsulée pour chaque destinataire, émetteur compris, par la sous-clé choisie en 6.3.
5. CEK, `Plaintext` et `SignedPayload` remis à zéro, avec leurs copies intermédiaires (6.2).

### 6.5 Ouverture (CDC 7.7)

Les vérifications s'exécutent dans cet ordre et échouent fermé : le contenu n'est rendu qu'aux statuts `verified` et
`recipients_mismatch`, ce dernier affiché sous l'avertissement ambre de la section 7.7 du CDC (ADR 0030, point 4).

| Étape | Vérification | Échec |
| --- | --- | --- |
| 1 | Enveloppe lisible : objet strict (aucun champ inconnu), UUID en minuscules, base64url canonique, tailles (dont `enc` à la taille de la suite), `v` = 1, suite connue ; MSG-21 : chiffré de 24 576 octets au plus, 50 encapsulations au plus, une par destinataire | `integrity_failed` |
| 3 | L'encapsulation pour soi, dont l'`ekId` est dans le trousseau et désigne une sous-clé du `kem` de la suite, ouverte par HPKE | `undecryptable` |
| 4 | `Plaintext` déchiffré par AES-256-GCM sous l'AAD | `integrity_failed` |
| 5 | `SignedPayload` relu strictement, invariants de 6.2 compris (`messageId` UUIDv7 daté de `sentAt`, `senderSeq` ≥ 1, `groupSeq` = 0 en direct, émetteur parmi les destinataires) ; version, suite, identifiants et numéro de série égaux à l'enveloppe | `integrity_failed` |
| 6 | Certificat de l'émetteur : Autorité, sujet, numéro de série, usage, validité à `serverReceivedAt` (un instant qui n'est pas un entier positif sûr est refusé, jamais ignoré) | `signature_invalid` |
| 7 | Signature Ed25519 de `SignedPayload` par l'IK du certificat | `signature_invalid` |
| 8 | Le lecteur figure dans `recipientIds` | `recipients_mismatch` |

L'AAD et `info_r` portent l'en-tête : un en-tête modifié par le serveur fait échouer HPKE dès l'étape 3
(`undecryptable`). Le client du lot 4 complète ces étapes avec l'état de la conversation : message déjà traité
(étape 2), membres attendus à `groupSeq` (étape 8), séquence et horloge (étapes 9 et 10), registre des contacts
(KEY-50) et révocation.

### 6.6 Vecteurs (QA-02, QA-04)

`vectors/envelope.json` donne un message d'un compte à lui-même et à Bob : les champs de `SignedPayload` (u64 en
chaîne décimale), ses octets et sa signature, la CEK, le nonce, `Plaintext`, l'AAD, le chiffré, chaque `info_r`,
`enc` et `wrappedCek`, l'enveloppe et son `serverReceivedAt` (`receivedAt`, chaîne décimale). L'émetteur est celui
de `identity.json` et de `vault.json` (IK : graine du test 2 de la RFC 8032 ; EK : clé privée d'Alice de la RFC
7748) ; l'EK de Bob dérive de « SEAL vecteurs, EK de Bob » (DeriveKeyPair), sans clé commune avec `vault.json`. Les
clés éphémères dérivent de `ikmE` (DeriveKeyPair, RFC 9180, 7.1.3), pour que chaque implémentation reproduise les
encapsulations à l'octet près. Hors du message principal, chaque enveloppe chiffre sous une CEK et un nonce propres.

L'API HPKE de `cryptography` ne prend pas d'AAD : `gen_vectors.py` compose le mode base de la RFC 9180 avec ses
primitives, se vérifie contre le vecteur A.1.1 de la RFC 9180, puis contre `cryptography.hpke` avec une AAD vide, dans
les deux sens (ADR 0030, point 2). Il ouvre ensuite chaque enveloppe selon 6.5 et refuse de publier un vecteur dont le
statut diffère de celui qu'il annonce ; ses vérifications de signature refusent, comme celles du client, une clé ou
un R d'ordre faible (section 4). Une falsification peut porter le certificat que sert le serveur pour elle
(`senderCertificate`). `accepted` donne des enveloppes qui s'ouvrent : padding de 7 octets, chiffré de
24 576 octets exactement. `forgeries` donne des enveloppes que Bob NE DOIT PAS accepter, chacune avec le statut
attendu (`rejectedBy`) : champ inconnu dans l'enveloppe ou dans une encapsulation ; `messageId` en majuscules ; deux
encapsulations pour Bob ; 51 encapsulations pour 51 destinataires distincts ; chiffré de 24 577 octets, pourtant
signé ; `messageId` UUIDv4, de version 8 ou de variante 11 datés de `sentAt`, ou UUIDv7 d'une autre milliseconde ;
`senderSeq` nul ; `groupSeq` non nul en direct ; émetteur absent des destinataires ; 51 destinataires ; `Plaintext`
sans son champ de padding, ou avec un octet après lui ; IK d'ordre faible certifiée, avec une signature universelle ;
numéro de série non canonique dans le certificat servi ; octet du chiffré, du
nonce, de `enc` ou de `wrappedCek` ; en-tête déplacé dans une autre conversation ; message signé rechiffré par Bob
dans une autre conversation (transfert subreptice), sous un autre `messageId`, sous un autre émetteur annoncé ou sous
un autre numéro de certificat ; signature d'une autre IK ; signature altérée ; Bob absent des
destinataires signés ; destinataires non triés, pourtant signés.

`vectors/xwing.json` (MSG-50, MSG-51, ADR 0060) reprend le message de `envelope.json` sous la suite
`SEAL1-XWING-A256GCM-ED25519` :
- `draft` : le premier vecteur officiel de draft-connolly-cfrg-xwing-kem-11 (`seed`, `pk`, `eseed`, `ct`, `ss`) ;
- `recipients` : la graine, la clé publique de 1 216 octets et l'`ekId` d'Alice et de Bob, dérivées de « SEAL
  vecteurs, graine X-Wing : … » ;
- `message` : comme en `envelope.json`, plus l'aléa de 64 octets (`eseeds`) de chaque encapsulation, l'enveloppe et
  son empreinte (6.7) ; `serverReceivedAt` en chaîne décimale ;
- `forgeries` : enveloppes refusées dès l'étape 1 ou 3 (encapsulation altérée, `enc` de 32 octets sous X-Wing,
  suite X25519 annoncée sur des encapsulations X-Wing, sous-clé X25519 désignée sous X-Wing), avec leur statut ;
- `signedForgeries` : enveloppes bien formées que le serveur accepte, car il ne relit pas `SignedPayload`, et que le
  client DOIT refuser à l'étape 5 (suite X25519 signée sous une enveloppe X-Wing) ;
- `binding` et `bindingRejections` : une liaison X-Wing signée (4.4), puis une clé X-Wing de 32 octets et une clé
  X25519 de 1 216 octets ;
- `vault` et `vaultRejections` : un coffre de trousseau v2 avec une sous-clé X25519 et une X-Wing (5.2), celui d'un
  compte neuf, les octets exacts du trousseau que le client réécrit (`keyringBytes`), sa version 2 où un autre
  appareil a ajouté une sous-clé X-Wing (`nextVersion`, 5.5), puis les trousseaux refusés ;
- `proof` : le fichier de preuve (section 11) du message X-Wing, que `verify_proof.py` accepte.

### 6.7 Empreinte de l'enveloppe (CDC 9, ADR 0046)

Le serveur stocke avec chaque message l'empreinte de son enveloppe visible (colonne `envelope_hash`), que reprend le
jeton d'horodatage (section 8, NR-03) :

```
envelopeHash = SHA-256(struct("SEAL-env-v1", u8(v), text(suite), uuid(messageId),
    uuid(conversationId), uuid(senderId), bytes(senderCertSerial), bytes(nonce),
    bytes(ciphertext), list(wrap, wraps triées par recipientId)))
wrap = uuid(recipientId) || bytes(ekId) || bytes(enc) || bytes(wrappedCek)
```

Les encapsulations sont triées par ordre des octets de `recipientId` : leur ordre dans l'enveloppe ne compte pas.
`envelope.json` donne `envelopeHash` de son enveloppe principale, et `envelopeHashSorting` : une enveloppe visible dont
deux destinataires diffèrent au premier octet, de part et d'autre de `0x80`, donnés dans l'ordre inverse du tri, avec
son empreinte. Un tri signé la manque. Les deux sont vérifiés en Java et en TypeScript.

## 7. Trames WebSocket (CDC 12.2 ; TRN-10 à TRN-15, ADR 0043)

`/ws` est une WebSocket brute (pas de STOMP), ouverte à la seule session complète d'un compte actif dont la
poignée de main porte un en-tête `Origin` égal à l'origine de SEAL ; sinon 403 (TRN-11). Chaque trame est un texte
JSON :

```json
{ "type": "ping", "id": "choisi-par-le-client", "payload": {} }
```

- `type` : nom de la trame, en minuscules et points (`msg.send`) ; `id` : 1 à 64 caractères `[A-Za-z0-9_-]`,
  choisi par l'émetteur de la trame ; `payload` : un objet, vide s'il est absent. Tout autre champ est refusé.
- Le serveur répond à chaque trame du client au même `id` : `pong` à `ping` ; en cas de succès, l'accusé que nomme
  le type (`ack` par défaut, sinon un nom en `.ack` comme `msg.ack` pour `msg.send`, ADR 0044), avec sa charge
  propre ; sinon `error`
  (`{ "code", "retryAfter"? }`, code de la section 14.6 du CDC). Un type inconnu reçoit `error` `VALIDATION_FAILED`.
- Une chaîne UTF-16 mal formée (surrogat isolé, permis par un échappement JSON) fait refuser la trame : fermeture 1008.
- Limites (TRN-13, 15.2) : 128 Kio par trame (ADR 0060 : 50 encapsulations X-Wing), comptés en octets UTF-8 (au-delà, fermeture) ; 5 connexions par compte
  (la sixième est fermée en 4429) ; 30 trames par 10 secondes et par connexion. La 31e reçoit
  `error` `{ "code": "RATE_LIMITED", "retryAfter": n }`, `n` en secondes entières, au moins 1 ; la connexion reste.
- Le client envoie `ping` à l'ouverture puis toutes les 25 secondes, et attend `pong` 10 secondes : sans réponse, il
  ferme lui-même la connexion en 4000 et la rouvre (ADR 0044) ; le serveur ferme une connexion muette depuis
  60 secondes (4408). Une erreur inattendue d'un gestionnaire rend `error`
  `INTERNAL_ERROR`, sans détail.
- La connexion est liée à sa session HTTP (TRN-12). Elle la suit quand la session change d'identifiant pour le même
  compte (ré-authentification, AUTH-23, AUTH-55) ; elle se ferme quand la session finit, ne porte plus la session
  complète de ce compte, ou garde une version du mot de passe qui n'est plus la courante (ADR 0023, ADR 0044).
- Une trame née d'une action de l'utilisateur (`msg.send`) prolonge la session HTTP si son dernier accès date d'une
  minute au moins ; `ping`, `receipt.send`, `typing` et les autres trames ne la prolongent jamais (AUTH-52, ADR 0043, ADR 0049
  décision 11 : la trame `read` est retirée, le pointeur de lecture passe par `POST /conversations/{id}/read`). Sur une
  session finie, aucune trame autre que `ping` n'est traitée ni refusée pour son type : le serveur envoie
  `session.revoked`, puis ferme en 4401.
- Les trames du serveur (`session.revoked`, puis les événements) portent un `id` qu'il choisit.

### 7.1 Messages (CDC 7.5 et 7.6 ; MSG-20 à MSG-27, ADR 0046)

Le client envoie `msg.send`, que le serveur accuse par `msg.ack` au même `id`, ou refuse par `error` :

```json
{ "type": "msg.send", "id": "m-1", "payload": { "envelope": { … }, "senderSeq": 1 } }
{ "type": "msg.ack", "id": "m-1", "payload": { "messageId": "…", "serverSeq": 7, "serverReceivedAt": "2026-…Z",
  "timestampToken": { … } } }
```

- `envelope` est l'enveloppe de 6.1, lue strictement (clés en double refusées avec la trame : 1008) ; `senderSeq`, le
  compteur signé de l'émetteur dans la conversation, de 1 à 2^53 − 1, doit dépasser le dernier que le serveur a
  stocké pour lui (ADR 0043, point 6 ; ADR 0046, point 3). Un trou est admis : le destinataire le signale (`gap`).
  Un envoi qui n'aboutit pas ne rend son numéro qu'à la reprise du même texte ; un autre texte prend le suivant, et un
  numéro refusé en `DUPLICATE_MESSAGE` reste pris (ADR 0063).
- Le serveur contrôle, dans cet ordre : 30 messages par 10 secondes et par compte (MSG-26, `RATE_LIMITED` avec
  `retryAfter`) ; le schéma (MSG-21, MSG-25, `VALIDATION_FAILED`) ; `senderId` égal au compte de la session
  (`FORBIDDEN`) ; la conversation et l'appartenance (`NOT_FOUND`) ; l'amitié en directe (`NOT_FRIENDS`) ; les
  destinataires égaux aux membres actifs (`RECIPIENTS_MISMATCH`) ; le certificat de l'émetteur (`CERTIFICATE_REVOKED`
  s'il est révoqué, sinon `KEY_NOT_FOUND`) et chaque `ekId` (`KEY_NOT_FOUND`) ; le rejeu (`DUPLICATE_MESSAGE`).
- Accepté, le message reçoit le `serverSeq` suivant de la conversation et l'heure du serveur, à la milliseconde.
  `msg.new` porte alors `{ conversationId, serverSeq, serverReceivedAt, envelope, timestampToken }` à toutes les
  connexions des membres actifs, émetteur compris : le client n'a aucune requête à faire pour l'afficher (ADR 0046,
  point 1). Une trame `msg.send` prolonge la session (AUTH-52).
- `timestampToken` (NR-03, section 8, ADR 0049) : `{ messageId, conversationId, senderId, envelopeHash,
  serverReceivedAt, serverSeq, signature }`, l'heure en ISO 8601 et les octets en base64url ; `msg.ack`, `msg.new`, les
  éléments de l'historique et `lastEnvelope` portent le même.
- Sur la connexion qui envoie, `msg.new` peut arriver avant `msg.ack` : le client dédoublonne par `messageId`.
- Le client ne garde aucun compteur (ADR 0047, point 1) : dans la fenêtre chargée, triée par `serverSeq`, un message se
  juge contre le précédent du même émetteur (`replayed` si `senderSeq` ne le dépasse pas, `gap` s'il saute) ; le plus
  ancien message chargé d'un émetteur n'a pas de `gap`, et se rejuge à l'arrivée d'une page plus ancienne.
- Le client vérifie d'abord le jeton d'horodatage (section 8 : `integrity_failed` s'il est absent ou faux), compare le
  `conversationId` signé à la conversation qui affiche le message (`integrity_failed` sinon), et juge la révocation du
  certificat de l'émetteur à `serverReceivedAt` signé : la plus ancienne date entre `revokedAt`
  (`keys/certificates/{serial}`) et la liste de révocation vérifiée (section 9, KEY-14).
- Un message encore illisible entre deux messages d'un émetteur suspend le jugement du trou : le suivant reste en
  attente, jamais `ok` (échec fermé). Un message « de soi » signé par une autre IK que celle du trousseau rend
  `signature_invalid` (ADR 0047, décision 7).
- Rattrapage (TRN-15) : `after` part de la fin contiguë des `serverSeq` en cache ; un `msg.new` reçu après la coupure
  ne masque donc pas les messages manqués. Seul `msg.ack` accuse `msg.send`, pour le `messageId` envoyé.
- Un rejeu plus de 5 minutes après l'envoi reçoit `VALIDATION_FAILED` (fenêtre de MSG-25, contrôlée d'abord), et non
  `DUPLICATE_MESSAGE` (ADR 0046, décision 9).
- La base reste la source de vérité : `GET /api/v1/conversations/{id}/messages?after={serverSeq}` rattrape le reste
  (CNV-05, TRN-15), en éléments `{ serverSeq, serverReceivedAt, envelope, timestampToken }`.
- Étape 8 de 7.7 : la vue d'une conversation rend `memberships`, les périodes `{ userId, joinedSeq, leftSeq }` qui
  recoupent ce que le lecteur voit. Un membre est destinataire du message s si `joinedSeq < s` et, s'il est parti,
  `s ≤ leftSeq`. Un retour sans message depuis le départ rouvre la même période (ADR 0046, décisions 4, 6 et 7).
  Un ancien membre (CNV-07, ADR 0056, décision 22) ne voit rien d'après son départ : une période ouverte après lui
  est omise, une période close après lui est servie ouverte ; l'historique s'arrête à son `leftSeq`.

Événements annoncés par le serveur, après validation de la transaction qui les cause, à toutes les connexions des
comptes concernés ; un compte hors ligne relit par l'API (ADR 0043) :

| Trame | Charge | Destinataires |
| --- | --- | --- |
| `friend.request` | `{ "requestId" }` | Le destinataire d'une invitation (FRD-04) |
| `friend.update` | `{ "userId" }`, l'autre compte | Les deux comptes : acceptation, révocation, retrait (FRD-11) ; un refus, au seul compte qui refuse (10.1, ADR 0044) |
| `conv.update` | `{ "conversationId" }` | Les deux comptes, à la création d'une conversation directe (CNV-01, CNV-04) |
| `group.op` | Un élément du journal de `GET /conversations/{id}/ops` (12.2) | Les membres d'avant et d'après une action de groupe, le retiré ou le partant compris (GRP-10, ADR 0051) |
| `msg.new` | `{ "conversationId", "serverSeq", "serverReceivedAt", "envelope", "timestampToken" }` | Chaque membre actif, émetteur compris (MSG-27, ADR 0046) |
| `key.changed` | `{ "userId" }`, le titulaire | Ses amis et les membres actifs de ses conversations, à chaque certificat émis : première publication, réémission, réinitialisation (KEY-34, ADR 0046) |

| Code de fermeture | Cause |
| --- | --- |
| 4401 | Session finie : déconnexion, révocation, expiration (TRN-12), précédée de `session.revoked` |
| 4408 | Aucune trame depuis 60 secondes |
| 4429 | Sixième connexion d'un même compte |
| 1011 | Envoi impossible : client trop lent (plus de 10 secondes ou de 512 Kio en attente) (ADR 0044) |
| 1009 | Trame de plus de 128 Kio |
| 1008 | Trame illisible, à champ inconnu ou binaire |

### 7.2 Frappe (CDC 11 et 12.2 ; CNV-09, ADR 0056 décision 7)

Le client envoie `typing`, que le serveur accuse par `ack` (`{}`) au même `id`, ou refuse par `error` :

```json
{ "type": "typing", "id": "t-1", "payload": { "conversationId": "…" } }
```

- Le serveur relaie `{ "type": "typing", "id": "…", "payload": { "conversationId": "…", "userId": "…" } }` aux
  autres membres actifs, jamais à l'auteur. La trame est éphémère : ni stockée, ni signée.
- Accusée sans être relayée : si l'auteur a coupé son indicateur de frappe (revérifié par le serveur, ACC-06), dans une
  directe sans amitié (blocage ou retrait, FRD-12), ou au-delà d'une trame par 3 secondes par compte et par
  conversation. La préférence ne coupe que l'envoi : on voit toujours la frappe des autres.
- Refus : un champ en plus ou en moins, ou un `conversationId` qui n'est pas un UUID sous forme canonique (8-4-4-4-12
  en minuscules, ADR 0006), `VALIDATION_FAILED` ; un compte qui n'est pas membre actif, ancien membre compris,
  `NOT_FOUND` (CNV-06).
- `typing` ne prolonge jamais la session (AUTH-52). Le client l'envoie au plus toutes les 3 secondes pendant la saisie,
  si sa préférence l'autorise ; il efface la bulle « X écrit » 6 secondes après la dernière trame de X, ou à l'arrivée
  d'un message de X.

## 8. Jeton d'horodatage (CDC 9 ; NR-03, KEY-14, ADR 0049)

L'Autorité signe, pour chaque message accepté, un jeton qui atteste que son enveloppe existait à `serverReceivedAt`,
au rang `serverSeq` de sa conversation :

```
TimestampToken = struct("SEAL-tsa-v1", uuid(messageId), uuid(conversationId), uuid(senderId),
    bytes(envelopeHash), u64(serverReceivedAt), u64(serverSeq))
signature = Ed25519.sign(clé CA, TimestampToken)
```

- `envelopeHash` est l'empreinte de 6.7 ; `serverReceivedAt` est en millisecondes Unix, celle que le serveur stocke.
- Le jeton est émis dans la transaction qui accepte le message ; aucun message n'est stocké sans jeton (ADR 0049,
  décisions 5 et 6 : colonnes `timestamp_token` et `timestamp_signature`).
- À la réception, l'étape 6 de 7.7 vérifie d'abord le jeton avec la clé de l'Autorité épinglée (KEY-11), compare ses
  champs à ceux du message et recalcule `envelopeHash` ; un jeton absent ou faux donne `integrity_failed`. Le
  `serverReceivedAt` signé décide ensuite de la validité et de la révocation du certificat de l'émetteur (KEY-14).

## 9. Liste de révocation (CDC 6.2 ; KEY-13, KEY-14, ADR 0049)

```
Crl = struct("SEAL-crl-v1", u64(issuedAt), u64(nextUpdate), list(revoked))
revoked = bytes(serial) || u64(revokedAt) || u8(reason)
signature = Ed25519.sign(clé CA, Crl)
```

- Les entrées sont triées par ordre des octets de `serial` : l'ordre reçu ne compte pas. `reason` est le code
  CRLReason de X.509 (4, remplacé : KEY-12, KEY-34 ; 5, cessation : suppression du compte, ACC-07).
- `nextUpdate = issuedAt + 1 h`. `GET /api/v1/pki/crl` sert la liste à la session complète, comme `/pki/ca`
  (QA-05).
- Le client la lit une fois connecté, puis toutes les heures si l'utilisateur a agi depuis moins d'une minute, sinon
  à sa prochaine action (AUTH-52). Une liste de signature invalide bloque l'application comme un changement
  d'Autorité ; une liste périmée laisse les nouveaux messages en attente jusqu'à sa relecture.
- La révocation retenue pour un certificat est la plus ancienne entre `revokedAt` (servi avec le certificat) et son
  entrée dans la liste vérifiée.

## 10. Accusé signé (CDC 9 ; NR-04, NR-05, ADR 0049)

```
Receipt = struct("SEAL-receipt-v1", u8(kind), uuid(messageId), uuid(conversationId), uuid(recipientId),
    bytes(recipientCertSerial), bytes(SHA-256(SignedPayload)), u64(at))
signature = Ed25519.sign(IK du destinataire, Receipt)
```

- `kind` : 1 DELIVERED (déchiffré et vérifié), 2 READ (affiché). `SignedPayload` est celui de 6.2, déchiffré : le
  serveur ne peut pas contrôler son empreinte, l'émetteur si.
- Le serveur vérifie la signature avec le certificat `recipientCertSerial`, qui doit appartenir au destinataire, puis
  stocke l'accusé et le relaie à l'émetteur (NR-05). L'émetteur revérifie chaque accusé avant d'en tenir compte :
  certificat signé par l'Autorité, valable et non révoqué à `at` (plus ancienne révocation entre le certificat servi
  et la CRL), clé égale à celle du registre des contacts pour ce destinataire (KEY-50, KEY-51), signature.
- Un accusé tient à son message (ADR 0049, décision 19) : son signataire est un destinataire signé du message, autre
  que l'émetteur, et `at` n'est pas antérieur au `serverReceivedAt` signé. Serveur, émetteur et vérificateur
  refusent tout autre accusé.

### 10.1 Vecteurs (QA-02, QA-04)

`vectors/non-repudiation.json` donne, pour le message principal de `envelope.json` :
- le jeton, deux CRL (vide, puis deux entrées données dans l'ordre inverse du tri) et deux accusés de Bob (DELIVERED,
  READ), chacun avec ses octets canoniques et sa signature ;
- des falsifications refusées : jeton daté d'une milliseconde plus tard, présenté pour un autre `serverSeq` ou signé
  par une autre clé ; CRL privée d'une entrée ou prolongée d'une heure ; accusé DELIVERED présenté comme READ ou pour
  un autre `SignedPayload`.

Les deux suites (Java et TypeScript) relisent ces vecteurs.

### 10.2 Trames et route (ADR 0049, décisions 9 à 13)

```json
{ "type": "receipt.send", "id": "r-1", "payload": { "receipts": [ { "kind": 1, "messageId": "…",
  "conversationId": "…", "recipientCertSerial": "…", "payloadHash": "…", "at": "2026-…Z", "signature": "…" } ] } }
{ "type": "ack", "id": "r-1", "payload": {} }
{ "type": "receipt.new", "id": "…", "payload": { "receipts": [ { …, "recipientId": "…" } ] } }
```

- `receipt.send` porte de 1 à 50 accusés ; le destinataire est le compte de la session, jamais un champ de la trame.
  `at` est en ISO 8601 à la milliseconde, les octets en base64url.
- Le serveur contrôle chaque accusé, puis refuse la trame entière au premier écart :
  - `at` à 5 minutes ou plus de son horloge (borne stricte de MSG-25, ADR 0053) ou antérieur à l'arrivée du message,
    accusé de son propre message, même message et type accusés deux fois dans le lot, champ mal formé :
    `VALIDATION_FAILED` ;
  - message inconnu, d'une autre conversation, dont le compte n'est pas destinataire de l'enveloppe, ou dont le compte
    n'est plus membre actif de la conversation, ancien membre compris (CNV-07, ADR 0056 décision 24) : `NOT_FOUND` ;
  - READ d'un compte qui a désactivé les accusés de lecture (ACC-06) : `FORBIDDEN` ;
  - certificat qui n'est pas un certificat courant du compte : `KEY_NOT_FOUND`, ou `CERTIFICATE_REVOKED` s'il est
    révoqué ;
  - signature fausse : `INVALID_SIGNATURE`.
- Un accusé déjà reçu (même message, destinataire et type) est ignoré sans erreur et n'est pas relayé une seconde fois.
- `receipt.new` porte les accusés nouveaux, à toutes les connexions de l'émetteur du message, après la transaction.
- `receipt.send` ne prolonge jamais la session (AUTH-52) : une réception n'est pas une action de l'utilisateur.
- `GET /api/v1/messages/{id}/receipts` rend `{ items }`, aux mêmes champs que `receipt.new`, au seul émetteur du
  message ; tout autre compte reçoit 404.

## 11. Fichier de preuve (CDC 9 ; NR-06, NR-07, ADR 0049)

« Exporter une preuve » produit, pour un message vérifié, un fichier JSON autonome `seal-preuve-{messageId}.json` :

```json
{
  "format": "seal-proof-v1",
  "envelope": { "…": "enveloppe complète, section 6.1" },
  "cek": "base64url, 32 octets",
  "senderCertificate": { "…": "champs de 4.2, dates en millisecondes, et signature de l'Autorité" },
  "caPublicKey": "base64url, 32 octets",
  "timestampToken": { "…": "champs de la section 8, dates en millisecondes, et signature" },
  "receipts": [ { "…": "champs de la section 10 et signature", "recipientCertificate": { "…": "comme senderCertificate" } } ]
}
```

- Dates en millisecondes Unix (entiers), octets en base64url sans remplissage, UUID en minuscules.
- `cek` ne révèle que ce message : chaque message a la sienne (CDC 9). Elle ne quitte le module cryptographique du
  client que dans ce fichier, que l'utilisateur choisit d'exporter ; jamais vers le réseau (ADR 0049, décision 14).
- Chaque accusé porte le certificat de son destinataire, sans lequel un tiers ne pourrait pas vérifier sa signature
  (ADR 0049, décision 15 : écart au format de CDC 9). Seul l'émetteur lit les accusés (section 10.2) : une preuve
  exportée par un destinataire n'en contient aucun.
- Le vérificateur `tools/verify_proof.py` suit les sept étapes de CDC 9 ; pour l'étape 6, il vérifie d'abord que
  l'accusé tient au message (destinataire signé autre que l'émetteur, `at` au plus tôt à `serverReceivedAt`, type 1
  ou 2), puis le certificat de son destinataire (Autorité, titulaire, validité, révocation à la date de l'accusé), puis
  sa signature. Il ne lit que les formes écrites par SEAL (UUID en minuscules, entiers qui ne sont pas des booléens).
- `vectors/proof.json` est le fichier de preuve du message principal de `envelope.json`, égalé par la preuve que
  construit le client et accepté par le vérificateur ; `vectors/proof-forgeries.json` en donne une falsification par
  étape (jeton, déchiffrement, champs signés dont la suite, suite inconnue, certificat révoqué selon la liste fournie,
  signature, accusé pour un autre
  `SignedPayload`, antidaté, d'un non-destinataire ou de l'émetteur), que le
  vérificateur doit refuser à cette étape-là (`tools/test_verify_proof.py`, lancé par la CI).
- Usage : `python3 tools/verify_proof.py seal-preuve-….json --ca-fingerprint EMPREINTE [--crl liste.json]`.
  L'empreinte de l'Autorité (KEY-10, Paramètres › Sécurité) se prend hors de la preuve : la clé que porte le fichier
  n'est crue que si elle a cette empreinte, sinon n'importe qui signerait une preuve sous sa propre « Autorité ».
  Code 0 si la preuve tient (auteur, destinataires, date, texte et accusés affichés, caractères de contrôle échappés) ;
  1 avec l'étape en échec ; 2 pour un fichier illisible ou mal formé, quelle que soit l'erreur ; 3 si la preuve est
  cohérente sans empreinte pour l'ancrer.

## 12. Journal de groupe signé (CDC 8.2 ; GRP-10 à GRP-14, ADR 0051, ADR 0052)

La liste des membres d'un groupe ne fait autorité que si elle découle de ce journal : le serveur ne peut pas y glisser
un membre fantôme pour recevoir les clés de contenu.

```
GroupOp   = struct("SEAL-groupop-v1", uuid(conversationId), u64(seq), bytes(prevHash), uuid(actorId),
                bytes(actorCertSerial), u8(type), list(uuid, targets), text(name), u64(at))
opHash    = SHA-256(GroupOp)
signature = Ed25519.sign(IK de l'acteur, GroupOp)
```

- `type` : 1 CREATE, 2 ADD, 3 REMOVE, 4 LEAVE, 5 RENAME. `seq` vaut 1 pour CREATE seul, puis le précédent plus 1 ;
  `prevHash` est l'`opHash` précédent, 32 zéros pour CREATE.
- `targets`, triés par ordre des octets et sans doublon : CREATE, tous les membres initiaux, créateur compris (2 à 50) ;
  ADD, les arrivants (1 à 49) ; REMOVE, le membre retiré seul ; LEAVE et RENAME, une liste vide.
- `name` : le nom du groupe (1 à 64 points de code après NFC) pour CREATE et RENAME, vide sinon. `at` : l'horloge de
  l'acteur, en millisecondes.
- Droits (GRP-03, ADR 0039) : le créateur est administrateur ; tout membre ajoute et part ; l'administrateur seul
  retire un autre membre et renomme ; 50 membres au plus. Sans administrateur, le membre actif dont l'arrivée a le
  plus petit `seq` le devient, puis celui au plus petit identifiant ; un ancien membre ajouté de nouveau compte à
  partir de son dernier ADD.
- Une opération hors de cette forme n'est ni encodée ni crue ; l'encodeur refuse des cibles non triées plutôt que de
  les trier, puisque la signature porte sur l'ordre transmis.

### 12.1 Vecteurs (QA-02, QA-04)

`vectors/group-ops.json` donne trois membres (Alice, Bob, Carol) avec leur certificat, puis une chaîne de six
opérations : CREATE par Alice avec Bob, ADD de Carol par Bob, RENAME, REMOVE de Bob, nouvel ADD de Bob par Carol, LEAVE
d'Alice, après lequel Carol devient administratrice. Chaque opération porte ses octets, son `opHash`, sa signature et
l'état qui en résulte (membres et `seq` d'arrivée, administrateur, nom). Les falsifications indiquent l'opération
qu'elles remplacent, la raison du refus et le code de 14.6 que rend le serveur (`serverError`) : chaînage (`prevHash`
faux, `seq` sauté, CREATE au `prevHash` non nul), signature (un autre compte), droits (REMOVE ou RENAME par un simple
membre, ADD d'un membre actif, CREATE sans le créateur, ADD au-delà de 50 membres, LEAVE d'un ancien membre), forme
(cibles non triées, LEAVE portant une cible). Le générateur Python, troisième implémentation des règles, ne publie une
falsification que s'il la refuse pour la raison annoncée.

### 12.2 Routes, trame et contrôles du serveur (ADR 0051, décisions 1 à 5)

- Chaque action de groupe de CDC 14.5 garde sa route et porte `op: {seq, prevHash, actorCertSerial, at, signature}`
  (octets en base64url, `at` en ISO 8601 à la milliseconde). Le serveur reconstruit l'opération depuis la route, le corps
  et la session, puis en vérifie la signature : une opération qui ne décrit pas exactement sa route ne se vérifie pas.
  - `POST /api/v1/conversations/group` : `{conversationId, name, memberIds, op}`, `conversationId` étant un UUIDv7 tiré
    par le client, daté à moins de 5 minutes de l'horloge du serveur ;
  - `POST /{id}/members` : `{userIds, op}` ; `DELETE /{id}/members/{userId}` et `POST /{id}/leave` : `{op}` ;
    `PATCH /{id}` : `{name, op}`.
- Contrôles, dans l'ordre : appartenance (404 pour un non-membre, CNV-06), groupe (403 pour une directe), amitiés des
  arrivants (403 `NOT_FRIENDS`), forme et date (400 `VALIDATION_FAILED`, champ `op`), certificat de l'acteur (404
  `KEY_NOT_FOUND`, 403 `CERTIFICATE_REVOKED`), signature (422 `INVALID_SIGNATURE`), chaînage sous le verrou de la
  conversation (409 `STALE_GROUP_STATE`), droits et taille (403 `FORBIDDEN`, 404 `NOT_A_MEMBER`, 409 `GROUP_FULL`). Un
  membre déjà actif parmi les arrivants est refusé (400) : l'opération signée ne s'amende pas. Pour CREATE, le nom et
  l'identifiant du groupe (400) se contrôlent avant les amitiés, et un `prevHash` non nul donne 400 (ADR 0053).
- `GET /api/v1/conversations/{id}/ops?after={seq}&limit=50` rend `{items, next}`, chaque élément valant
  `{conversationId, seq, actorId, type, prevHash, actorCertSerial, targets, name, at, signature}`. Un membre lit tout le
  journal ; un ancien membre, jusqu'à l'opération qui l'a fait partir (CNV-07) ; tout autre compte reçoit 404.
- La trame `group.op` porte un élément de ce journal, après la transaction, aux membres d'avant et d'après l'opération
  (le retiré ou le partant compris). Elle remplace `conv.update` pour les actions de groupe.
- GRP-14 : les amitiés que demande un ADD restent vérifiées par le serveur seul. Le graphe d'amitié n'est pas signé :
  un serveur compromis peut laisser un membre ajouter un compte qui n'est pas son ami. Il ne fait entrer un compte que
  par une opération signée, avec les limites de 12.3.
- Certificat d'un acteur (ADR 0052 décision 1, ADR 0053 décision 6) : `GET /api/v1/keys/certificates/{serial}` sert
  aussi le certificat dont le numéro de série signe une opération que l'appelant peut lire dans `GET /{id}/ops`, même
  d'un acteur parti avant son arrivée ; un autre certificat de cet acteur reste 404.

### 12.3 Vérification par le client (ADR 0051 décisions 8 et 9, ADR 0052, ADR 0053)

- Le client lit le journal depuis CREATE, vérifie chaque opération (certificat signé par l'Autorité, non révoqué à
  `at` selon la plus ancienne révocation du certificat servi et de la CRL, signature), la rejoue avec les règles de 12,
  puis compare membres, administrateur et nom à la vue du serveur. Un écart fait relire l'une et l'autre ; s'il demeure,
  le groupe est « intégrité compromise ». Une nouvelle CRL fait rejuger chaque opération. Pendant une relecture, ou face
  à une liste du serveur seule différente, le journal cru juge toujours l'étape 8 de 7.7 (ADR 0053, décision 2).
- Le trousseau retient, par compte et par groupe, la dernière tête vérifiée `(seq, opHash)` : un journal relu doit la
  contenir, sinon il est cassé (ADR 0053, décision 1).
- Dates : CREATE tombe à 10 minutes au plus de la date de l'identifiant UUIDv7 du groupe ; aucune opération n'est
  antérieure à CREATE de plus de 10 minutes ; `at` ne recule jamais de plus de 10 minutes d'une opération à la
  suivante. Le serveur borne l'identifiant et chaque `at` à ±5 minutes de son horloge et sérialise les opérations : une
  chaîne honnête le respecte. Sinon, la chaîne est cassée.
- Acteur, après la signature :
  - soi : l'IK du trousseau est crue ; une autre IK seulement sous un certificat révoqué depuis et pour une opération
    antérieure à l'identité actuelle (`at` avant `createdAt` du trousseau) ; sinon, l'opération est refusée ;
  - un autre, sous un certificat valide : sa clé s'observe dans le registre des contacts (KEY-50, KEY-51). Un premier
    contact l'épingle ; une autre IK attend l'acceptation, le groupe est en attente et l'envoi bloqué ;
  - un autre, sous un certificat révoqué depuis : rien ne s'écrit. Contact inconnu : premier contact accepté ; IK
    acceptée ou acceptée auparavant : connue ; IK jamais vue d'un contact rencontré après `at` : acceptée ; sinon,
    l'opération n'est pas crue (ADR 0053, décision 3).
- Ajout, retrait et renommage ne s'offrent et ne se signent que sur un groupe vérifié, et sur une tête relue vérifiée :
  après un `STALE_GROUP_STATE`, le client attend 5 secondes au plus que le journal relu le soit (ADR 0053, décision 5).
  LEAVE se signe toujours, sur la dernière opération servie si le journal ne se rejoue pas (décision 4). Les membres de
  l'envoi (7.5) et de la réception (7.7, étape 8) viennent du journal vérifié.
- Limites :
  - l'Autorité est tenue par le serveur (SEC-22). Pour un acteur que le lecteur n'a jamais épinglé, une opération forgée
    sous un certificat neuf est crue. Sous un certificat que le serveur dit révoqué depuis, une opération ajoutée l'est
    aussi dans un groupe resté sans opération depuis l'ancrage (identité actuelle, première rencontre de l'acteur) moins
    10 minutes. À la première lecture d'un groupe sur un appareil, sans tête retenue, l'historique antérieur aux
    ancrages repose de même sur la confiance au premier usage. Le registre ne protège que les clés déjà épinglées ;
  - `groupSeq` n'a pas de borne basse (7.7, étape 8) : un membre retiré qui signe à un `groupSeq` antérieur à son
    retrait, avec un serveur complice, est cru par les autres membres ;
  - un serveur qui retient une opération (REMOVE par exemple) et sert la vue d'avant n'est pas détecté sans échange
    entre membres ; les messages d'un `groupSeq` plus récent restent alors en attente.

## 13. Journal de transparence (CDC 6 ; KEY-15, ADR 0059)

Chaque certificat émis (émission, renouvellement, remplacement KEY-34) entre, dans la transaction qui l'émet, à la
fin d'un journal contigu et en ajout seul : la feuille d'index `n` est le n-ième certificat émis. Le journal forme un
arbre de Merkle de la RFC 9162, section 2.1, comme Certificate Transparency.

```
feuille   = SHA-256(0x00 || cert_bytes)                 cert_bytes : le SealCertificate encodé (section 4.2)
nœud      = SHA-256(0x01 || gauche || droite)
MTH(D[0]) = SHA-256("")                                 arbre vide
MTH(D[n]) = nœud(MTH(D[0:k]), MTH(D[k:n]))              k : la plus grande puissance de 2 strictement inférieure à n
Sth = struct("SEAL-sth-v1", u64(treeSize), bytes(rootHash), u64(timestamp))
signature = Ed25519.sign(clé CA, Sth)
```

- La preuve d'inclusion d'une feuille est `PATH(m, D[n])` (RFC 9162, 2.1.3.1), celle de cohérence entre deux tailles
  `PROOF(m, D[n])` (2.1.4.1), pour `0 < m < n` ; les deux se vérifient par les algorithmes de 2.1.3.2 et 2.1.4.2.
- Routes, session complète comme `/pki/ca` :
  - `GET /api/v1/pki/log/sth` rend `{treeSize, rootHash, timestamp, signature}`, la tête de l'arbre entier ;
  - `GET /api/v1/pki/log/inclusion?serial=&treeSize=` rend `{leafIndex, treeSize, path}` dans l'arbre des
    `treeSize` premières feuilles, celui de la tête que le client vient de lire : un certificat émis entre les deux
    lectures ne change pas la preuve. 400 `VALIDATION_FAILED` si `treeSize` vaut 0 ou dépasse la taille de l'arbre ;
    404 `NOT_FOUND` pour un certificat qui n'est pas dans cet arbre ;
  - `GET /api/v1/pki/log/consistency?from=&to=` rend `{proof}` ; 400 `VALIDATION_FAILED` sauf si
    `0 < from < to` et `to` au plus la taille de l'arbre (deux tailles égales se comparent sans preuve).
- Le client vérifie, après la publication de son certificat et à chaque ouverture de session, dans cet ordre :
  1. la signature de la tête par la clé de l'Autorité épinglée (KEY-11) ;
  2. que la tête prolonge la dernière tête vérifiée gardée pour ce compte : même taille et même racine, ou une taille
     plus grande avec une preuve de cohérence valide ; une taille plus petite est refusée ;
  3. l'inclusion de son certificat courant, feuille `SHA-256(0x00 || cert_bytes)`, dans cette tête.

  Il garde alors cette tête, par une comparaison-échange : si un autre onglet a retenu entre-temps une tête de même
  taille avec une autre racine, l'échec est prononcé ; s'il l'a avancée, le contrôle recommence une fois. Un échec
  bloque SEAL comme un changement d'Autorité. Seules une panne du réseau, une réponse 5xx ou un 429 ne bloquent
  rien ; tout autre refus du serveur et toute réponse hors du schéma valent un échec (ADR 0059, décisions 10 et 11).
- Le serveur ne signe ni ne prouve rien sur un journal qui n'est pas contigu (une ligne retirée en base) : 500
  `INTERNAL_ERROR`, sans tête (décision 12).
- Vecteurs : `vectors/transparency.json`, avec huit certificats et leurs feuilles, les racines des tailles 0 à 8,
  toutes les inclusions des arbres de 1, 2, 3, 7 et 8 feuilles, les cohérences 1→8, 2→8, 3→7, 4→8 et 7→8, une tête
  signée et des falsifications (inclusion, cohérence, tête). Les arbres sont vérifiés contre les vecteurs de la
  RFC 6962 (huit feuilles de Certificate Transparency) avant chaque génération.
