#!/usr/bin/env python3
"""Produit les vecteurs de référence de SEAL, lus par les tests Java et TypeScript.

- vectors/canonical-encoding.json : encodage canonique (PROTOCOL.md, section 2 ; MSG-02, ADR 0006) ;
- vectors/password-policy.json : politique des mots de passe (PROTOCOL.md, section 3 ; AUTH-11, ADR 0024) ;
- vectors/ed25519-rfc8032.json : vecteurs officiels d'Ed25519 (RFC 8032, section 7.1 ; QA-01) ;
- vectors/identity.json : certificat, preuve de possession et liaison de sous-clé (PROTOCOL.md, section 4 ;
  KEY-03 à KEY-05, QA-02, ADR 0025) ;
- vectors/vault.json : clé de récupération et coffre de clés (PROTOCOL.md, section 5 ; KEY-30 à KEY-33, QA-02,
  ADR 0027) ;
- vectors/hkdf-rfc5869.json et vectors/x25519-rfc7748.json : vecteurs officiels de HKDF-SHA256 (RFC 5869, annexe A,
  cas 1 à 3) et de X25519 (RFC 7748, section 6.1) (QA-01, ADR 0027) ;
- vectors/totp-rfc6238.json : vecteurs officiels du TOTP à HMAC-SHA1 (RFC 6238, annexe B ; AUTH-40, QA-01,
  ADR 0055), relus par le serveur seul ;
- vectors/envelope.json : enveloppe d'un message, encapsulations HPKE et falsifications (PROTOCOL.md, section 6 ;
  CDC 7, QA-02 à QA-04, ADR 0030) ;
- vectors/non-repudiation.json : jeton d'horodatage, liste de révocation et accusé signé (PROTOCOL.md, sections 8 à 10 ;
  CDC 9, NR-03, NR-04, KEY-13, ADR 0049) ;
- vectors/proof.json : fichier de preuve du message de envelope.json (PROTOCOL.md, section 11 ; NR-06, ADR 0049).

Troisième implémentation, indépendante de Java et de TypeScript : les deux suites de tests relisent ces
vecteurs, aucune ne se valide elle-même. Bibliothèque standard de Python, plus `cryptography` pour signer en
Ed25519 (ADR 0025, point 3), pour HKDF, AES-GCM et les clés du trousseau (ADR 0027), et pour vérifier l'HPKE de
la section 6 contre cryptography.hpke (50.0.2, ADR 0030, point 2), installée par :
python3 -m pip install --require-hashes -r tools/requirements.txt

Usage, depuis src/protocol :
    python3 tools/gen_vectors.py           réécrit les fichiers de vectors/
    python3 tools/gen_vectors.py --check   échoue si un fichier diffère (CI)
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import struct as binary
import sys
import unicodedata
from pathlib import Path
from types import SimpleNamespace

PROTOCOL_DIR = Path(__file__).resolve().parent.parent
OUTPUT = PROTOCOL_DIR / "vectors" / "canonical-encoding.json"
PASSWORD_OUTPUT = PROTOCOL_DIR / "vectors" / "password-policy.json"
RFC8032_OUTPUT = PROTOCOL_DIR / "vectors" / "ed25519-rfc8032.json"
IDENTITY_OUTPUT = PROTOCOL_DIR / "vectors" / "identity.json"
VAULT_OUTPUT = PROTOCOL_DIR / "vectors" / "vault.json"
HKDF_OUTPUT = PROTOCOL_DIR / "vectors" / "hkdf-rfc5869.json"
X25519_OUTPUT = PROTOCOL_DIR / "vectors" / "x25519-rfc7748.json"
TOTP_OUTPUT = PROTOCOL_DIR / "vectors" / "totp-rfc6238.json"
ENVELOPE_OUTPUT = PROTOCOL_DIR / "vectors" / "envelope.json"
NON_REPUDIATION_OUTPUT = PROTOCOL_DIR / "vectors" / "non-repudiation.json"
XWING_OUTPUT = PROTOCOL_DIR / "vectors" / "xwing.json"
XWING_DRAFT_VECTOR = PROTOCOL_DIR / "tools" / "xwing-draft-vector.json"
XWING_REQUESTS = PROTOCOL_DIR / "tools" / "xwing-requests.json"
XWING_WRAPS = PROTOCOL_DIR / "tools" / "xwing-wraps.json"
TRANSPARENCY_OUTPUT = PROTOCOL_DIR / "vectors" / "transparency.json"
PROOF_OUTPUT = PROTOCOL_DIR / "vectors" / "proof.json"
PROOF_FORGERIES_OUTPUT = PROTOCOL_DIR / "vectors" / "proof-forgeries.json"
GROUP_OPS_OUTPUT = PROTOCOL_DIR / "vectors" / "group-ops.json"
FINGERPRINT_OUTPUT = PROTOCOL_DIR / "vectors" / "fingerprint.json"
BLOCKLIST = PROTOCOL_DIR / "password-blocklist.txt"

U32_MAX = 2**32 - 1
U64_MAX = 2**63 - 1  # ADR 0006 : le long de Java est signé
UUID_PATTERN = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

# Version d'Unicode du générateur, référence de SEAL (ADR 0006, point 2) : NFC, NFKC et minuscules en dépendent. Elle
# est écrite dans password-policy.json, si bien qu'une régénération sous une autre version fait échouer --check (la CI
# épingle Python).
UNICODE_VERSION = unicodedata.unidata_version


class Rejected(Exception):
    """Valeur hors du domaine de l'encodage : elle doit être rejetée par toute implémentation."""


class UnassignedCharacter(Exception):
    """Caractère non attribué dans la version d'Unicode du générateur : une version plus récente pourrait le composer,
    si bien que son verdict NFC dépend du moteur (ADR 0006, point 2). Le générateur s'arrête plutôt que de l'écrire."""


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def from_b64url(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def is_integer(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def u8(value: object) -> bytes:
    if not is_integer(value) or not 0 <= value <= 0xFF:
        raise Rejected("u8 hors de 0..255")
    return binary.pack(">B", value)


def u32(value: object) -> bytes:
    if not is_integer(value) or not 0 <= value <= U32_MAX:
        raise Rejected("u32 hors de 0..2^32-1")
    return binary.pack(">I", value)


def u64(value: int) -> bytes:
    if not 0 <= value <= U64_MAX:
        raise Rejected("u64 hors de 0..2^63-1")
    return binary.pack(">Q", value)


def raw_bytes(value: bytes) -> bytes:
    return u32(len(value)) + value


def known_characters(value: str) -> str:
    """`value`, si chacun de ses caractères est attribué dans UNICODE_VERSION : son verdict NFC est alors le même dans
    toute version postérieure, par la politique de stabilité de la normalisation (ADR 0006, point 2)."""
    for character in value:
        if unicodedata.category(character) == "Cn":
            raise UnassignedCharacter(f"U+{ord(character):04X} non attribué en Unicode {UNICODE_VERSION}")
    return value


def text(value: str) -> bytes:
    try:
        # encode() échoue sur un demi-caractère isolé : c'est le refus voulu (ADR 0006).
        encoded = unicodedata.normalize("NFC", known_characters(value)).encode("utf-8")
    except UnicodeEncodeError as error:
        raise Rejected("demi-caractère Unicode isolé") from error
    return raw_bytes(encoded)


def uuid(value: str) -> bytes:
    if not UUID_PATTERN.fullmatch(value):
        raise Rejected("UUID hors de la forme 8-4-4-4-12")
    return bytes.fromhex(value.replace("-", ""))


def encode(descriptor: dict) -> bytes:
    kind = descriptor["type"]
    if kind == "u8":
        return u8(descriptor["value"])
    if kind == "u32":
        return u32(descriptor["value"])
    if kind == "u64":
        return u64(int(descriptor["value"]))
    if kind == "bytes":
        return raw_bytes(from_b64url(descriptor["value"]))
    if kind == "text":
        return text(descriptor["value"])
    if kind == "uuid":
        return uuid(descriptor["value"])
    if kind == "list":
        items = descriptor["items"]
        return u32(len(items)) + b"".join(encode(item) for item in items)
    if kind == "concat":
        return b"".join(encode(part) for part in descriptor["parts"])
    if kind == "struct":
        if descriptor["label"] == "":
            raise Rejected("étiquette vide")
        return text(descriptor["label"]) + b"".join(encode(field) for field in descriptor["fields"])
    raise ValueError(f"type inconnu : {kind}")


# ---------------------------------------------------------------------------------------------
# Cas de test. Les valeurs d'exemple sont fixes, jamais aléatoires, pour que le fichier soit stable.
# ---------------------------------------------------------------------------------------------


def U8(value: object) -> dict:
    return {"type": "u8", "value": value}


def U32(value: object) -> dict:
    return {"type": "u32", "value": value}


def U64(value: int) -> dict:
    return {"type": "u64", "value": str(value)}


def BYTES(value: bytes) -> dict:
    return {"type": "bytes", "value": b64url(value)}


def TEXT(value: str) -> dict:
    return {"type": "text", "value": value}


def UUID(value: str) -> dict:
    return {"type": "uuid", "value": value}


def LIST(*items: dict) -> dict:
    return {"type": "list", "items": list(items)}


def CONCAT(*parts: dict) -> dict:
    return {"type": "concat", "parts": list(parts)}


def STRUCT(label: str, *fields: dict) -> dict:
    return {"type": "struct", "label": label, "fields": list(fields)}


MESSAGE_ID = "0192f7a2-3c4d-7e5f-8a6b-1c2d3e4f5a6b"
CONVERSATION_ID = "0192f7a2-0000-7abc-9def-000000000001"
SENDER_ID = "0192f7a1-ffff-7000-8000-00000000a11c"
RECIPIENT_ID = "0192f7a1-ffff-7000-8000-000000000b0b"
SUITE = "SEAL1-X25519-A256GCM-ED25519"
SERIAL = bytes(range(0x10, 0x20))

VALID: list[tuple[str, dict]] = [
    ("u8 : zéro", U8(0)),
    ("u8 : maximum 255", U8(255)),
    ("u32 : zéro", U32(0)),
    ("u32 : gros-boutiste", U32(0x01020304)),
    ("u32 : maximum 2^32-1", U32(U32_MAX)),
    ("u64 : zéro", U64(0)),
    ("u64 : millisecondes Unix, gros-boutiste", U64(1_794_009_600_000)),
    ("u64 : au-delà de 2^53, hors de portée d'un number", U64(2**53 + 1)),
    ("u64 : maximum 2^63-1", U64(U64_MAX)),
    ("bytes : vide", BYTES(b"")),
    ("bytes : un octet nul", BYTES(b"\x00")),
    ("bytes : longueur de 300, sur deux octets du préfixe", BYTES(bytes(i % 256 for i in range(300)))),
    ("text : vide", TEXT("")),
    ("text : ASCII", TEXT("SEAL")),
    ("text : é précomposé", TEXT("é")),
    ("text : e + accent combinant, normalisé en é précomposé", TEXT("é")),
    ("text : signe ångström U+212B, normalisé en Å U+00C5", TEXT("Å")),
    ("text : jamos hangeul composés en une syllabe", TEXT("가")),
    ("text : ligature ﬁ conservée (NFC, pas NFKC)", TEXT("ﬁ")),
    ("text : phoque U+1F9AD, quatre octets UTF-8", TEXT("\U0001f9ad")),
    ("uuid : minuscules", UUID(MESSAGE_ID)),
    ("uuid : majuscules, mêmes octets", UUID(MESSAGE_ID.upper())),
    ("uuid : nul", UUID("00000000-0000-0000-0000-000000000000")),
    ("uuid : maximal", UUID("ffffffff-ffff-ffff-ffff-ffffffffffff")),
    ("list : vide", LIST()),
    ("list : deux uuid", LIST(UUID(RECIPIENT_ID), UUID(SENDER_ID))),
    ("list : u64", LIST(U64(1), U64(2), U64(3))),
    ("list : textes", LIST(TEXT("a"), TEXT(""), TEXT("é"))),
    (
        "list : éléments composés, comme une entrée de liste de révocation",
        LIST(CONCAT(BYTES(SERIAL), U64(1_794_009_600_000), U8(1))),
    ),
    ("concat : vide", CONCAT()),
    ("struct : étiquette seule", STRUCT("SEAL-test-v1")),
    (
        "struct : tous les types, dans l'ordre",
        STRUCT(
            "SEAL-test-v1",
            U8(1),
            U32(2),
            U64(3),
            BYTES(b"\x04"),
            TEXT("cinq"),
            UUID(MESSAGE_ID),
            LIST(UUID(SENDER_ID)),
            BYTES(b""),
        ),
    ),
    (
        "struct : forme de l'AAD d'un message (section 7.3)",
        STRUCT("SEAL-aad-v1", U8(1), TEXT(SUITE), UUID(MESSAGE_ID), UUID(CONVERSATION_ID), UUID(SENDER_ID), BYTES(SERIAL)),
    ),
    (
        "struct : forme de l'enveloppe hachée, avec une liste d'encapsulations (section 9)",
        STRUCT(
            "SEAL-env-v1",
            U8(1),
            TEXT(SUITE),
            UUID(MESSAGE_ID),
            UUID(CONVERSATION_ID),
            UUID(SENDER_ID),
            BYTES(SERIAL),
            BYTES(bytes(12)),
            BYTES(b"chiffre"),
            LIST(
                CONCAT(UUID(RECIPIENT_ID), BYTES(bytes(16)), BYTES(bytes(32)), BYTES(bytes(48))),
                CONCAT(UUID(SENDER_ID), BYTES(bytes(16)), BYTES(bytes(32)), BYTES(bytes(48))),
            ),
        ),
    ),
]

INVALID: list[tuple[str, dict]] = [
    ("u8 : négatif", U8(-1)),
    ("u8 : 256", U8(256)),
    ("u32 : négatif", U32(-1)),
    ("u32 : 2^32", U32(2**32)),
    ("u64 : négatif", U64(-1)),
    ("u64 : 2^63, hors du long de Java", U64(2**63)),
    ("u64 : 2^64-1", U64(2**64 - 1)),
    ("text : demi-caractère haut isolé", TEXT("a\ud800b")),
    ("text : demi-caractère bas isolé", TEXT("\udc00")),
    ("text : paire inversée", TEXT("\udc00\ud800")),
    ("uuid : vide", UUID("")),
    ("uuid : sans tirets", UUID(MESSAGE_ID.replace("-", ""))),
    ("uuid : entre accolades", UUID("{" + MESSAGE_ID + "}")),
    ("uuid : préfixe urn:uuid:", UUID("urn:uuid:" + MESSAGE_ID)),
    ("uuid : caractère non hexadécimal", UUID(MESSAGE_ID[:-1] + "g")),
    ("uuid : tiret déplacé", UUID("0192f7a23-c4d-7e5f-8a6b-1c2d3e4f5a6b")),
    ("uuid : groupes raccourcis acceptés par UUID.fromString", UUID("1-2-3-4-5")),
    ("uuid : trop long", UUID(MESSAGE_ID + "0")),
    ("struct : étiquette vide", STRUCT("", U8(1))),
    ("list : un élément invalide rejette toute la liste", LIST(UUID(SENDER_ID), UUID("pas-un-uuid"))),
    ("struct : un champ invalide rejette toute la structure", STRUCT("SEAL-test-v1", U8(1), TEXT("\ud800"))),
]


def build() -> str:
    valid = []
    for name, descriptor in VALID:
        valid.append({"name": name, "input": descriptor, "expected": b64url(encode(descriptor))})
    invalid = []
    for name, descriptor in INVALID:
        try:
            encode(descriptor)
        except Rejected as reason:
            invalid.append({"name": name, "input": descriptor, "reason": str(reason)})
        else:
            raise AssertionError(f"le cas « {name} » devrait être rejeté")
    document = {
        "format": "seal-vectors-v1",
        "subject": "Encodage canonique : PROTOCOL.md, section 2 (MSG-01, MSG-02, ADR 0006)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "valid": valid,
        "invalid": invalid,
    }
    # ensure_ascii : les caractères hors ASCII restent visibles sous leur forme \uXXXX (cas NFC).
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# Politique des mots de passe (PROTOCOL.md, section 3 ; AUTH-11).

MIN_LENGTH = 15
MAX_LENGTH = 128
MIN_WORD_LENGTH = 3
SERVICE_WORDS = ("seal", "uqac")


def fold(value: str) -> str:
    """NFKC puis minuscules par la correspondance de casse par défaut d'Unicode."""
    return unicodedata.normalize("NFKC", value).lower()


def well_formed(value: str) -> bool:
    return not any(0xD800 <= ord(char) <= 0xDFFF for char in value)


def local_part(email: str) -> str:
    """Partie locale, avant le premier « + » ou « @ »."""
    at = email.index("@")
    plus = email.find("+")
    return email[: plus if 0 <= plus < at else at]


def without_context_words(folded: str, personal: list[str]) -> str:
    words: list[str] = []
    for word in [*personal, *SERVICE_WORDS]:
        candidate = fold(word)
        if len(candidate) >= MIN_WORD_LENGTH and candidate not in words:
            words.append(candidate)
    # Du plus long au plus court ; sorted est stable, même avec reverse.
    ordered = sorted(words, key=len, reverse=True)
    remaining = folded
    removed = True
    while removed:
        removed = False
        for word in ordered:
            shorter = remaining.replace(word, "")
            if len(shorter) < len(remaining):
                remaining = shorter
                removed = True
    return remaining


def load_blocklist() -> set[str]:
    return {fold(line) for line in BLOCKLIST.read_text(encoding="utf-8").splitlines()}


def evaluate(password: str, username: str, email: str, blocklist: set[str]) -> dict:
    """État de chaque règle affichée par le client, et verdict du serveur."""
    normalized = unicodedata.normalize("NFKC", password)
    valid = well_formed(normalized)
    length = valid and MIN_LENGTH <= len(normalized) <= MAX_LENGTH
    folded = normalized.lower()
    context = valid and len(without_context_words(folded, [username, local_part(email)])) >= MIN_LENGTH
    blocklist_rule = length and folded not in blocklist
    return {
        "rules": {"length": length, "context": context, "blocklist": blocklist_rule},
        "accepted": length and context and blocklist_rule,
    }


PASSWORD_CASES: list[tuple[str, str, str, str]] = [
    ("PROTOCOL.md : « seal » répété, rien ne reste", "sealsealsealseal", "valentin", "valentin@exemple.ca"),
    ("PROTOCOL.md : passes répétées", "sesealalsesealalsesealal", "valentin", "valentin@exemple.ca"),
    ("PROTOCOL.md : identifiant retiré, « 2026 » reste", "valentin.le.gall2026", "valentin.le.gall", "v@exemple.ca"),
    ("PROTOCOL.md : partie locale d'abord, 12 points de code restent", "annabelle sur le pont", "ann", "annabelle@exemple.ca"),
    ("PROTOCOL.md : partie locale d'abord, 19 restent", "annabelle sur le pont du lac", "ann", "annabelle@exemple.ca"),
    ("PROTOCOL.md : à longueur égale, l'identifiant d'abord (refusé)", "abababzzzzzzzzzzzzz", "aba", "bab@exemple.ca"),
    ("PROTOCOL.md : à longueur égale, l'identifiant d'abord (accepté)", "abababzzzzzzzzzzzzz", "bab", "aba@exemple.ca"),
    ("PROTOCOL.md : phrase de passe acceptée", "le phoque nage dans le port de seal", "valentin", "valentin@exemple.ca"),
    ("PROTOCOL.md : demi-paire isolée", "\ud800fjord-tuque-raquette", "valentin", "valentin@exemple.ca"),
    ("longueur : vide", "", "valentin", "valentin@exemple.ca"),
    ("longueur : 14 points de code", "fjord-tuque-ra", "valentin", "valentin@exemple.ca"),
    ("longueur : 15 points de code", "fjord-tuque-rak", "valentin", "valentin@exemple.ca"),
    ("longueur : 128 points de code", ("phoque " * 19)[:128].ljust(128, "x"), "valentin", "valentin@exemple.ca"),
    ("longueur : 129 points de code", ("phoque " * 19)[:128].ljust(129, "x"), "valentin", "valentin@exemple.ca"),
    ("longueur : 15 phoques U+1F9AD, 30 unités UTF-16", "\U0001f9ad" * 15, "valentin", "valentin@exemple.ca"),
    ("longueur : 14 phoques U+1F9AD", "\U0001f9ad" * 14, "valentin", "valentin@exemple.ca"),
    ("NFKC : pleine chasse ramenée à l'ASCII", "ｆｊｏｒｄ－ｔｕｑｕｅ－ｒａｑｕｅｔｔｅ", "valentin", "valentin@exemple.ca"),
    ("NFKC : 8 ligatures ﬁ comptent 16 points de code", "ﬁ" * 8, "valentin", "valentin@exemple.ca"),
    ("liste de blocage : entrée telle quelle", "Mailcreated5240", "valentin", "valentin@exemple.ca"),
    ("liste de blocage : comparée en minuscules", "MAILCREATED5240", "valentin", "valentin@exemple.ca"),
    ("contexte : identifiant retiré sans tenir compte de la casse", "Valentin aime le fjord", "valentin", "valentin@exemple.ca"),
    ("contexte : partie locale avant « + »", "annabelle sur le pont", "ann", "annabelle+seal@exemple.ca"),
    ("contexte : mot de moins de 3 points de code ignoré", "abababababababab", "zzz", "ab@exemple.ca"),
    ("contexte : « uqac » retiré", "uqacuqacuqacuqacuqac", "valentin", "valentin@exemple.ca"),
    # Audit de la PR 5 : chaque cas ci-dessous fait échouer une implémentation fautive que les précédents laissaient passer.
    ("contexte : partie locale en majuscules, repliée", "Valentin.Le-Gall et son phoque", "valentin", "Valentin.Le-Gall@exemple.ca"),
    ("contexte : « seal » dans l'identifiant, repasse après son retrait", "valenSEALtin du lac", "valentin", "valentin@exemple.ca"),
    ("longueur : 128 phoques U+1F9AD, 256 unités UTF-16", "\U0001f9ad" * 128, "valentin", "valentin@exemple.ca"),
    ("longueur : 129 phoques U+1F9AD", "\U0001f9ad" * 129, "valentin", "valentin@exemple.ca"),
]


def build_password_policy() -> str:
    blocklist = load_blocklist()
    cases = []
    for name, password, username, email in PASSWORD_CASES:
        case = {
            "name": name,
            "password": password,
            "username": username,
            "email": email,
            "localPart": local_part(email),
            **evaluate(password, username, email, blocklist),
        }
        # Une paire de substitution écrite en deux échappements serait vue ici comme deux demi-paires, mais recombinée
        # par tout lecteur JSON : le cas doit survivre à l'aller-retour.
        if json.loads(json.dumps(case)) != case:
            raise AssertionError(f"le cas « {name} » ne survit pas à l'aller-retour JSON")
        reread = json.loads(json.dumps(password))
        if evaluate(reread, username, email, blocklist) != {k: case[k] for k in ("rules", "accepted")}:
            raise AssertionError(f"le cas « {name} » change de verdict une fois relu")
        cases.append(case)
    document = {
        "format": "seal-password-policy-v1",
        "subject": "Politique des mots de passe : PROTOCOL.md, section 3 (AUTH-11, ADR 0019, ADR 0024)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "unicode": UNICODE_VERSION,
        "cases": cases,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Ed25519 et identité (QA-01, QA-02, PROTOCOL.md section 4, ADR 0025). Ed25519 est déterministe : les signatures
# sont stables d'une génération à l'autre, et chaque implémentation doit les reproduire à l'octet près.
# ---------------------------------------------------------------------------------------------


def crypto_lib() -> SimpleNamespace:
    """Modules de `cryptography`, importés à la demande pour que l'erreur dise quoi installer."""
    try:
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import ed25519, x25519
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
        from cryptography.exceptions import InvalidTag
        from cryptography.hazmat.primitives.kdf.hkdf import HKDF, HKDFExpand
    except ImportError as error:
        raise SystemExit(
            "gen_vectors.py : la bibliothèque cryptography manque ; lancez "
            "python3 -m pip install --require-hashes -r tools/requirements.txt"
        ) from error
    return SimpleNamespace(
        hashes=hashes,
        serialization=serialization,
        ed25519=ed25519,
        x25519=x25519,
        AESGCM=AESGCM,
        HKDF=HKDF,
        HKDFExpand=HKDFExpand,
        InvalidTag=InvalidTag,
    )


def sha256(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


def public_key(seed: bytes) -> bytes:
    return raw_public(crypto_lib().ed25519.Ed25519PrivateKey.from_private_bytes(seed))


def raw_public(private_key) -> bytes:
    serialization = crypto_lib().serialization
    return private_key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def sign(seed: bytes, message: bytes) -> bytes:
    return crypto_lib().ed25519.Ed25519PrivateKey.from_private_bytes(seed).sign(message)


def verifies(public: bytes, message: bytes, signature: bytes) -> bool:
    try:
        crypto_lib().ed25519.Ed25519PublicKey.from_public_bytes(public).verify(signature, message)
        return True
    except Exception:  # InvalidSignature : la seule réponse attendue d'une signature fausse
        return False


# RFC 8032, section 7.1, tests 1 à 3 : clé secrète, clé publique, message, signature, en hexadécimal comme la RFC.
RFC8032_TESTS = [
    (
        "TEST 1, message vide",
        "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
        "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
        "",
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
    ),
    (
        "TEST 2, un octet",
        "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
        "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c",
        "72",
        "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00",
    ),
    (
        "TEST 3, deux octets",
        "c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7",
        "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025",
        "af82",
        "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a",
    ),
]


def build_rfc8032() -> str:
    tests = []
    for name, secret, public, message, signature in RFC8032_TESTS:
        # La bibliothèque doit retrouver la RFC : sinon, ni elle ni les vecteurs SEAL qu'elle signe ne font foi.
        if public_key(bytes.fromhex(secret)).hex() != public or sign(bytes.fromhex(secret), bytes.fromhex(message)).hex() != signature:
            raise AssertionError(f"cryptography ne reproduit pas la RFC 8032, {name}")
        tests.append({"name": name, "secretKey": secret, "publicKey": public, "message": message, "signature": signature})
    document = {
        "format": "seal-ed25519-rfc8032-v1",
        "subject": "Vecteurs officiels d'Ed25519 : RFC 8032, section 7.1, tests 1 à 3 (QA-01), en hexadécimal",
        "generator": "src/protocol/tools/gen_vectors.py",
        "tests": tests,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# Clés des vecteurs d'identité : les graines publiques des tests 1 à 3 de la RFC 8032, jamais de vraies clés.
CA_SEED = bytes.fromhex(RFC8032_TESTS[0][1])
IK_SEED = bytes.fromhex(RFC8032_TESTS[1][1])
OTHER_SEED = bytes.fromhex(RFC8032_TESTS[2][1])
SIGNERS = {"ca": CA_SEED, "ik": IK_SEED, "other": OTHER_SEED}

USER_ID = SENDER_ID
VICTIM_ID = RECIPIENT_ID
NOT_BEFORE = 1_794_009_600_000
DAY_MS = 86_400_000
CERTIFICATE_VALIDITY_DAYS = 397  # KEY-04, section 6.2
SUBKEY_VALIDITY_DAYS = 45  # KEY-21
KEM = "DHKEM-X25519-HKDF-SHA256"
USAGE = 0b11  # bit 0 : signature et non-répudiation ; bit 1 : certification de sous-clés
EK_ID = bytes(range(0x20, 0x30))
EK_PUBLIC = bytes(range(0x40, 0x60))  # 32 octets : la liaison ne vérifie pas le point X25519 (ADR 0025)
CHALLENGE = bytes(range(0x60, 0x80))

# Les 8 points d'ordre faible d'Ed25519, en encodage canonique (la liste de libsodium). Avec une telle clé, et R pris
# parmi eux, l'équation de vérification tient pour tout message : certaines bibliothèques, dont la JCA de la JDK 25,
# acceptent alors une signature sans clé privée. SEAL refuse ces clés et ces R (PROTOCOL.md, section 4).
SMALL_ORDER_POINTS = [
    "0100000000000000000000000000000000000000000000000000000000000000",  # neutre, ordre 1
    "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",  # ordre 2
    "0000000000000000000000000000000000000000000000000000000000000000",  # ordre 4
    "0000000000000000000000000000000000000000000000000000000000000080",  # ordre 4
    "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",  # ordre 8
    "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa",  # ordre 8
    "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",  # ordre 8
    "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85",  # ordre 8
]

# Autres encodages des mêmes points, refusés aussi : bit de signe posé sur x nul, et y non canonique (y = p, y = p + 1).
SMALL_ORDER_OTHER_ENCODINGS = [
    "0100000000000000000000000000000000000000000000000000000000000080",  # neutre, bit de signe
    "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",  # ordre 2, bit de signe
    "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",  # y = p, soit 0
    "edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",  # y = p, bit de signe
    "eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",  # y = p + 1, soit 1
    "eeffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",  # y = p + 1, bit de signe
]


def certificate_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-cert-v1",
        BYTES(from_b64url(f["serial"])),
        BYTES(from_b64url(f["issuerKeyId"])),
        UUID(f["subjectId"]),
        TEXT(f["username"]),
        BYTES(from_b64url(f["ikPublic"])),
        U64(int(f["notBefore"])),
        U64(int(f["notAfter"])),
        U8(f["usage"]),
    )


def proof_struct(f: dict, label: str = "SEAL-pop-v1") -> dict:
    return STRUCT(label, UUID(f["userId"]), BYTES(from_b64url(f["ikPublic"])), BYTES(from_b64url(f["challenge"])))


def binding_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-subkey-v1",
        UUID(f["userId"]),
        BYTES(from_b64url(f["certSerial"])),
        BYTES(from_b64url(f["ekId"])),
        TEXT(f["kem"]),
        BYTES(from_b64url(f["ekPublic"])),
        U64(int(f["createdAt"])),
        U64(int(f["expiresAt"])),
    )


STRUCTURES = {"certificate": certificate_struct, "proof": proof_struct, "subkeyBinding": binding_struct}


def certificate_fields(username: str = "valentin.dupont") -> dict:
    return {
        "serial": b64url(SERIAL),
        "issuerKeyId": b64url(sha256(public_key(CA_SEED))[:8]),
        "subjectId": USER_ID,
        "username": username,
        "ikPublic": b64url(public_key(IK_SEED)),
        # u64 en chaîne décimale, comme dans canonical-encoding.json (ADR 0006, point 5 ; PROTOCOL.md, 2.5).
        "notBefore": str(NOT_BEFORE),
        "notAfter": str(NOT_BEFORE + CERTIFICATE_VALIDITY_DAYS * DAY_MS),
        "usage": USAGE,
    }


def proof_fields(user: str = USER_ID) -> dict:
    return {"userId": user, "ikPublic": b64url(public_key(IK_SEED)), "challenge": b64url(CHALLENGE)}


def binding_fields() -> dict:
    return {
        "userId": USER_ID,
        "certSerial": b64url(SERIAL),
        "ekId": b64url(EK_ID),
        "kem": KEM,
        "ekPublic": b64url(EK_PUBLIC),
        "createdAt": str(NOT_BEFORE),
        "expiresAt": str(NOT_BEFORE + SUBKEY_VALIDITY_DAYS * DAY_MS),
    }


def signed(name: str, structure: str, fields: dict, signer: str) -> dict:
    encoded = encode(STRUCTURES[structure](fields))
    return {"name": name, "fields": fields, "signer": signer, "encoded": b64url(encoded), "signature": b64url(sign(SIGNERS[signer], encoded))}


def forgery(name: str, structure: str, fields: dict, signature: bytes, verifier: str) -> dict:
    encoded = encode(STRUCTURES[structure](fields))
    public = public_key(SIGNERS[verifier])
    # Chaque falsification doit être refusée par la bibliothèque de référence elle-même.
    if verifies(public, encoded, signature):
        raise AssertionError(f"la falsification « {name} » passe la vérification")
    return {"name": name, "structure": structure, "fields": fields, "verifier": verifier, "signature": b64url(signature)}


def build_identity() -> str:
    certificate = certificate_fields()
    proof = proof_fields()
    binding = binding_fields()
    cert_bytes = encode(certificate_struct(certificate))
    proof_bytes = encode(proof_struct(proof))
    binding_bytes = encode(binding_struct(binding))
    longer = dict(certificate, notAfter=str(int(certificate["notAfter"]) + DAY_MS))
    signature_only = dict(certificate, usage=USAGE ^ 0b10)
    swapped = dict(binding, createdAt=binding["expiresAt"], expiresAt=binding["createdAt"])
    other_user = proof_fields(VICTIM_ID)
    flipped = bytearray(sign(IK_SEED, binding_bytes))
    flipped[0] ^= 0x01
    document = {
        "format": "seal-identity-v1",
        "subject": "Identité : PROTOCOL.md, section 4 (KEY-03 à KEY-05, KEY-10, QA-02, ADR 0025)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "keys": {
            role: {"seed": b64url(seed), "publicKey": b64url(public_key(seed))} for role, seed in SIGNERS.items()
        },
        "authority": {
            "publicKey": b64url(public_key(CA_SEED)),
            "keyId": b64url(sha256(public_key(CA_SEED))[:8]),
            "fingerprint": sha256(public_key(CA_SEED)).hex().upper(),
        },
        "certificates": [
            signed("certificat : usage signature et certification", "certificate", certificate, "ca"),
            signed(
                "certificat : identifiant de 20 caractères, avec . et _ (AUTH-01)",
                "certificate",
                certificate_fields("anne_marie.tremblay2"),
                "ca",
            ),
        ],
        "proofs": [signed("preuve de possession du défi", "proof", proof, "ik")],
        "subkeyBindings": [signed("liaison de la sous-clé X25519, 45 jours", "subkeyBinding", binding, "ik")],
        "smallOrder": {
            "rule": "Une clé publique ou un R d'ordre faible est refusé avant toute vérification"
            " (PROTOCOL.md, introduction de la section 4)",
            "points": [b64url(bytes.fromhex(point)) for point in SMALL_ORDER_POINTS],
            "otherEncodings": [b64url(bytes.fromhex(encoding)) for encoding in SMALL_ORDER_OTHER_ENCODINGS],
            "message": b64url("n'importe quel message".encode("utf-8")),
        },
        "forgeries": [
            forgery("certificat prolongé d'un jour après signature", "certificate", longer, sign(CA_SEED, cert_bytes), "ca"),
            forgery("certificat signé par une autre clé que la CA", "certificate", certificate, sign(OTHER_SEED, cert_bytes), "ca"),
            forgery(
                "certificat dont le bit de certification est effacé après signature",
                "certificate",
                signature_only,
                sign(CA_SEED, cert_bytes),
                "ca",
            ),
            forgery(
                "preuve signée sous une autre étiquette (séparation de domaine)",
                "proof",
                proof,
                sign(IK_SEED, encode(proof_struct(proof, "SEAL-pop-v2"))),
                "ik",
            ),
            forgery("preuve d'un compte présentée pour un autre", "proof", other_user, sign(IK_SEED, proof_bytes), "ik"),
            forgery("liaison vérifiée avec une autre clé que l'IK", "subkeyBinding", binding, sign(IK_SEED, binding_bytes), "other"),
            forgery("liaison dont un bit de la signature est inversé", "subkeyBinding", binding, bytes(flipped), "ik"),
            forgery(
                "liaison dont createdAt et expiresAt sont permutés après signature",
                "subkeyBinding",
                swapped,
                sign(IK_SEED, binding_bytes),
                "ik",
            ),
        ],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Coffre de clés (KEY-30 à KEY-33, QA-02, PROTOCOL.md section 5, ADR 0027). AES-GCM est déterministe à nonce fixé :
# chaque implémentation doit reproduire la KEK, la VDK enveloppée et le blob à l'octet près.
# ---------------------------------------------------------------------------------------------

CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
RECOVERY_KEY = bytes.fromhex("8f3a0c11d2e45b6799aa01fe2b3c4d5e6f708192")  # KEY-30 : 20 octets, jamais une vraie clé
VDK = bytes(range(0x40, 0x60))
VAULT_SALT = bytes(range(0x60, 0x80))
NONCE_K = bytes(range(0x80, 0x8C))
NONCE_B = bytes(range(0x90, 0x9C))
VAULT_VERSION = 1
# EK du trousseau : clé privée d'Alice, RFC 7748, section 6.1 ; jamais une vraie clé.
EK_PRIVATE = bytes.fromhex("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a")
VAULT_EK_ID = bytes(range(0xA0, 0xB0))
# Version suivante (KEY-32, PROTOCOL.md 5.5) : une seconde EK, la clé privée de Bob (RFC 7748, section 6.1), créée
# 30 jours plus tard, et un nonceB neuf ; jamais une vraie clé.
NEXT_EK_PRIVATE = bytes.fromhex("5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb")
NEXT_EK_ID = bytes(range(0xB0, 0xC0))
NEXT_NONCE_B = bytes(range(0xC0, 0xCC))
NEXT_CREATED_AT_DAYS = 30


def pkcs8(private_key) -> bytes:
    serialization = crypto_lib().serialization
    return private_key.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )


def crockford(data: bytes) -> str:
    value = int.from_bytes(data, "big")
    bits = len(data) * 8
    return "".join(CROCKFORD[(value >> (bits - 5 * (index + 1))) & 31] for index in range(bits // 5))


def vault_aad(user_id: str, version: int) -> bytes:
    return encode(STRUCT("SEAL-vault-v1", UUID(user_id), U64(version)))


def kek_info(user_id: str) -> bytes:
    return encode(STRUCT("SEAL-kek-v1", UUID(user_id)))


def kek_aad(user_id: str) -> bytes:
    return encode(STRUCT("SEAL-kek-aad-v1", UUID(user_id)))


def kek(recovery_key: bytes, salt: bytes, user_id: str) -> bytes:
    lib = crypto_lib()
    return lib.HKDF(algorithm=lib.hashes.SHA256(), length=32, salt=salt, info=kek_info(user_id)).derive(recovery_key)


def keyring_document(user_id: str, extra: dict | None = None, subkey_extra: dict | None = None) -> dict:
    """Trousseau de la section 6.4, champs dans l'ordre de PROTOCOL.md 5.2 (ADR 0027, point 3)."""
    lib = crypto_lib()
    created_at = NOT_BEFORE
    subkey = {
        "ekId": b64url(VAULT_EK_ID),
        "kem": KEM,
        "pkcs8": b64url(pkcs8(lib.x25519.X25519PrivateKey.from_private_bytes(EK_PRIVATE))),
        "createdAt": created_at,
        "expiresAt": created_at + SUBKEY_VALIDITY_DAYS * DAY_MS,
    }
    subkey.update(subkey_extra or {})
    document = {
        "v": 1,
        "userId": user_id,
        "ik": b64url(pkcs8(lib.ed25519.Ed25519PrivateKey.from_private_bytes(IK_SEED))),
        "eks": [subkey],
        "createdAt": created_at,
    }
    document.update(extra or {})
    return document


def keyring_bytes(document: dict) -> bytes:
    return json.dumps(document, separators=(",", ":"), ensure_ascii=True).encode("ascii")


def seal_vault(user_id: str, version: int, plaintext: bytes, recovery_key: bytes = RECOVERY_KEY) -> dict:
    aesgcm = crypto_lib().AESGCM
    return {
        "vaultVersion": version,
        "salt": b64url(VAULT_SALT),
        "nonceK": b64url(NONCE_K),
        "wrappedVdk": b64url(aesgcm(kek(recovery_key, VAULT_SALT, user_id)).encrypt(NONCE_K, VDK, kek_aad(user_id))),
        "nonceB": b64url(NONCE_B),
        "blob": b64url(aesgcm(VDK).encrypt(NONCE_B, plaintext, vault_aad(user_id, version))),
    }


def next_version(keyring: dict) -> dict:
    """KEY-32, PROTOCOL.md 5.5 : le trousseau augmenté d'une sous-clé, rechiffré par la même VDK sous l'AAD de la
    version suivante avec un nonceB neuf ; sel, nonceK et VDK enveloppée restent ceux de la version 1."""
    lib = crypto_lib()
    created_at = NOT_BEFORE + NEXT_CREATED_AT_DAYS * DAY_MS
    ek = lib.x25519.X25519PrivateKey.from_private_bytes(NEXT_EK_PRIVATE)
    document = dict(
        keyring,
        eks=keyring["eks"]
        + [
            {
                "ekId": b64url(NEXT_EK_ID),
                "kem": KEM,
                "pkcs8": b64url(pkcs8(ek)),
                "createdAt": created_at,
                "expiresAt": created_at + SUBKEY_VALIDITY_DAYS * DAY_MS,
            }
        ],
    )
    plaintext = keyring_bytes(document)
    version = VAULT_VERSION + 1
    payload = dict(
        seal_vault(USER_ID, VAULT_VERSION, keyring_bytes(keyring)),
        vaultVersion=version,
        nonceB=b64url(NEXT_NONCE_B),
        blob=b64url(lib.AESGCM(VDK).encrypt(NEXT_NONCE_B, plaintext, vault_aad(USER_ID, version))),
    )
    if rejecting_layer(USER_ID, RECOVERY_KEY, payload) != "keyring":
        raise SystemExit("gen_vectors.py : la version suivante du coffre ne s'ouvre pas")
    return {
        "vaultAad": b64url(vault_aad(USER_ID, version)),
        "keyringBytes": b64url(plaintext),
        "ekPublic": b64url(raw_public(ek)),
        "payload": payload,
    }


def rejecting_layer(user_id: str, recovery_key: bytes, payload: dict) -> str:
    """Étage qui refuse la charge, selon `cryptography` elle-même : key (la VDK ne se désenveloppe pas), blob (le
    trousseau ne se déchiffre pas) ou keyring (il se déchiffre ; c'est sa relecture stricte qui le refuse)."""
    aesgcm = crypto_lib().AESGCM
    try:
        vdk = aesgcm(kek(recovery_key, from_b64url(payload["salt"]), user_id)).decrypt(
            from_b64url(payload["nonceK"]), from_b64url(payload["wrappedVdk"]), kek_aad(user_id)
        )
    except Exception:  # InvalidTag : la seule réponse attendue d'une enveloppe fausse
        return "key"
    try:
        aesgcm(vdk).decrypt(
            from_b64url(payload["nonceB"]), from_b64url(payload["blob"]), vault_aad(user_id, payload["vaultVersion"])
        )
    except Exception:
        return "blob"
    return "keyring"


def vault_forgery(
    name: str, payload: dict, rejected_by: str, user_id: str = USER_ID, recovery_key: bytes = RECOVERY_KEY
) -> dict:
    """Une falsification et l'étage qui DOIT la refuser, contrôlé ici même (PROTOCOL.md 5.4)."""
    actual = rejecting_layer(user_id, recovery_key, payload)
    if actual != rejected_by:
        raise SystemExit(f"gen_vectors.py : « {name} » est refusée par {actual}, pas par {rejected_by}")
    return {
        "name": name,
        "userId": user_id,
        "recoveryKey": b64url(recovery_key),
        "payload": payload,
        "rejectedBy": rejected_by,
    }


def build_vault() -> str:
    lib = crypto_lib()
    keyring = keyring_document(USER_ID)
    plaintext = keyring_bytes(keyring)
    payload = seal_vault(USER_ID, VAULT_VERSION, plaintext)
    other_key = RECOVERY_KEY[:-1] + bytes([RECOVERY_KEY[-1] ^ 0x01])
    blob = bytearray(from_b64url(payload["blob"]))
    blob[0] ^= 0x01
    wrapped = bytearray(from_b64url(payload["wrappedVdk"]))
    wrapped[-1] ^= 0x80
    display = crockford(RECOVERY_KEY)

    def sealed(document: dict) -> dict:
        return seal_vault(USER_ID, VAULT_VERSION, keyring_bytes(document))

    if rejecting_layer(USER_ID, RECOVERY_KEY, payload) != "keyring":
        raise SystemExit("gen_vectors.py : le coffre de référence ne s'ouvre pas")
    document = {
        "format": "seal-vault-v1",
        "subject": "Coffre de clés : PROTOCOL.md, section 5 (KEY-30 à KEY-33, QA-02, ADR 0027)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "recoveryKey": {
            "bytes": b64url(RECOVERY_KEY),
            "groups": [display[index : index + 4] for index in range(0, len(display), 4)],
        },
        "userId": USER_ID,
        "vdk": b64url(VDK),
        "kekInfo": b64url(kek_info(USER_ID)),
        "kekAad": b64url(kek_aad(USER_ID)),
        "vaultAad": b64url(vault_aad(USER_ID, VAULT_VERSION)),
        "kek": b64url(kek(RECOVERY_KEY, VAULT_SALT, USER_ID)),
        "keyring": keyring,
        "keyringBytes": b64url(plaintext),
        "publicKeys": {
            "ik": b64url(public_key(IK_SEED)),
            "ek": b64url(raw_public(lib.x25519.X25519PrivateKey.from_private_bytes(EK_PRIVATE))),
        },
        "payload": payload,
        "nextVersion": next_version(keyring),
        "forgeries": [
            vault_forgery("une autre clé de récupération (un bit)", payload, "key", recovery_key=other_key),
            vault_forgery("le coffre ouvert pour un autre compte", payload, "key", user_id=VICTIM_ID),
            vault_forgery(
                "une version réétiquetée (vaultVersion changée sans rechiffrer)",
                dict(payload, vaultVersion=VAULT_VERSION + 1),
                "blob",
            ),
            vault_forgery("un octet du blob modifié", dict(payload, blob=b64url(bytes(blob))), "blob"),
            vault_forgery("un bit de la VDK enveloppée inversé", dict(payload, wrappedVdk=b64url(bytes(wrapped))), "key"),
            vault_forgery(
                "un trousseau d'un autre compte, chiffré pour celui-ci", sealed(keyring_document(VICTIM_ID)), "keyring"
            ),
            vault_forgery("un trousseau avec un champ inconnu", sealed(keyring_document(USER_ID, {"extra": True})), "keyring"),
            vault_forgery("un trousseau d'une autre version de format", sealed(keyring_document(USER_ID, {"v": 3})), "keyring"),
            vault_forgery(
                "un trousseau dont l'ekId fait 15 octets",
                sealed(keyring_document(USER_ID, subkey_extra={"ekId": b64url(VAULT_EK_ID[:15])})),
                "keyring",
            ),
            vault_forgery(
                "un trousseau dont la sous-clé a un autre KEM",
                sealed(keyring_document(USER_ID, subkey_extra={"kem": "X-WING"})),
                "keyring",
            ),
            vault_forgery("un trousseau sans sous-clé", sealed(keyring_document(USER_ID, {"eks": []})), "keyring"),
        ],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Vecteurs officiels de HKDF-SHA256 et de X25519 (QA-01, ADR 0027, point 11), recopiés des RFC puis recalculés par
# `cryptography` : une valeur mal recopiée fait échouer la génération.
# ---------------------------------------------------------------------------------------------

# RFC 5869, annexe A, cas 1 à 3 (SHA-256) : nom, IKM, sel, info, longueur L, OKM.
HKDF_TESTS = [
    (
        "RFC 5869, A.1 : cas de base",
        "0b" * 22,
        "000102030405060708090a0b0c",
        "f0f1f2f3f4f5f6f7f8f9",
        42,
        "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
    ),
    (
        "RFC 5869, A.2 : entrées et sortie plus longues",
        bytes(range(0x00, 0x50)).hex(),
        bytes(range(0x60, 0xB0)).hex(),
        bytes(range(0xB0, 0x100)).hex(),
        82,
        "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c"
        "59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71"
        "cc30c58179ec3e87c14c01d5c1f3434f1d87",
    ),
    (
        "RFC 5869, A.3 : sel et info vides",
        "0b" * 22,
        "",
        "",
        42,
        "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8",
    ),
]

# RFC 7748, section 6.1 : clés privées et publiques d'Alice et de Bob, et leur secret partagé K.
X25519_ALICE_PRIVATE = "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a"
X25519_ALICE_PUBLIC = "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a"
X25519_BOB_PRIVATE = "5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb"
X25519_BOB_PUBLIC = "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f"
X25519_SHARED = "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742"


def build_hkdf() -> str:
    lib = crypto_lib()
    tests = []
    for name, ikm, salt, info, length, okm in HKDF_TESTS:
        # Un sel vide vaut un sel de 32 octets nuls (RFC 5869, 2.2) ; cryptography le veut explicite (None).
        derived = lib.HKDF(
            algorithm=lib.hashes.SHA256(), length=length, salt=bytes.fromhex(salt) or None, info=bytes.fromhex(info)
        ).derive(bytes.fromhex(ikm))
        if derived.hex() != okm:
            raise AssertionError(f"cryptography ne reproduit pas la RFC 5869, {name}")
        tests.append({"name": name, "ikm": ikm, "salt": salt, "info": info, "length": length, "okm": okm})
    document = {
        "format": "seal-hkdf-rfc5869-v1",
        "subject": "Vecteurs officiels de HKDF-SHA256 : RFC 5869, annexe A, cas 1 à 3 (QA-01), en hexadécimal",
        "generator": "src/protocol/tools/gen_vectors.py",
        "tests": tests,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# RFC 6238, annexe B, lignes SHA1 : secret ASCII « 12345678901234567890 » (20 octets), pas de 30 s, T0 = 0, 8 chiffres.
TOTP_SECRET_ASCII = "12345678901234567890"
TOTP_TESTS = [
    (59, "94287082"),
    (1111111109, "07081804"),
    (1111111111, "14050471"),
    (1234567890, "89005924"),
    (2000000000, "69279037"),
    (20000000000, "65353130"),
]


def totp_sha1(secret: bytes, step: int, digits: int) -> str:
    # RFC 4226, 5.3 (troncature dynamique), sur le compteur de RFC 6238 ; hmac de la bibliothèque standard.
    import hmac

    mac = hmac.new(secret, step.to_bytes(8, "big"), "sha1").digest()
    offset = mac[-1] & 0x0F
    binary = int.from_bytes(mac[offset : offset + 4], "big") & 0x7FFFFFFF
    return str(binary % 10**digits).zfill(digits)


def build_totp() -> str:
    secret = TOTP_SECRET_ASCII.encode("ascii")
    tests = []
    for unix_seconds, code in TOTP_TESTS:
        step = unix_seconds // 30
        if totp_sha1(secret, step, 8) != code:
            raise AssertionError(f"le calcul ne reproduit pas la RFC 6238 pour T = {unix_seconds}")
        tests.append({"unixSeconds": unix_seconds, "step": step, "digits": 8, "code": code})
    document = {
        "format": "seal-totp-rfc6238-v1",
        "subject": "Vecteurs officiels du TOTP HMAC-SHA1 : RFC 6238, annexe B (QA-01, AUTH-40, ADR 0055)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "secret": secret.hex(),
        "period": 30,
        "tests": tests,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


def build_x25519() -> str:
    x25519 = crypto_lib().x25519
    alice = x25519.X25519PrivateKey.from_private_bytes(bytes.fromhex(X25519_ALICE_PRIVATE))
    bob = x25519.X25519PrivateKey.from_private_bytes(bytes.fromhex(X25519_BOB_PRIVATE))
    if (
        raw_public(alice).hex() != X25519_ALICE_PUBLIC
        or raw_public(bob).hex() != X25519_BOB_PUBLIC
        or alice.exchange(bob.public_key()).hex() != X25519_SHARED
        or bob.exchange(alice.public_key()).hex() != X25519_SHARED
    ):
        raise AssertionError("cryptography ne reproduit pas la RFC 7748, section 6.1")
    document = {
        "format": "seal-x25519-rfc7748-v1",
        "subject": "Vecteurs officiels de X25519 : RFC 7748, section 6.1 (QA-01), en hexadécimal",
        "generator": "src/protocol/tools/gen_vectors.py",
        "alice": {"privateKey": X25519_ALICE_PRIVATE, "publicKey": X25519_ALICE_PUBLIC},
        "bob": {"privateKey": X25519_BOB_PRIVATE, "publicKey": X25519_BOB_PUBLIC},
        "sharedSecret": X25519_SHARED,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Messages (PROTOCOL.md, section 6 ; CDC 7 ; QA-02 à QA-04, ADR 0030). Le CDC encapsule la CEK avec aad = AAD, et
# l'API HPKE de `cryptography` ne prend pas d'AAD : le mode base de la RFC 9180 est composé ici avec ses primitives
# (X25519, HKDF, AES-GCM), comme le coffre (ADR 0030, point 2). Il est vérifié contre le vecteur A.1.1 de la
# RFC 9180, puis contre cryptography.hpke avec une AAD vide ; @hpke/core ouvre ensuite ses encapsulations.
# ---------------------------------------------------------------------------------------------

HPKE_KEM_ID = 0x0020  # DHKEM(X25519, HKDF-SHA256)
HPKE_KDF_ID = 0x0001  # HKDF-SHA256
HPKE_AES_128_GCM = 0x0001
HPKE_AES_256_GCM = 0x0002
HPKE_KEM_SUITE = b"KEM" + HPKE_KEM_ID.to_bytes(2, "big")

# RFC 9180, annexe A.1.1 : DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-128-GCM, mode base, première encryption.
RFC9180_A11 = {
    "info": "4f6465206f6e2061204772656369616e2055726e",
    "ikmE": "7268600d403fce431561aef583ee1613527cff655c1343f29812e66706df3234",
    "pkEm": "37fda3567bdbd628e88668c3c8d7e97d1d1253b6d4ea6d44c150f741f1bf4431",
    "skEm": "52c4a758a802cd8b936eceea314432798d5baf2d7e9235dc084ab1b9cfa2f736",
    "ikmR": "6db9df30aa07dd42ee5e8181afdb977e538f5e1fec8a06223f33f7013e525037",
    "pkRm": "3948cfe0ad1ddb695d780e59077195da6c56506b027329794ab02bca80815c4d",
    "skRm": "4612c550263fc8ad58375df3f557aac531d26850903e55a9f23f21d8534e8ac8",
    "shared_secret": "fe0e18c9f024ce43799ae393c7e8fe8fce9d218875e8227b0187c04e7d2ea1fc",
    "key_schedule_context": "00725611c9d98c07c03f60095cd32d400d8347d45ed67097bbad50fc56da742d07cb6cffde367bb0565ba28bb02c90744a20f5ef37f30523526106f637abb05449",
    "secret": "12fff91991e93b48de37e7daddb52981084bd8aa64289c3788471d9a9712f397",
    "key": "4531685d41d65f03dc48f6b8302c05b0",
    "base_nonce": "56d890e5accaaf011cff4b7d",
    "pt": "4265617574792069732074727574682c20747275746820626561757479",
    "aad": "436f756e742d30",
    "ct": "f938558b5d72f1a23810b4be2ab4f84331acc02fc97babc53a52ae8218a355a96d8770ac83d07bea87e13c512a",
}


def hpke_suite_id(aead_id: int) -> bytes:
    return b"HPKE" + HPKE_KEM_ID.to_bytes(2, "big") + HPKE_KDF_ID.to_bytes(2, "big") + aead_id.to_bytes(2, "big")


def hkdf_extract(salt: bytes, ikm: bytes) -> bytes:
    """RFC 5869 : un sel vide vaut 32 octets nuls, que HMAC complète de même."""
    return crypto_lib().HKDF.extract(crypto_lib().hashes.SHA256(), salt, ikm)


def hkdf_expand(prk: bytes, info: bytes, length: int) -> bytes:
    return crypto_lib().HKDFExpand(crypto_lib().hashes.SHA256(), length, info).derive(prk)


def labeled_extract(suite_id: bytes, salt: bytes, label: bytes, ikm: bytes) -> bytes:
    return hkdf_extract(salt, b"HPKE-v1" + suite_id + label + ikm)


def labeled_expand(suite_id: bytes, prk: bytes, label: bytes, info: bytes, length: int) -> bytes:
    return hkdf_expand(prk, length.to_bytes(2, "big") + b"HPKE-v1" + suite_id + label + info, length)


def x25519_public(private: bytes) -> bytes:
    return raw_public(crypto_lib().x25519.X25519PrivateKey.from_private_bytes(private))


def x25519_dh(private: bytes, public: bytes) -> bytes:
    x25519 = crypto_lib().x25519
    return x25519.X25519PrivateKey.from_private_bytes(private).exchange(x25519.X25519PublicKey.from_public_bytes(public))


def hpke_derive_key_pair(ikm: bytes) -> tuple[bytes, bytes]:
    """RFC 9180, 7.1.3 : DeriveKeyPair pour X25519."""
    dkp_prk = labeled_extract(HPKE_KEM_SUITE, b"", b"dkp_prk", ikm)
    private = labeled_expand(HPKE_KEM_SUITE, dkp_prk, b"sk", b"", 32)
    return private, x25519_public(private)


def hpke_shared_secret(dh: bytes, enc: bytes, recipient_public: bytes) -> bytes:
    eae_prk = labeled_extract(HPKE_KEM_SUITE, b"", b"eae_prk", dh)
    return labeled_expand(HPKE_KEM_SUITE, eae_prk, b"shared_secret", enc + recipient_public, 32)


def hpke_key_schedule(aead_id: int, shared_secret: bytes, info: bytes) -> SimpleNamespace:
    """RFC 9180, 5.1 : KeyScheduleS en mode base (psk et psk_id vides)."""
    suite = hpke_suite_id(aead_id)
    context = bytes([0]) + labeled_extract(suite, b"", b"psk_id_hash", b"") + labeled_extract(suite, b"", b"info_hash", info)
    secret = labeled_extract(suite, shared_secret, b"secret", b"")
    key_length = 16 if aead_id == HPKE_AES_128_GCM else 32
    return SimpleNamespace(
        context=context,
        secret=secret,
        key=labeled_expand(suite, secret, b"key", context, key_length),
        base_nonce=labeled_expand(suite, secret, b"base_nonce", context, 12),
    )


def hpke_seal(recipient_public: bytes, info: bytes, aad: bytes, plaintext: bytes, ikm_e: bytes,
              aead_id: int = HPKE_AES_256_GCM) -> SimpleNamespace:
    """SealBase : la clé éphémère dérive de ikm_e (DeriveKeyPair), pour des vecteurs stables."""
    private_e, enc = hpke_derive_key_pair(ikm_e)
    shared = hpke_shared_secret(x25519_dh(private_e, recipient_public), enc, recipient_public)
    schedule = hpke_key_schedule(aead_id, shared, info)
    ciphertext = crypto_lib().AESGCM(schedule.key).encrypt(schedule.base_nonce, plaintext, aad)
    return SimpleNamespace(enc=enc, ciphertext=ciphertext, shared=shared, schedule=schedule)


def hpke_open(recipient_private: bytes, enc: bytes, info: bytes, aad: bytes, ciphertext: bytes,
              aead_id: int = HPKE_AES_256_GCM) -> bytes:
    shared = hpke_shared_secret(x25519_dh(recipient_private, enc), enc, x25519_public(recipient_private))
    schedule = hpke_key_schedule(aead_id, shared, info)
    return crypto_lib().AESGCM(schedule.key).decrypt(schedule.base_nonce, ciphertext, aad)


def check_hpke() -> None:
    """L'HPKE composé ici reproduit la RFC 9180 (A.1.1), puis s'entend avec cryptography.hpke (AAD vide)."""
    v = {name: bytes.fromhex(value) for name, value in RFC9180_A11.items()}
    if hpke_derive_key_pair(v["ikmE"]) != (v["skEm"], v["pkEm"]) or hpke_derive_key_pair(v["ikmR"]) != (
        v["skRm"], v["pkRm"]
    ):
        raise SystemExit("gen_vectors.py : DeriveKeyPair ne reproduit pas la RFC 9180, A.1.1")
    sealed = hpke_seal(v["pkRm"], v["info"], v["aad"], v["pt"], v["ikmE"], HPKE_AES_128_GCM)
    reproduced = (
        sealed.enc == v["pkEm"]
        and sealed.shared == v["shared_secret"]
        and sealed.schedule.context == v["key_schedule_context"]
        and sealed.schedule.secret == v["secret"]
        and sealed.schedule.key == v["key"]
        and sealed.schedule.base_nonce == v["base_nonce"]
        and sealed.ciphertext == v["ct"]
        and hpke_open(v["skRm"], sealed.enc, v["info"], v["aad"], sealed.ciphertext, HPKE_AES_128_GCM) == v["pt"]
    )
    if not reproduced:
        raise SystemExit("gen_vectors.py : l'HPKE composé ne reproduit pas la RFC 9180, A.1.1")
    try:
        from cryptography.hazmat.primitives import hpke
    except ImportError as error:
        raise SystemExit(
            "gen_vectors.py : cryptography.hpke manque (cryptography 50.0.2) ; lancez "
            "python3 -m pip install --require-hashes -r tools/requirements.txt"
        ) from error
    x25519 = crypto_lib().x25519
    suite = hpke.Suite(hpke.KEM.X25519, hpke.KDF.HKDF_SHA256, hpke.AEAD.AES_256_GCM)
    recipient = x25519.X25519PrivateKey.from_private_bytes(v["skRm"])
    theirs = suite.encrypt(v["pt"], recipient.public_key(), info=v["info"])
    ours = hpke_seal(v["pkRm"], v["info"], b"", v["pt"], v["ikmE"])
    from cryptography.exceptions import InvalidTag

    try:
        agree = (
            hpke_open(v["skRm"], theirs[:32], v["info"], b"", theirs[32:]) == v["pt"]
            and suite.decrypt(ours.enc + ours.ciphertext, recipient, info=v["info"]) == v["pt"]
        )
    except InvalidTag:
        agree = False
    if not agree:
        raise SystemExit("gen_vectors.py : l'HPKE composé ne s'entend pas avec cryptography.hpke")


MESSAGE_SUITE = SUITE
U64_FIELDS = ("sentAt", "senderSeq", "groupSeq")
MESSAGE_VERSION = 1
MESSAGE_CONVERSATION_ID = "0192f7a1-ffff-7000-8000-00000000c0c0"
OTHER_CONVERSATION_ID = "0192f7a1-ffff-7000-8000-00000000c0c1"
SENT_AT = NOT_BEFORE + 60_000
MESSAGE_SALT = bytes(range(0x50, 0x60))
MESSAGE_CEK = bytes(range(0x60, 0x80))
MESSAGE_NONCE = bytes(range(0x80, 0x8C))
MESSAGE_BODY = "Rendez-vous à l’UQAC demain, 9 h 30 \U0001F9AD"
BOB_EK_ID = bytes(range(0xC0, 0xD0))
# EK propre à Bob : aucune clé privée n'est partagée avec le trousseau de vault.json.
BOB_EK_PRIVATE, _ = hpke_derive_key_pair(sha256(b"SEAL vecteurs, EK de Bob"))
RECEIVED_AT = SENT_AT + 1_500  # serverReceivedAt du message (CDC 7.7, étape 6)


def uuid_text(value: bytes) -> str:
    """Forme 8-4-4-4-12 en minuscules de 16 octets : la réciproque de uuid()."""
    hexa = value.hex()
    return f"{hexa[0:8]}-{hexa[8:12]}-{hexa[12:16]}-{hexa[16:20]}-{hexa[20:32]}"


def with_uuid_bits(value: str, version: int, variant: int) -> str:
    """L'UUID `value`, sa version (4 bits) et sa variante (2 bits) remplacées, le reste intact."""
    data = bytearray(uuid(value))
    data[6] = (version << 4) | (data[6] & 0x0F)
    data[8] = (variant << 6) | (data[8] & 0x3F)
    return uuid_text(bytes(data))


def uuid_v7(millis: int, random: bytes) -> str:
    """UUIDv7 (RFC 9562) : 48 bits de millisecondes, version 7, variante 10, 74 bits pris dans `random`."""
    return with_uuid_bits(uuid_text(millis.to_bytes(6, "big") + random[:10]), 7, 0b10)


MESSAGE_ID_V7 = uuid_v7(SENT_AT, bytes(range(0xD0, 0xDA)))


def ikm_for(label: str) -> bytes:
    """Matériau de la clé éphémère d'une encapsulation : fixe, propre à chaque encapsulation des vecteurs."""
    return sha256(("SEAL vecteurs, clé éphémère : " + label).encode("utf-8"))


def message_header(conversation_id: str = MESSAGE_CONVERSATION_ID) -> dict:
    return {
        "v": MESSAGE_VERSION,
        "suite": MESSAGE_SUITE,
        "messageId": MESSAGE_ID_V7,
        "conversationId": conversation_id,
        "senderId": USER_ID,
        "senderCertSerial": SERIAL,  # certificat de identity.json
    }


def signed_payload_fields(**changes) -> dict:
    fields = dict(
        message_header(),
        conversationType=1,
        sentAt=SENT_AT,
        senderSeq=1,
        groupSeq=0,
        salt=MESSAGE_SALT,
        recipientIds=sorted([USER_ID, VICTIM_ID], key=uuid),
        contentType="text/plain",
        body=MESSAGE_BODY,
    )
    fields.update(changes)
    return fields


def signed_payload_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-msg-v1",
        U8(f["v"]),
        TEXT(f["suite"]),
        UUID(f["messageId"]),
        UUID(f["conversationId"]),
        U8(f["conversationType"]),
        UUID(f["senderId"]),
        BYTES(f["senderCertSerial"]),
        U64(f["sentAt"]),
        U64(f["senderSeq"]),
        U64(f["groupSeq"]),
        BYTES(f["salt"]),
        LIST(*[UUID(recipient) for recipient in f["recipientIds"]]),
        TEXT(f["contentType"]),
        TEXT(f["body"]),
    )


def message_aad(h: dict) -> bytes:
    return encode(
        STRUCT(
            "SEAL-aad-v1",
            U8(h["v"]),
            TEXT(h["suite"]),
            UUID(h["messageId"]),
            UUID(h["conversationId"]),
            UUID(h["senderId"]),
            BYTES(h["senderCertSerial"]),
        )
    )


def wrap_info(h: dict, recipient_id: str, ek_id: bytes) -> bytes:
    return encode(
        STRUCT(
            "SEAL-wrap-v1",
            TEXT(h["suite"]),
            UUID(h["messageId"]),
            UUID(h["conversationId"]),
            UUID(recipient_id),
            BYTES(ek_id),
        )
    )


# Destinataires des vecteurs : l'émetteur (EK d'Alice, sous-clé du coffre de vault.json) et Bob (EK de Bob).
MESSAGE_RECIPIENTS = {
    USER_ID: (VAULT_EK_ID, EK_PRIVATE),
    VICTIM_ID: (BOB_EK_ID, BOB_EK_PRIVATE),
}


def seal_message(header: dict, signed_payload: bytes, signature: bytes, recipients: list[str], label: str,
                 padding: bytes = b"", cek: bytes | None = None, nonce: bytes | None = None,
                 plaintext: bytes | None = None) -> dict:
    """
    CDC 7.5, étapes 5 à 7 : Plaintext chiffré par la CEK sous l'AAD, CEK encapsulée pour chaque destinataire. Sauf
    mention contraire, la CEK et le nonce dérivent de `label` : aucun couple ne chiffre deux textes (CDC 7.1).
    """
    cek = cek if cek is not None else sha256(("SEAL vecteurs, CEK : " + label).encode("utf-8"))
    nonce = nonce if nonce is not None else sha256(("SEAL vecteurs, nonce : " + label).encode("utf-8"))[:12]
    if plaintext is None:
        plaintext = raw_bytes(signed_payload) + raw_bytes(signature) + raw_bytes(padding)
    aad = message_aad(header)
    ciphertext = crypto_lib().AESGCM(cek).encrypt(nonce, plaintext, aad)
    wraps = []
    for recipient_id in sorted(recipients, key=uuid):
        ek_id, ek_private = MESSAGE_RECIPIENTS[recipient_id]
        info = wrap_info(header, recipient_id, ek_id)
        ikm = ikm_for(f"{label}, {recipient_id}")
        sealed = hpke_seal(x25519_public(ek_private), info, aad, cek, ikm)
        try:
            reopened = hpke_open(ek_private, sealed.enc, info, aad, sealed.ciphertext)
        except crypto_lib().InvalidTag:
            reopened = None
        if reopened != cek:
            raise SystemExit("gen_vectors.py : une encapsulation des vecteurs ne s'ouvre pas")
        wraps.append(
            {
                "recipientId": recipient_id,
                "ekId": b64url(ek_id),
                "enc": b64url(sealed.enc),
                "wrappedCek": b64url(sealed.ciphertext),
                "ikmE": b64url(ikm),
                "info": b64url(info),
            }
        )
    envelope = {
        "v": header["v"],
        "suite": header["suite"],
        "messageId": header["messageId"],
        "conversationId": header["conversationId"],
        "senderId": header["senderId"],
        "senderCertSerial": b64url(header["senderCertSerial"]),
        "nonce": b64url(nonce),
        "ciphertext": b64url(ciphertext),
        "wraps": [{key: wrap[key] for key in ("recipientId", "ekId", "enc", "wrappedCek")} for wrap in wraps],
    }
    return {"plaintext": plaintext, "aad": aad, "ciphertext": ciphertext, "wraps": wraps, "envelope": envelope}


def sender_certificate() -> dict:
    """Certificat de l'émetteur, celui de identity.json, tel que le sert le serveur."""
    return dict(certificate_fields(), signature=b64url(sign(CA_SEED, encode(certificate_struct(certificate_fields())))))


# Ouverture d'une enveloppe (PROTOCOL.md 6.5, ADR 0030, point 4) : troisième implémentation des étapes 1 et 3 à 8, à
# côté de TypeScript. Le générateur ne publie une falsification que si elle rend le statut qu'il annonce.

B64URL_ALPHABET = re.compile(r"^[A-Za-z0-9_-]*$")
LOWERCASE_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ENVELOPE_KEYS = {"v", "suite", "messageId", "conversationId", "senderId", "senderCertSerial", "nonce", "ciphertext", "wraps"}
WRAP_KEYS = {"recipientId", "ekId", "enc", "wrappedCek"}
MAX_CIPHERTEXT_BYTES = 24 * 1024  # MSG-21 : chiffré de 24 Kio au plus (ADR 0030, point 7)


class Refused(Exception):
    def __init__(self, status: str) -> None:
        super().__init__(status)
        self.status = status


class Reader:
    """Relecture canonique stricte (PROTOCOL.md, section 2), symétrique de canonicalReader.ts."""

    def __init__(self, data: bytes) -> None:
        self.data, self.offset = data, 0

    def take(self, length: int) -> bytes:
        if length > len(self.data) - self.offset:
            raise Rejected("structure tronquée")
        start, self.offset = self.offset, self.offset + length
        return self.data[start:self.offset]

    def u8(self) -> int:
        return self.take(1)[0]

    def u32(self) -> int:
        return binary.unpack(">I", self.take(4))[0]

    def safe_u64(self) -> int:
        value = binary.unpack(">Q", self.take(8))[0]
        if value > 2**53 - 1:
            raise Rejected("u64 au-delà de 2^53 - 1")
        return value

    def bytes(self) -> bytes:
        return self.take(self.u32())

    def text(self) -> str:
        # strict ; un BOM reste U+FEFF, comme en Java et en TypeScript
        value = known_characters(self.bytes().decode("utf-8"))
        if unicodedata.normalize("NFC", value) != value:
            raise Rejected("texte hors de la forme NFC")
        return value

    def uuid(self) -> str:
        return uuid_text(self.take(16))

    def list(self, element) -> list:
        count = self.u32()
        if count > len(self.data) - self.offset:
            raise Rejected("liste plus longue que les octets restants")
        return [element() for _ in range(count)]

    def end(self) -> None:
        if self.offset != len(self.data):
            raise Rejected("octets en trop")


def strict_b64url(value: object, length: int | None = None) -> bytes:
    if not isinstance(value, str) or not B64URL_ALPHABET.fullmatch(value) or len(value) % 4 == 1:
        raise Rejected("base64url hors de l'alphabet")
    data = from_b64url(value)
    if b64url(data) != value or (length is not None and len(data) != length):
        raise Rejected("base64url non canonique ou de mauvaise taille")
    return data


def decode_signed_payload(data: bytes) -> dict:
    """CDC 7.7, étape 5 : relecture stricte de SignedPayload ; tout écart lève Rejected."""
    reader = Reader(data)
    if reader.text() != "SEAL-msg-v1":
        raise Rejected("étiquette")
    f = {
        "v": reader.u8(),
        "suite": reader.text(),
        "messageId": reader.uuid(),
        "conversationId": reader.uuid(),
        "conversationType": reader.u8(),
        "senderId": reader.uuid(),
        "senderCertSerial": reader.bytes(),
        "sentAt": reader.safe_u64(),
        "senderSeq": reader.safe_u64(),
        "groupSeq": reader.safe_u64(),
        "salt": reader.bytes(),
    }
    f["recipientIds"] = reader.list(reader.uuid)
    f["contentType"] = reader.text()
    f["body"] = reader.text()
    reader.end()
    recipients = f["recipientIds"]
    if (
        f["v"] != MESSAGE_VERSION
        or f["suite"] != MESSAGE_SUITE
        or f["conversationType"] not in (1, 2)
        or len(f["senderCertSerial"]) != 16
        or len(f["salt"]) != 16
        or f["contentType"] != "text/plain"
        or len(f["body"]) > 4000  # points de code (ADR 0030, point 6)
        or not 1 <= len(recipients) <= 50
        or any(uuid(a) >= uuid(b) for a, b in zip(recipients, recipients[1:]))
    ):
        raise Rejected("SignedPayload hors du format")
    # PROTOCOL.md 6.2 : UUIDv7 daté de sentAt, senderSeq dès 1, groupSeq nul en direct, émetteur destinataire.
    message_id = uuid(f["messageId"])
    if (
        message_id[6] >> 4 != 7
        or message_id[8] >> 6 != 0b10
        or int.from_bytes(message_id[:6], "big") != f["sentAt"]
        or f["senderSeq"] < 1
        or (f["conversationType"] == 1 and f["groupSeq"] != 0)
        or f["senderId"] not in recipients
    ):
        raise Rejected("invariants de PROTOCOL.md 6.2")
    return f


def envelope_hash(envelope: dict) -> bytes:
    """CDC 9, ADR 0046 (point 2) : empreinte de l'enveloppe visible, encapsulations triées par recipientId."""
    # L'encodeur de référence (encode) produit les octets, comme pour toute structure hachée ou signée.
    wraps = sorted(envelope["wraps"], key=lambda wrap: uuid(wrap["recipientId"]))
    return sha256(
        encode(
            STRUCT(
                "SEAL-env-v1",
                U8(envelope["v"]),
                TEXT(envelope["suite"]),
                UUID(envelope["messageId"]),
                UUID(envelope["conversationId"]),
                UUID(envelope["senderId"]),
                BYTES(from_b64url(envelope["senderCertSerial"])),
                BYTES(from_b64url(envelope["nonce"])),
                BYTES(from_b64url(envelope["ciphertext"])),
                LIST(
                    *[
                        CONCAT(
                            UUID(wrap["recipientId"]),
                            BYTES(from_b64url(wrap["ekId"])),
                            BYTES(from_b64url(wrap["enc"])),
                            BYTES(from_b64url(wrap["wrappedCek"])),
                        )
                        for wrap in wraps
                    ]
                ),
            )
        )
    )


def sorting_vector(envelope: dict) -> dict:
    """Deux destinataires de part et d'autre de 0x80 au premier octet, donnés dans l'ordre inverse du tri."""
    template = envelope["wraps"][0]
    wraps = [
        {**template, "recipientId": "80000000-0000-7000-8000-000000000000"},
        {**template, "recipientId": "7fffffff-ffff-7fff-bfff-ffffffffffff"},
    ]
    sorted_envelope = {**envelope, "wraps": wraps}
    return {"envelope": sorted_envelope, "envelopeHash": b64url(envelope_hash(sorted_envelope))}


def decode_envelope(envelope: object) -> dict:
    """
    CDC 7.7, étape 1 : objet strict, UUID en minuscules, base64url canonique, tailles, version, suite et MSG-21
    (chiffré de 24 576 octets au plus, 50 encapsulations au plus, une par destinataire).
    """
    if not isinstance(envelope, dict) or set(envelope) != ENVELOPE_KEYS:
        raise Rejected("enveloppe hors du schéma")
    # Sémantique de JSON : 1, 1.0 et 1e0 sont le même nombre, comme après JSON.parse ; un booléen n'en est pas un.
    version = envelope["v"]
    if isinstance(version, bool) or not isinstance(version, (int, float)) or version != MESSAGE_VERSION:
        raise Rejected("version")
    if envelope["suite"] != MESSAGE_SUITE:
        raise Rejected("version ou suite")

    def lowercase(value: object) -> str:
        if not isinstance(value, str) or not LOWERCASE_UUID.fullmatch(value):
            raise Rejected("UUID hors de la forme canonique en minuscules")
        return value

    header = {
        "v": MESSAGE_VERSION,
        "suite": MESSAGE_SUITE,
        "messageId": lowercase(envelope["messageId"]),
        "conversationId": lowercase(envelope["conversationId"]),
        "senderId": lowercase(envelope["senderId"]),
        "senderCertSerial": strict_b64url(envelope["senderCertSerial"], 16),
    }
    ciphertext = strict_b64url(envelope["ciphertext"])
    wraps = envelope["wraps"]
    if not 16 <= len(ciphertext) <= MAX_CIPHERTEXT_BYTES or not isinstance(wraps, list) or len(wraps) > 50:
        raise Rejected("MSG-21 : taille du chiffré ou nombre d'encapsulations")
    if any(not isinstance(wrap, dict) or set(wrap) != WRAP_KEYS for wrap in wraps):
        raise Rejected("encapsulation hors du schéma")
    decoded = [
        {
            "recipientId": lowercase(wrap["recipientId"]),
            "ekId": strict_b64url(wrap["ekId"], 16),
            "enc": strict_b64url(wrap["enc"], 32),
            "wrappedCek": strict_b64url(wrap["wrappedCek"], 48),
        }
        for wrap in wraps
    ]
    if len({wrap["recipientId"] for wrap in decoded}) != len(decoded):
        raise Rejected("MSG-21 : une encapsulation par destinataire")
    return {"header": header, "nonce": strict_b64url(envelope["nonce"], 12), "ciphertext": ciphertext, "wraps": decoded}


FIELD_PRIME = 2**255 - 19
DECIMAL_U64 = re.compile(r"^(0|[1-9][0-9]*)$")


def ed25519_y(point: bytes) -> int:
    """y d'un point encodé : 32 octets petit-boutistes, sans le bit de signe de x (RFC 8032, 5.1.3)."""
    return int.from_bytes(point[:31] + bytes([point[31] & 0x7F]), "little")


SMALL_ORDER_Y = {ed25519_y(bytes.fromhex(point)) for point in SMALL_ORDER_POINTS}


def weak_or_non_canonical(point: bytes) -> bool:
    """ADR 0025, point 14 : point d'ordre faible ou encodage non canonique, comme isWeakOrNonCanonical (ed25519.ts)."""
    return len(point) < 32 or ed25519_y(point) >= FIELD_PRIME or ed25519_y(point) in SMALL_ORDER_Y


def verifies_strictly(public: bytes, message: bytes, signature: bytes) -> bool:
    """PROTOCOL.md 4 : refuse une clé ou un R d'ordre faible, que la bibliothèque de référence accepterait."""
    return (
        len(public) == 32
        and len(signature) == 64
        and not weak_or_non_canonical(public)
        and not weak_or_non_canonical(signature[:32])
        and verifies(public, message, signature)
    )


def served_u64(value: object) -> int:
    """
    Une date du certificat servi : une chaîne décimale dans les vecteurs (PROTOCOL.md 2.5), un nombre entier de JSON
    dans l'API, comme le lit le client ; rien d'autre, ni chaîne hexadécimale, ni booléen, ni fraction.
    """
    if isinstance(value, str) and DECIMAL_U64.fullmatch(value):
        number = int(value)
    elif isinstance(value, (int, float)) and not isinstance(value, bool) and float(value).is_integer():
        number = int(value)
    else:
        raise Rejected("u64 hors d'une chaîne décimale ou d'un nombre entier")
    if not 0 <= number <= 2**53 - 1:
        raise Rejected("u64 au-delà d'un entier sûr")
    return number


def verified_certificate(served: dict, subject_id: str, at: int) -> dict:
    """CDC 7.7, étape 6 : signé par l'Autorité, pour `subject_id`, usage et validité à `at`, sans tolérance."""
    try:
        f = {key: value for key, value in served.items() if key != "signature"}
        serial = strict_b64url(f["serial"], 16)
        issuer_key_id = strict_b64url(f["issuerKeyId"], 8)
        strict_b64url(f["ikPublic"], 32)
        signature = strict_b64url(served["signature"], 64)
        not_before, not_after = served_u64(f["notBefore"]), served_u64(f["notAfter"])
        # Sémantique de JSON, comme pour la version : 3 et 3.0 sont le même nombre.
        if isinstance(f["usage"], bool) or not isinstance(f["usage"], (int, float)) or not float(f["usage"]).is_integer():
            raise Rejected("usage")
        f = dict(f, usage=int(f["usage"]), notBefore=not_before, notAfter=not_after)
        valid = (
            verifies_strictly(public_key(CA_SEED), encode(certificate_struct(f)), signature)
            and issuer_key_id == sha256(public_key(CA_SEED))[:8]
            and len(serial) == 16
            and f["subjectId"] == subject_id
            and f["usage"] == USAGE
            and not_after - not_before == CERTIFICATE_VALIDITY_DAYS * DAY_MS
            and not_before <= at < not_after
        )
    except (Rejected, KeyError, TypeError, ValueError, AttributeError) as error:
        raise Refused("signature_invalid") from error
    if not valid:
        raise Refused("signature_invalid")
    return f


def open_message(envelope: dict, reader_id: str, reader_keys: dict, served_certificate: dict, received_at: int) -> str:
    """CDC 7.7, étapes 1 et 3 à 8 (ADR 0030, point 4) : le statut de l'enveloppe pour `reader_id`."""
    from cryptography.exceptions import InvalidTag

    try:
        try:
            decoded = decode_envelope(envelope)
            aad = message_aad(decoded["header"])
        except (Rejected, KeyError, TypeError, ValueError, AttributeError) as error:
            raise Refused("integrity_failed") from error
        header = decoded["header"]
        wrap = next((wrap for wrap in decoded["wraps"] if wrap["recipientId"] == reader_id), None)
        ek_private = None if wrap is None else reader_keys.get(wrap["ekId"])
        if wrap is None or ek_private is None:
            raise Refused("undecryptable")
        try:
            cek = hpke_open(ek_private, wrap["enc"], wrap_info(header, reader_id, wrap["ekId"]), aad, wrap["wrappedCek"])
        except (InvalidTag, ValueError) as error:
            raise Refused("undecryptable") from error
        try:
            plaintext = crypto_lib().AESGCM(cek).decrypt(decoded["nonce"], decoded["ciphertext"], aad)
            parts = Reader(plaintext)
            signed_payload, signature = parts.bytes(), parts.bytes()
            parts.bytes()
            parts.end()
            fields = decode_signed_payload(signed_payload)
        except (InvalidTag, Rejected, UnicodeDecodeError) as error:
            raise Refused("integrity_failed") from error
        if any(fields[key] != header[key] for key in ("messageId", "conversationId", "senderId", "senderCertSerial")):
            raise Refused("integrity_failed")
        certificate = verified_certificate(served_certificate, header["senderId"], received_at)
        if from_b64url(certificate["serial"]) != header["senderCertSerial"]:
            raise Refused("signature_invalid")
        if not verifies_strictly(from_b64url(certificate["ikPublic"]), signed_payload, signature):
            raise Refused("signature_invalid")
        if reader_id not in fields["recipientIds"]:
            raise Refused("recipients_mismatch")
        return "verified"
    except Refused as refusal:
        return refusal.status


def opened_by(envelope: dict, reader_id: str, certificate: dict | None = None) -> str:
    """Le statut de l'enveloppe pour l'émetteur ou pour Bob, avec la sous-clé de chacun et le certificat donné."""
    ek_id, ek_private = MESSAGE_RECIPIENTS[reader_id]
    served = sender_certificate() if certificate is None else certificate
    return open_message(envelope, reader_id, {ek_id: ek_private}, served, RECEIVED_AT)


def flip(text_b64: str, index: int) -> str:
    """L'octet `index` inversé (tous ses bits)."""
    value = bytearray(from_b64url(text_b64))
    value[index] ^= 0xFF
    return b64url(bytes(value))


def message_forgery(name: str, envelope: dict, rejected_by: str, certificate: dict | None = None) -> dict:
    """Une falsification, et le certificat de l'émetteur que sert le serveur s'il diffère de celui des vecteurs."""
    status = opened_by(envelope, VICTIM_ID, certificate)
    if status != rejected_by:
        raise SystemExit(f"gen_vectors.py : la falsification « {name} » rend {status}, et non {rejected_by}")
    forged = {"name": name, "reader": VICTIM_ID, "envelope": envelope, "rejectedBy": rejected_by}
    return forged if certificate is None else dict(forged, senderCertificate=certificate)


def accepted_envelope(name: str, envelope: dict) -> dict:
    for reader_id in MESSAGE_RECIPIENTS:
        if (status := opened_by(envelope, reader_id)) != "verified":
            raise SystemExit(f"gen_vectors.py : l'enveloppe « {name} » rend {status} pour {reader_id}")
    return {"name": name, "reader": VICTIM_ID, "envelope": envelope}


def build_envelope() -> str:
    check_hpke()
    fields = signed_payload_fields()
    signed_payload = encode(signed_payload_struct(fields))
    signature = sign(IK_SEED, signed_payload)
    header = message_header()
    sealed = seal_message(header, signed_payload, signature, fields["recipientIds"], "message", cek=MESSAGE_CEK,
                          nonce=MESSAGE_NONCE)
    envelope = sealed["envelope"]
    bob_wrap = next(index for index, wrap in enumerate(envelope["wraps"]) if wrap["recipientId"] == VICTIM_ID)

    def with_wrap(**changes) -> dict:
        wraps = [dict(wrap) for wrap in envelope["wraps"]]
        wraps[bob_wrap].update(changes)
        return dict(envelope, wraps=wraps)

    def padded_to(ciphertext_bytes: int, label: str) -> dict:
        """Le message des vecteurs, rechiffré avec le padding qui donne un chiffré de `ciphertext_bytes` octets."""
        # Plaintext = bytes(SignedPayload) || bytes(signature) || bytes(padding), puis l'étiquette GCM de 16 octets.
        padding = ciphertext_bytes - (4 + len(signed_payload) + 4 + len(signature) + 4 + 16)
        return seal_message(header, signed_payload, signature, fields["recipientIds"], label, padding=bytes(padding))[
            "envelope"
        ]

    def signed_variant(label: str, **changes) -> dict:
        """Un SignedPayload modifié, signé par l'émetteur, chiffré pour Bob ; l'en-tête reprend son messageId."""
        variant = signed_payload_fields(**changes)
        payload = encode(signed_payload_struct(variant))
        return seal_message(dict(header, messageId=variant["messageId"]), payload, sign(IK_SEED, payload), [VICTIM_ID],
                            label)["envelope"]

    weak_ik = dict(certificate_fields(), ikPublic=b64url(bytes.fromhex(SMALL_ORDER_POINTS[0])))
    weak_certificate = dict(weak_ik, signature=b64url(sign(CA_SEED, encode(certificate_struct(weak_ik)))))
    # Signature universelle d'une clé neutre : R neutre, S nul ; l'équation de vérification tient pour tout message.
    universal = bytes.fromhex(SMALL_ORDER_POINTS[0]) + bytes(32)
    loose_serial = sender_certificate()
    # Bits de fin non nuls : le même numéro de série, dans un base64url non canonique.
    loose_serial["serial"] = loose_serial["serial"][:-1] + chr(ord(loose_serial["serial"][-1]) + 1)
    crowd = sorted([USER_ID, VICTIM_ID] + [f"0192f7a1-ffff-7000-8000-{index:012x}" for index in range(49)], key=uuid)
    unsorted = signed_payload_fields(recipientIds=list(reversed(fields["recipientIds"])))
    unsorted_payload = encode(signed_payload_struct(unsorted))
    absent_payload = encode(signed_payload_struct(signed_payload_fields(recipientIds=[USER_ID])))
    other_header = message_header(OTHER_CONVERSATION_ID)
    forgeries = [
        message_forgery("un octet du chiffré inversé", dict(envelope, ciphertext=flip(envelope["ciphertext"], 40)),
                        "integrity_failed"),
        message_forgery("un octet du nonce inversé", dict(envelope, nonce=flip(envelope["nonce"], 0)), "integrity_failed"),
        message_forgery("un octet de enc inversé", with_wrap(enc=flip(envelope["wraps"][bob_wrap]["enc"], 5)),
                        "undecryptable"),
        message_forgery(
            "un octet de la CEK encapsulée inversé",
            with_wrap(wrappedCek=flip(envelope["wraps"][bob_wrap]["wrappedCek"], 47)),
            "undecryptable",
        ),
        message_forgery("l'en-tête déplacé dans une autre conversation par le serveur",
                        dict(envelope, conversationId=OTHER_CONVERSATION_ID), "undecryptable"),
        message_forgery(
            "le message signé rechiffré par Bob dans une autre conversation (transfert subreptice)",
            seal_message(other_header, signed_payload, signature, [VICTIM_ID], "transfert")["envelope"],
            "integrity_failed",
        ),
        message_forgery(
            "le message signé rechiffré par Bob sous un autre messageId",
            seal_message(dict(header, messageId=uuid_v7(SENT_AT, bytes(range(0xF0, 0xFA)))), signed_payload, signature,
                         [VICTIM_ID], "autre messageId")["envelope"],
            "integrity_failed",
        ),
        message_forgery(
            "le message signé rechiffré par Bob, qui s'en annonce l'émetteur",
            seal_message(dict(header, senderId=VICTIM_ID), signed_payload, signature, [VICTIM_ID], "autre émetteur")[
                "envelope"
            ],
            "integrity_failed",
        ),
        message_forgery(
            "le message signé rechiffré sous un autre numéro de certificat",
            seal_message(dict(header, senderCertSerial=bytes(range(0x30, 0x40))), signed_payload, signature, [VICTIM_ID],
                         "autre certificat")["envelope"],
            "integrity_failed",
        ),
        message_forgery(
            "le message signé par une autre clé d'identité que celle du certificat",
            seal_message(header, signed_payload, sign(OTHER_SEED, signed_payload), [VICTIM_ID], "autre IK")["envelope"],
            "signature_invalid",
        ),
        message_forgery(
            "un octet de la signature inversé, puis rechiffré",
            seal_message(header, signed_payload, from_b64url(flip(b64url(signature), 10)), [VICTIM_ID], "signature")[
                "envelope"
            ],
            "signature_invalid",
        ),
        message_forgery(
            "Bob absent des destinataires signés, mais destinataire d'une encapsulation",
            seal_message(header, absent_payload, sign(IK_SEED, absent_payload), [VICTIM_ID], "absent")["envelope"],
            "recipients_mismatch",
        ),
        message_forgery("un champ inconnu dans l'enveloppe", dict(envelope, extra=""), "integrity_failed"),
        message_forgery("un champ inconnu dans l'encapsulation de Bob", with_wrap(extra=""), "integrity_failed"),
        message_forgery("le messageId en majuscules", dict(envelope, messageId=envelope["messageId"].upper()),
                        "integrity_failed"),
        message_forgery(
            "51 encapsulations pour 51 destinataires distincts (MSG-21)",
            dict(envelope, wraps=envelope["wraps"] + [
                dict(envelope["wraps"][1 - bob_wrap], recipientId=f"0192f7a1-ffff-7000-8000-{index:012x}")
                for index in range(49)
            ]),
            "integrity_failed",
        ),
        message_forgery("deux encapsulations pour Bob (MSG-21)",
                        dict(envelope, wraps=envelope["wraps"] + [envelope["wraps"][bob_wrap]]), "integrity_failed"),
        message_forgery("un chiffré de 24 577 octets, pourtant signé (MSG-21)",
                        padded_to(MAX_CIPHERTEXT_BYTES + 1, "24 577 octets"), "integrity_failed"),
        message_forgery("un messageId UUIDv4, pourtant signé",
                        signed_variant("UUIDv4", messageId="6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b"), "integrity_failed"),
        message_forgery("un messageId UUIDv7 daté d'une autre milliseconde que sentAt, pourtant signé",
                        signed_variant("autre instant", messageId=uuid_v7(SENT_AT - 1, bytes(range(0xD0, 0xDA)))),
                        "integrity_failed"),
        message_forgery("un messageId de version 8, daté de sentAt, pourtant signé",
                        signed_variant("version 8", messageId=with_uuid_bits(MESSAGE_ID_V7, 8, 0b10)), "integrity_failed"),
        message_forgery("un messageId de variante 11, daté de sentAt, pourtant signé",
                        signed_variant("variante 11", messageId=with_uuid_bits(MESSAGE_ID_V7, 7, 0b11)), "integrity_failed"),
        message_forgery("un senderSeq nul, pourtant signé", signed_variant("senderSeq nul", senderSeq=0),
                        "integrity_failed"),
        message_forgery("un groupSeq non nul en conversation directe, pourtant signé",
                        signed_variant("groupSeq en direct", groupSeq=1), "integrity_failed"),
        message_forgery("l'émetteur absent des destinataires signés",
                        signed_variant("émetteur absent", recipientIds=[VICTIM_ID]), "integrity_failed"),
        message_forgery("51 destinataires signés", signed_variant("51 destinataires", recipientIds=crowd),
                        "integrity_failed"),
        message_forgery(
            "un Plaintext sans son champ de padding, pourtant chiffré",
            seal_message(header, signed_payload, signature, [VICTIM_ID], "sans padding",
                         plaintext=raw_bytes(signed_payload) + raw_bytes(signature))["envelope"],
            "integrity_failed",
        ),
        message_forgery(
            "un octet après le champ de padding, pourtant chiffré",
            seal_message(header, signed_payload, signature, [VICTIM_ID], "octet après le padding",
                         plaintext=raw_bytes(signed_payload) + raw_bytes(signature) + raw_bytes(b"") + b"\x00")["envelope"],
            "integrity_failed",
        ),
        message_forgery(
            "une IK d'ordre faible, certifiée par l'Autorité, avec une signature universelle",
            seal_message(header, signed_payload, universal, [VICTIM_ID], "IK d'ordre faible")["envelope"],
            "signature_invalid",
            certificate=weak_certificate,
        ),
        message_forgery("un numéro de série non canonique en base64url dans le certificat servi", envelope,
                        "signature_invalid", certificate=loose_serial),
        message_forgery(
            "une liste de destinataires non triée, pourtant signée",
            seal_message(header, unsorted_payload, sign(IK_SEED, unsorted_payload), [VICTIM_ID], "non triée")["envelope"],
            "integrity_failed",
        ),
    ]
    accepted_envelope("message des vecteurs", envelope)
    padded = seal_message(header, signed_payload, signature, fields["recipientIds"], "padding", padding=bytes(7))[
        "envelope"
    ]
    document = {
        "format": "seal-envelope-v1",
        "subject": "Enveloppe d'un message : PROTOCOL.md, section 6 (CDC 7 ; KEY-20, QA-02 à QA-04, ADR 0030)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "suite": MESSAGE_SUITE,
        "sender": {
            "userId": USER_ID,
            "ikPublic": b64url(public_key(IK_SEED)),
            "certificate": sender_certificate(),
        },
        "recipients": [
            {
                "userId": recipient_id,
                "ekId": b64url(MESSAGE_RECIPIENTS[recipient_id][0]),
                "ekPrivate": b64url(MESSAGE_RECIPIENTS[recipient_id][1]),
                "ekPublic": b64url(x25519_public(MESSAGE_RECIPIENTS[recipient_id][1])),
            }
            for recipient_id in fields["recipientIds"]
        ],
        "message": {
            # u64 en chaîne décimale, comme dans canonical-encoding.json (ADR 0006, point 5 ; PROTOCOL.md, 2.5).
            "fields": {
                key: b64url(value) if isinstance(value, bytes) else str(value) if key in U64_FIELDS else value
                for key, value in fields.items()
            },
            "signedPayload": b64url(signed_payload),
            "signature": b64url(signature),
            "cek": b64url(MESSAGE_CEK),
            "nonce": b64url(MESSAGE_NONCE),
            "plaintext": b64url(sealed["plaintext"]),
            "aad": b64url(sealed["aad"]),
            "ciphertext": b64url(sealed["ciphertext"]),
            "wraps": sealed["wraps"],
        },
        # serverReceivedAt du message, en chaîne décimale comme tout u64 (PROTOCOL.md, 2.5).
        "receivedAt": str(RECEIVED_AT),
        "envelope": envelope,
        # CDC 9, ADR 0046 (point 2) : SHA-256 de struct("SEAL-env-v1", …), que le serveur stocke avec le message.
        "envelopeHash": b64url(envelope_hash(envelope)),
        # Tri des encapsulations par ordre des octets, non signé : 0x80… vient après 0x7f… (CDC 9). Enveloppe visible
        # seulement, qui ne s'ouvre pas : elle ne sert qu'à l'empreinte.
        "envelopeHashSorting": sorting_vector(envelope),
        "accepted": [
            accepted_envelope("padding de 7 octets, ignoré (ADR 0030, point 7)", padded),
            accepted_envelope("chiffré de 24 576 octets exactement (MSG-21)", padded_to(MAX_CIPHERTEXT_BYTES, "24 576 octets")),
        ],
        "forgeries": forgeries,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Non-répudiation (CDC 9, KEY-13 ; PROTOCOL.md sections 8 à 10 ; ADR 0049) : jeton d'horodatage signé par l'Autorité,
# liste de révocation signée et accusé signé par le destinataire. Le message est celui de envelope.json.
# ---------------------------------------------------------------------------------------------

RECIPIENT_SERIAL = bytes(range(0x30, 0x40))  # certificat de Bob, signataire « other »
REVOKED_SERIAL = bytes(range(0xE0, 0xF0))
SERVER_SEQ = 42
HOUR_MS = 3_600_000  # KEY-13 : une CRL vaut une heure
RECEIPT_KINDS = {"DELIVERED": 1, "READ": 2}
REASON_SUPERSEDED = 4  # X.509, CRLReason superseded (KEY-12, KEY-34)
REASON_CESSATION = 5  # X.509, CRLReason cessationOfOperation (suppression du compte, ACC-07)


def timestamp_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-tsa-v1",
        UUID(f["messageId"]),
        UUID(f["conversationId"]),
        UUID(f["senderId"]),
        BYTES(from_b64url(f["envelopeHash"])),
        U64(int(f["serverReceivedAt"])),
        U64(int(f["serverSeq"])),
    )


def crl_struct(f: dict) -> dict:
    """Les entrées sont triées par octets de `serial` à l'encodage : l'ordre donné ne compte pas (ADR 0049)."""
    entries = sorted(f["revoked"], key=lambda entry: from_b64url(entry["serial"]))
    return STRUCT(
        "SEAL-crl-v1",
        U64(int(f["issuedAt"])),
        U64(int(f["nextUpdate"])),
        LIST(
            *[
                CONCAT(BYTES(from_b64url(entry["serial"])), U64(int(entry["revokedAt"])), U8(entry["reason"]))
                for entry in entries
            ]
        ),
    )


def receipt_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-receipt-v1",
        U8(f["kind"]),
        UUID(f["messageId"]),
        UUID(f["conversationId"]),
        UUID(f["recipientId"]),
        BYTES(from_b64url(f["recipientCertSerial"])),
        BYTES(from_b64url(f["payloadHash"])),
        U64(int(f["at"])),
    )


STRUCTURES.update({"timestampToken": timestamp_struct, "crl": crl_struct, "receipt": receipt_struct})


def reference_message() -> tuple[dict, bytes]:
    """Le message principal de envelope.json : son enveloppe visible et les octets de son SignedPayload."""
    fields = signed_payload_fields()
    signed_payload = encode(signed_payload_struct(fields))
    sealed = seal_message(message_header(), signed_payload, sign(IK_SEED, signed_payload), fields["recipientIds"],
                          "message", cek=MESSAGE_CEK, nonce=MESSAGE_NONCE)
    return sealed["envelope"], signed_payload


def timestamp_fields(envelope: dict, **changes) -> dict:
    fields = {
        "messageId": envelope["messageId"],
        "conversationId": envelope["conversationId"],
        "senderId": envelope["senderId"],
        "envelopeHash": b64url(envelope_hash(envelope)),
        "serverReceivedAt": str(RECEIVED_AT),
        "serverSeq": str(SERVER_SEQ),
    }
    fields.update(changes)
    return fields


def crl_fields(revoked: list[dict]) -> dict:
    issued_at = RECEIVED_AT + DAY_MS
    return {"issuedAt": str(issued_at), "nextUpdate": str(issued_at + HOUR_MS), "revoked": revoked}


def receipt_fields(envelope: dict, signed_payload: bytes, label: str, **changes) -> dict:
    fields = {
        "kind": RECEIPT_KINDS[label],
        "messageId": envelope["messageId"],
        "conversationId": envelope["conversationId"],
        "recipientId": VICTIM_ID,
        "recipientCertSerial": b64url(RECIPIENT_SERIAL),
        "payloadHash": b64url(sha256(signed_payload)),
        "at": str(RECEIVED_AT + (2_000 if label == "DELIVERED" else 60_000)),
    }
    fields.update(changes)
    return fields


def recipient_certificate() -> dict:
    fields = dict(
        certificate_fields("bob"),
        serial=b64url(RECIPIENT_SERIAL),
        subjectId=VICTIM_ID,
        ikPublic=b64url(public_key(OTHER_SEED)),
    )
    return dict(fields, signature=b64url(sign(CA_SEED, encode(certificate_struct(fields)))))


def build_non_repudiation() -> str:
    envelope, signed_payload = reference_message()
    token = timestamp_fields(envelope)
    token_bytes = encode(timestamp_struct(token))
    # Deux entrées données dans l'ordre inverse du tri : l'encodeur doit les trier lui-même.
    revoked = [
        {"serial": b64url(REVOKED_SERIAL), "revokedAt": str(RECEIVED_AT + 5_000), "reason": REASON_CESSATION},
        {"serial": b64url(SERIAL), "revokedAt": str(RECEIVED_AT + 3_000), "reason": REASON_SUPERSEDED},
    ]
    crl = crl_fields(revoked)
    crl_bytes = encode(crl_struct(crl))
    delivered = receipt_fields(envelope, signed_payload, "DELIVERED")
    receipt_bytes = encode(receipt_struct(delivered))
    if crl_bytes != encode(crl_struct(crl_fields(list(reversed(revoked))))):
        raise SystemExit("gen_vectors.py : l'encodage de la CRL dépend de l'ordre des entrées")
    document = {
        "format": "seal-non-repudiation-v1",
        "subject": "Jeton d'horodatage, liste de révocation et accusé signé : PROTOCOL.md, sections 8 à 10"
        " (CDC 9, NR-03, NR-04, KEY-13, ADR 0049)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "keys": {
            role: {"seed": b64url(seed), "publicKey": b64url(public_key(seed))} for role, seed in SIGNERS.items()
        },
        "message": {"envelope": envelope, "signedPayload": b64url(signed_payload),
                    "envelopeHash": b64url(envelope_hash(envelope))},
        # Certificat de Bob, signataire des accusés : l'émetteur le vérifie avant de croire un accusé (ADR 0049).
        "recipientCertificate": recipient_certificate(),
        "timestampTokens": [signed("jeton du message de envelope.json", "timestampToken", token, "ca")],
        "crls": [
            signed("CRL vide", "crl", crl_fields([]), "ca"),
            signed("CRL de deux entrées, données dans l'ordre inverse du tri", "crl", crl, "ca"),
        ],
        "receipts": [
            signed("accusé DELIVERED de Bob", "receipt", delivered, "other"),
            signed("accusé READ de Bob", "receipt", receipt_fields(envelope, signed_payload, "READ"), "other"),
        ],
        "forgeries": [
            forgery("jeton dont serverReceivedAt est avancé d'une milliseconde", "timestampToken",
                    timestamp_fields(envelope, serverReceivedAt=str(RECEIVED_AT + 1)), sign(CA_SEED, token_bytes), "ca"),
            forgery("jeton présenté pour un autre serverSeq", "timestampToken",
                    timestamp_fields(envelope, serverSeq=str(SERVER_SEQ + 1)), sign(CA_SEED, token_bytes), "ca"),
            forgery("jeton signé par une autre clé que la CA", "timestampToken", token, sign(OTHER_SEED, token_bytes),
                    "ca"),
            forgery("CRL dont une entrée est retirée après signature", "crl", crl_fields(revoked[:1]),
                    sign(CA_SEED, crl_bytes), "ca"),
            forgery("CRL prolongée d'une heure après signature", "crl",
                    dict(crl, nextUpdate=str(int(crl["nextUpdate"]) + HOUR_MS)), sign(CA_SEED, crl_bytes), "ca"),
            forgery("accusé DELIVERED présenté comme READ", "receipt",
                    receipt_fields(envelope, signed_payload, "DELIVERED", kind=RECEIPT_KINDS["READ"]),
                    sign(OTHER_SEED, receipt_bytes), "other"),
            forgery("accusé présenté pour un autre SignedPayload", "receipt",
                    receipt_fields(envelope, signed_payload, "DELIVERED", payloadHash=b64url(sha256(b"autre"))),
                    sign(OTHER_SEED, receipt_bytes), "other"),
        ],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Fichier de preuve (CDC 9, NR-06 ; PROTOCOL.md section 11 ; ADR 0049, décision 15) : le message de envelope.json, sa
# CEK, le certificat de l'émetteur, la clé de l'Autorité, le jeton et les deux accusés de Bob avec son certificat.
# Dates en millisecondes (entiers), octets en base64url.
# ---------------------------------------------------------------------------------------------

def with_millis(fields: dict, *names: str) -> dict:
    return dict(fields, **{name: int(fields[name]) for name in names})


def proof_document() -> dict:
    envelope, signed_payload = reference_message()
    certificate = sender_certificate()
    bob = recipient_certificate()
    receipts = []
    for label in ("DELIVERED", "READ"):
        fields = receipt_fields(envelope, signed_payload, label)
        receipts.append(
            dict(
                with_millis(fields, "at"),
                signature=b64url(sign(OTHER_SEED, encode(receipt_struct(fields)))),
                recipientCertificate=with_millis(bob, "notBefore", "notAfter"),
            )
        )
    return {
        "format": "seal-proof-v1",
        "envelope": envelope,
        "cek": b64url(MESSAGE_CEK),
        "senderCertificate": with_millis(certificate, "notBefore", "notAfter"),
        "caPublicKey": b64url(public_key(CA_SEED)),
        "timestampToken": signed_token(envelope),
        "receipts": receipts,
    }


def signed_token(envelope: dict, signer: bytes = CA_SEED) -> dict:
    token = timestamp_fields(envelope)
    return dict(
        with_millis(token, "serverReceivedAt", "serverSeq"),
        signature=b64url(sign(signer, encode(timestamp_struct(token)))),
    )


def resealed(label: str, header_changes: dict, signature_seed: bytes = IK_SEED, payload_changes: dict | None = None) -> dict:
    """Le message des vecteurs, rescellé sous la même CEK ; l'en-tête, les champs signés ou la signature varient, le
    jeton suit."""
    fields = signed_payload_fields(**(payload_changes or {}))
    payload = encode(signed_payload_struct(fields))
    header = dict(message_header(), **header_changes)
    envelope = seal_message(header, payload, sign(signature_seed, payload), fields["recipientIds"], label,
                            cek=MESSAGE_CEK, nonce=sha256(("SEAL vecteurs, preuve : " + label).encode())[:12])["envelope"]
    return dict(proof_document(), envelope=envelope, timestampToken=signed_token(envelope))


UNKNOWN_SUITE = "SEAL1-MLKEM-A256GCM-ED25519"  # MSG-50 : suite bien formée qu'aucune implémentation ne connaît
OUTSIDER_SEED = sha256(b"SEAL vecteurs, preuve : tiers hors des destinataires")
OUTSIDER_ID = uuid_v7(SENT_AT, bytes(range(0xD0, 0xDA)))
OUTSIDER_SERIAL = bytes(range(0x60, 0x70))


def outsider_certificate() -> dict:
    """Certificat valide d'un compte absent des destinataires signés du message (ADR 0049, décision 19)."""
    fields = dict(
        certificate_fields("mallory"),
        serial=b64url(OUTSIDER_SERIAL),
        subjectId=OUTSIDER_ID,
        ikPublic=b64url(public_key(OUTSIDER_SEED)),
    )
    return dict(fields, signature=b64url(sign(CA_SEED, encode(certificate_struct(fields)))))


def proof_receipt(fields: dict, seed: bytes, certificate: dict) -> dict:
    """Un accusé du fichier de preuve : ses champs en millisecondes, sa signature et le certificat de son signataire."""
    return dict(
        with_millis(fields, "at"),
        signature=b64url(sign(seed, encode(receipt_struct(fields)))),
        recipientCertificate=with_millis(certificate, "notBefore", "notAfter"),
    )


def build_proof_forgeries() -> str:
    """NR-07 : une preuve falsifiée par étape de CDC 9 ; le vérificateur doit la refuser à cette étape-là."""
    base = proof_document()
    envelope = base["envelope"]
    altered = dict(envelope, ciphertext=flip(envelope["ciphertext"], 40))
    other_message = uuid_v7(SENT_AT, bytes(range(0xE0, 0xEA)))
    bob = recipient_certificate()
    _, signed_payload = reference_message()
    wrong_receipt = receipt_fields(envelope, signed_payload, "READ", payloadHash=b64url(sha256(b"autre texte")))
    backdated = receipt_fields(envelope, signed_payload, "READ", at=str(RECEIVED_AT - 1))
    outsiders = receipt_fields(envelope, signed_payload, "READ", recipientId=OUTSIDER_ID,
                               recipientCertSerial=b64url(OUTSIDER_SERIAL))
    senders = receipt_fields(envelope, signed_payload, "READ", recipientId=USER_ID, recipientCertSerial=b64url(SERIAL))
    crl = crl_fields([{"serial": b64url(SERIAL), "revokedAt": str(RECEIVED_AT - 1), "reason": REASON_SUPERSEDED}])
    revoking_crl = dict(
        with_millis(crl, "issuedAt", "nextUpdate"),
        revoked=[with_millis(entry, "revokedAt") for entry in crl["revoked"]],
        signature=b64url(sign(CA_SEED, encode(crl_struct(crl)))),
    )
    cases = [
        ("jeton signé par une autre clé que l'Autorité", 1, dict(base, timestampToken=signed_token(envelope, OTHER_SEED)), None),
        ("un octet du chiffré inversé : l'enveloppe n'est plus celle horodatée", 1, dict(base, envelope=altered), None),
        ("CEK d'un autre message", 2, dict(base, cek=b64url(bytes(32))), None),
        ("messageId de l'en-tête différent du messageId signé", 3, resealed("en-tête", {"messageId": other_message}), None),
        # MSG-50 : la suite signée est celle de l'enveloppe, et une suite connue.
        ("suite X25519 signée, enveloppe annoncée en X-Wing", 3, resealed("suite", {"suite": XWING_SUITE}), None),
        ("suite inconnue, signée et annoncée par l'enveloppe", 3,
         resealed("suite inconnue", {"suite": UNKNOWN_SUITE}, payload_changes={"suite": UNKNOWN_SUITE}), None),
        ("certificat de l'émetteur révoqué avant serverReceivedAt, liste fournie", 4, base, revoking_crl),
        ("SignedPayload signé par une autre clé que l'IK du certificat", 5, resealed("signature", {}, OTHER_SEED), None),
        ("accusé READ signé par Bob pour un autre SignedPayload", 6,
         dict(base, receipts=[proof_receipt(wrong_receipt, OTHER_SEED, bob)]), None),
        # ADR 0049, décision 19 : un accusé tient à son message.
        ("accusé READ de Bob daté avant serverReceivedAt", 6,
         dict(base, receipts=[proof_receipt(backdated, OTHER_SEED, bob)]), None),
        ("accusé READ d'un compte absent des destinataires signés", 6,
         dict(base, receipts=[proof_receipt(outsiders, OUTSIDER_SEED, outsider_certificate())]), None),
        ("accusé READ de l'émetteur pour son propre message", 6,
         dict(base, receipts=[proof_receipt(senders, IK_SEED, sender_certificate())]), None),
    ]
    document = {
        "format": "seal-proof-forgeries-v1",
        "subject": "Preuves falsifiées, refusées par tools/verify_proof.py à l'étape annoncée (CDC 9, NR-07, ADR 0049)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "forgeries": [
            {"name": name, "step": step, "proof": proof} | ({} if crl is None else {"crl": crl})
            for name, step, proof, crl in cases
        ],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


def build_proof() -> str:
    return json.dumps(proof_document(), ensure_ascii=True, indent=2) + "\n"


# ---------------------------------------------------------------------------------------------
# Journal de groupe signé (CDC 8.2 ; GRP-10 à GRP-13 ; PROTOCOL.md section 12 ; ADR 0051). Troisième implémentation des
# règles, à côté de Java et de TypeScript : une falsification n'est publiée que si elle est refusée pour la raison
# annoncée (forme, signature, chaînage ou droits).
# ---------------------------------------------------------------------------------------------

GROUP_OP_TYPES = {"CREATE": 1, "ADD": 2, "REMOVE": 3, "LEAVE": 4, "RENAME": 5}
GROUP_MAX_MEMBERS = 50  # GRP-01, créateur compris
GROUP_NAME_MAX = 64  # GRP-01, en points de code après NFC
ZERO_HASH = bytes(32)
CAROL_SEED = sha256(b"SEAL vecteurs, groupe : Carol")
CAROL_ID = "0192f7a1-ffff-7000-8000-0000000ca201"
CAROL_SERIAL = bytes(range(0x70, 0x80))
GROUP_CREATED_AT = SENT_AT + 10 * 60_000
GROUP_ID = uuid_v7(GROUP_CREATED_AT, bytes(range(0xA0, 0xAA)))
# Rôle : (compte, graine de l'IK, numéro de série du certificat).
GROUP_MEMBERS = {
    "alice": (USER_ID, IK_SEED, SERIAL),
    "bob": (VICTIM_ID, OTHER_SEED, RECIPIENT_SERIAL),
    "carol": (CAROL_ID, CAROL_SEED, CAROL_SERIAL),
}


class GroupOpRefused(Exception):
    def __init__(self, reason: str, detail: str) -> None:
        super().__init__(f"{reason} : {detail}")
        self.reason = reason


def group_op_struct(f: dict) -> dict:
    return STRUCT(
        "SEAL-groupop-v1",
        UUID(f["conversationId"]),
        U64(int(f["seq"])),
        BYTES(from_b64url(f["prevHash"])),
        UUID(f["actorId"]),
        BYTES(from_b64url(f["actorCertSerial"])),
        U8(f["type"]),
        LIST(*[UUID(target) for target in f["targets"]]),
        TEXT(f["name"]),
        U64(int(f["at"])),
    )


STRUCTURES["groupOp"] = group_op_struct


def uuid_key(value: str) -> bytes:
    return bytes.fromhex(value.replace("-", ""))


def check_group_op_shape(f: dict) -> None:
    """ADR 0051, décision 3 : cibles triées et uniques, leur nombre et le nom selon le type, seq 1 pour CREATE seul."""
    kind, targets, name = f["type"], f["targets"], f["name"]
    keys = [uuid_key(target) for target in targets]
    if keys != sorted(set(keys)):
        raise GroupOpRefused("shape", "cibles non triées ou en double")
    counts = {1: (2, GROUP_MAX_MEMBERS), 2: (1, GROUP_MAX_MEMBERS - 1), 3: (1, 1), 4: (0, 0), 5: (0, 0)}
    if kind not in counts:
        raise GroupOpRefused("shape", "type inconnu")
    low, high = counts[kind]
    if not low <= len(targets) <= high:
        raise GroupOpRefused("shape", "nombre de cibles")
    named = kind in (1, 5)
    length = len(unicodedata.normalize("NFC", name))
    if (named and not 1 <= length <= GROUP_NAME_MAX) or (not named and name != ""):
        raise GroupOpRefused("shape", "nom")
    if len(from_b64url(f["prevHash"])) != 32 or (int(f["seq"]) == 1) != (kind == 1):
        raise GroupOpRefused("shape", "seq ou prevHash")


def group_successor(members: dict) -> str | None:
    """ADR 0051, décision 6 : l'arrivée au plus petit seq, puis le plus petit identifiant."""
    if not members:
        return None
    return min(members, key=lambda member: (members[member], uuid_key(member)))


def apply_group_op(state: dict | None, f: dict, signature: bytes) -> dict:
    """GRP-10 à GRP-13 : l'état après l'opération, ou GroupOpRefused avec sa raison."""
    check_group_op_shape(f)
    encoded = encode(group_op_struct(f))
    actor = f["actorId"]
    signer = next((seed for user, seed, serial in GROUP_MEMBERS.values()
                   if user == actor and serial == from_b64url(f["actorCertSerial"])), None)
    if signer is None or not verifies(public_key(signer), encoded, signature):
        raise GroupOpRefused("signature", "signature de l'acteur")
    seq = int(f["seq"])
    if state is None:
        chained = seq == 1 and from_b64url(f["prevHash"]) == ZERO_HASH
    else:
        chained = (seq == state["seq"] + 1 and from_b64url(f["prevHash"]) == state["hash"]
                   and f["conversationId"] == state["conversationId"])
    if not chained:
        raise GroupOpRefused("chain", "seq ou prevHash")
    members = dict(state["members"]) if state else {}
    admin = state["admin"] if state else None
    name = state["name"] if state else ""
    kind, targets = f["type"], f["targets"]
    if kind == 1:
        if actor not in targets:
            raise GroupOpRefused("rights", "le créateur est membre")
        members, admin, name = {target: seq for target in targets}, actor, f["name"]
    elif kind == 2:
        if actor not in members or any(target in members for target in targets):
            raise GroupOpRefused("rights", "ajout par un non-membre ou d'un membre actif")
        if len(members) + len(targets) > GROUP_MAX_MEMBERS:
            raise GroupOpRefused("rights", "plus de 50 membres")
        members.update({target: seq for target in targets})
    elif kind == 3:
        target = targets[0]
        if actor != admin or target == actor or target not in members:
            raise GroupOpRefused("rights", "retrait réservé à l'administrateur, d'un autre membre actif")
        del members[target]
    elif kind == 4:
        if actor not in members:
            raise GroupOpRefused("rights", "départ d'un non-membre")
        del members[actor]
        if admin == actor:
            admin = group_successor(members)
    else:
        if actor != admin:
            raise GroupOpRefused("rights", "renommage réservé à l'administrateur")
        name = f["name"]
    return {"conversationId": f["conversationId"], "seq": seq, "hash": sha256(encoded), "members": members,
            "admin": admin, "name": unicodedata.normalize("NFC", name)}


def group_op_fields(seq: int, prev: bytes, actor: str, kind: str, targets: list[str], name: str = "") -> dict:
    user, _, serial = GROUP_MEMBERS[actor]
    return {
        "conversationId": GROUP_ID,
        "seq": str(seq),
        "prevHash": b64url(prev),
        "actorId": user,
        "actorCertSerial": b64url(serial),
        "type": GROUP_OP_TYPES[kind],
        "targets": sorted((GROUP_MEMBERS[target][0] for target in targets), key=uuid_key),
        "name": name,
        "at": str(GROUP_CREATED_AT + (seq - 1) * 60_000),
    }


def group_signature(fields: dict, signer: str) -> bytes:
    return sign(GROUP_MEMBERS[signer][1], encode(group_op_struct(fields)))


def group_state_view(state: dict) -> dict:
    return {
        "members": [{"userId": member, "arrivalSeq": str(state["members"][member])}
                    for member in sorted(state["members"], key=uuid_key)],
        "admin": state["admin"],
        "name": state["name"],
        "seq": str(state["seq"]),
        "opHash": b64url(state["hash"]),
    }


def member_certificate(username: str, role: str) -> dict:
    user, seed, serial = GROUP_MEMBERS[role]
    fields = dict(certificate_fields(username), serial=b64url(serial), subjectId=user, ikPublic=b64url(public_key(seed)))
    return dict(fields, signature=b64url(sign(CA_SEED, encode(certificate_struct(fields)))))


def build_group_ops() -> str:
    steps = [
        ("CREATE par Alice, avec Bob", "alice", "CREATE", ["alice", "bob"], "Équipe 8INF138"),
        ("ADD de Carol par Bob, simple membre", "bob", "ADD", ["carol"], ""),
        ("RENAME par Alice, administratrice", "alice", "RENAME", [], "Équipe 8INF138 — révisions"),
        ("REMOVE de Bob par Alice", "alice", "REMOVE", ["bob"], ""),
        ("ADD de Bob de nouveau, par Carol : son arrivée compte à partir de ce seq", "carol", "ADD", ["bob"], ""),
        ("LEAVE d'Alice : Carol, arrivée avant Bob, devient administratrice", "alice", "LEAVE", [], ""),
    ]
    chain, states, state = [], [None], None
    for seq, (label, actor, kind, targets, name) in enumerate(steps, start=1):
        fields = group_op_fields(seq, ZERO_HASH if state is None else state["hash"], actor, kind, targets, name)
        signature = group_signature(fields, actor)
        state = apply_group_op(state, fields, signature)
        states.append(state)
        chain.append({"name": label, "fields": fields, "encoded": b64url(encode(group_op_struct(fields))),
                      "opHash": b64url(state["hash"]), "signature": b64url(signature), "state": group_state_view(state)})
    if state["admin"] != CAROL_ID or state["members"] != {CAROL_ID: 2, VICTIM_ID: 5}:
        raise SystemExit("gen_vectors.py : la succession de l'administrateur ne suit pas l'ADR 0051")

    def forged(label: str, replaces: int, fields: dict, signer: str, reason: str, server_error: str) -> dict:
        """`serverError` : le code de 14.6 que rend le serveur pour cette opération (ADR 0053, décision 8)."""
        signature = group_signature(fields, signer)
        try:
            apply_group_op(states[replaces - 1], fields, signature)
        except GroupOpRefused as refused:
            if refused.reason != reason:
                raise AssertionError(f"« {label} » refusée pour {refused.reason}, pas {reason}") from refused
        else:
            raise AssertionError(f"la falsification « {label} » passe")
        return {"name": label, "replaces": replaces, "fields": fields, "signature": b64url(signature),
                "rejectedBy": reason, "serverError": server_error}

    def hash_before(seq: int) -> bytes:
        return states[seq - 1]["hash"]

    # ADR 0053 (décision 8) : 49 arrivants de plus que les deux membres fondateurs, soit 51 membres.
    crowd = sorted((f"0192f7a1-ffff-7000-8000-{index:012x}" for index in range(0x100, 0x100 + 49)), key=uuid_key)
    forgeries = [
        forged("prevHash qui ne reprend pas l'opération précédente", 2,
               group_op_fields(2, ZERO_HASH, "bob", "ADD", ["carol"]), "bob", "chain", "STALE_GROUP_STATE"),
        forged("seq sauté", 3, group_op_fields(4, hash_before(3), "alice", "RENAME", [], "Autre nom"), "alice", "chain",
               "STALE_GROUP_STATE"),
        forged("CREATE au prevHash non nul", 1,
               group_op_fields(1, bytes([0x42]) * 32, "alice", "CREATE", ["alice", "bob"], "Équipe 8INF138"), "alice",
               "chain", "VALIDATION_FAILED"),
        forged("ADD de Bob signé par Carol", 2, group_op_fields(2, hash_before(2), "bob", "ADD", ["carol"]), "carol",
               "signature", "INVALID_SIGNATURE"),
        forged("REMOVE par un membre qui n'est pas administrateur", 3,
               group_op_fields(3, hash_before(3), "bob", "REMOVE", ["carol"]), "bob", "rights", "FORBIDDEN"),
        forged("ADD d'un membre déjà actif", 2, group_op_fields(2, hash_before(2), "bob", "ADD", ["alice"]), "bob",
               "rights", "VALIDATION_FAILED"),
        forged("CREATE sans le créateur", 1,
               group_op_fields(1, ZERO_HASH, "alice", "CREATE", ["bob", "carol"], "Équipe 8INF138"), "alice", "rights",
               "VALIDATION_FAILED"),
        forged("ADD au-delà de 50 membres", 2, dict(group_op_fields(2, hash_before(2), "bob", "ADD", []), targets=crowd),
               "bob", "rights", "GROUP_FULL"),
        forged("LEAVE d'un ancien membre", 5, group_op_fields(5, hash_before(5), "bob", "LEAVE", []), "bob", "rights",
               "NOT_FOUND"),
        forged("RENAME par un membre qui n'est pas administrateur", 3,
               group_op_fields(3, hash_before(3), "bob", "RENAME", [], "Autre nom"), "bob", "rights", "FORBIDDEN"),
        forged("CREATE aux cibles non triées", 1,
               dict(group_op_fields(1, ZERO_HASH, "alice", "CREATE", ["alice", "bob"], "Équipe 8INF138"),
                    targets=[USER_ID, VICTIM_ID]), "alice", "shape", "VALIDATION_FAILED"),
        forged("LEAVE portant une cible", 6, dict(group_op_fields(6, hash_before(6), "alice", "LEAVE", []),
                                                    targets=[USER_ID]), "alice", "shape", "VALIDATION_FAILED"),
    ]
    document = {
        "format": "seal-group-ops-v1",
        "subject": "Journal d'opérations de groupe signées : PROTOCOL.md, section 12 (CDC 8.2, GRP-10 à GRP-13,"
        " ADR 0051)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "authority": {"publicKey": b64url(public_key(CA_SEED))},
        "members": {
            role: {"userId": user, "seed": b64url(seed), "publicKey": b64url(public_key(seed)),
                   "certificate": member_certificate(role, role)}
            for role, (user, seed, _) in GROUP_MEMBERS.items()
        },
        "conversationId": GROUP_ID,
        "chain": chain,
        "forgeries": forgeries,
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


def fingerprint_encoded(ik_public: bytes) -> bytes:
    """KEY-52 : struct("SEAL-fpr-v1", bytes(ikPublic)) par l'encodeur canonique."""
    return encode(STRUCT("SEAL-fpr-v1", BYTES(ik_public)))


def identity_fingerprint(ik_public: bytes) -> str:
    """KEY-52 : SHA-256(struct("SEAL-fpr-v1", bytes(ikPublic))), en 64 caractères hexadécimaux majuscules."""
    if len(ik_public) != 32:
        raise Rejected("ikPublic de 32 octets attendue")
    return sha256(fingerprint_encoded(ik_public)).hex().upper()


def build_fingerprint() -> str:
    cases = []
    for label, seed in (("IK d'identity.json", IK_SEED), ("IK de l'Autorité de test", CA_SEED),
                        ("une autre IK", OTHER_SEED)):
        ik = public_key(seed)
        cases.append({"name": label, "ikPublic": b64url(ik), "encoded": b64url(fingerprint_encoded(ik)),
                      "fingerprint": identity_fingerprint(ik)})
    short = public_key(IK_SEED)[:31]
    try:
        identity_fingerprint(short)
    except Rejected:
        pass
    else:
        raise AssertionError("une IK de 31 octets doit être refusée")
    document = {
        "format": "seal-fingerprint-v1",
        "subject": "Empreinte de la clé d'identité : PROTOCOL.md, section 4.6 (CDC KEY-52, section 6)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "valid": cases,
        "invalid": [{"name": "IK de 31 octets", "ikPublic": b64url(short)}],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# U+FDD0 est un non-caractère : non attribué dans toutes les versions d'Unicode, c'est une sonde stable.
UNASSIGNED_PROBE = "seal\ufdd0"


def check_unicode_guard() -> None:
    """ADR 0006, point 2 : un caractère non attribué arrête le générateur, à l'écriture comme à la relecture."""
    attempts = {
        "écriture": lambda: text(UNASSIGNED_PROBE),
        "relecture": lambda: Reader(raw_bytes(UNASSIGNED_PROBE.encode("utf-8"))).text(),
    }
    for step, attempt in attempts.items():
        try:
            attempt()
        except UnassignedCharacter:
            continue
        raise AssertionError(f"{step} : un caractère non attribué doit arrêter le générateur (ADR 0006, point 2)")


# Journal de transparence (PROTOCOL.md, section 13 ; KEY-15, ADR 0059) : arbre de Merkle de RFC 9162, section 2.1.

def merkle_leaf(cert_bytes: bytes) -> bytes:
    return sha256(b"\x00" + cert_bytes)


def merkle_node(left: bytes, right: bytes) -> bytes:
    return sha256(b"\x01" + left + right)


def split_point(n: int) -> int:
    """Le plus grand k, puissance de 2, strictement inférieur à n (RFC 9162, 2.1.1)."""
    k = 1
    while k * 2 < n:
        k *= 2
    return k


def merkle_root(leaves: list[bytes]) -> bytes:
    """MTH(D[n]) sur les empreintes de feuilles ; l'arbre vide vaut SHA-256 de la chaîne vide."""
    if not leaves:
        return sha256(b"")
    if len(leaves) == 1:
        return leaves[0]
    k = split_point(len(leaves))
    return merkle_node(merkle_root(leaves[:k]), merkle_root(leaves[k:]))


def merkle_path(index: int, leaves: list[bytes]) -> list[bytes]:
    """PATH(m, D[n]) : la preuve d'inclusion de la feuille m (RFC 9162, 2.1.3.1)."""
    if len(leaves) <= 1:
        return []
    k = split_point(len(leaves))
    if index < k:
        return merkle_path(index, leaves[:k]) + [merkle_root(leaves[k:])]
    return merkle_path(index - k, leaves[k:]) + [merkle_root(leaves[:k])]


def merkle_subproof(m: int, leaves: list[bytes], whole: bool) -> list[bytes]:
    n = len(leaves)
    if m == n:
        return [] if whole else [merkle_root(leaves)]
    k = split_point(n)
    if m <= k:
        return merkle_subproof(m, leaves[:k], whole) + [merkle_root(leaves[k:])]
    return merkle_subproof(m - k, leaves[k:], False) + [merkle_root(leaves[:k])]


def merkle_consistency(first: int, leaves: list[bytes]) -> list[bytes]:
    """PROOF(m, D[n]) : la preuve de cohérence entre les tailles m et n (RFC 9162, 2.1.4.1), 0 < m < n."""
    return merkle_subproof(first, leaves, True)


def verify_inclusion(leaf: bytes, index: int, size: int, path: list[bytes], root: bytes) -> bool:
    """RFC 9162, 2.1.3.2."""
    if index >= size:
        return False
    fn, sn, r = index, size - 1, leaf
    for p in path:
        if sn == 0:
            return False
        if fn & 1 or fn == sn:
            r = merkle_node(p, r)
            if not fn & 1:
                while not (fn & 1 or fn == 0):
                    fn >>= 1
                    sn >>= 1
        else:
            r = merkle_node(r, p)
        fn >>= 1
        sn >>= 1
    return sn == 0 and r == root


def verify_consistency(first: int, second: int, first_root: bytes, second_root: bytes, proof: list[bytes]) -> bool:
    """RFC 9162, 2.1.4.2, pour 0 < first < second."""
    if not 0 < first < second or not proof:
        return False
    if first & (first - 1) == 0:
        proof = [first_root] + proof
    fn, sn = first - 1, second - 1
    while fn & 1:
        fn >>= 1
        sn >>= 1
    fr = sr = proof[0]
    for c in proof[1:]:
        if sn == 0:
            return False
        if fn & 1 or fn == sn:
            fr = merkle_node(c, fr)
            sr = merkle_node(c, sr)
            if not fn & 1:
                while not (fn & 1 or fn == 0):
                    fn >>= 1
                    sn >>= 1
        else:
            sr = merkle_node(sr, c)
        fn >>= 1
        sn >>= 1
    return fr == first_root and sr == second_root and sn == 0


def sth_struct(f: dict) -> dict:
    return STRUCT("SEAL-sth-v1", U64(int(f["treeSize"])), BYTES(from_b64url(f["rootHash"])), U64(int(f["timestamp"])))


STRUCTURES["sth"] = sth_struct

TRANSPARENCY_SIZES = (1, 2, 3, 7, 8)
TRANSPARENCY_CONSISTENCY = ((1, 8), (2, 8), (3, 7), (4, 8), (7, 8))


def transparency_certificates() -> list[bytes]:
    """Huit certificats encodés, émis dans l'ordre, comme les feuilles 0 à 7 du journal."""
    certificates = []
    for index in range(8):
        fields = certificate_fields(f"compte.{index}")
        fields["serial"] = b64url(sha256(b"SEAL-transparency-serial" + bytes([index]))[:16])
        certificates.append(encode(certificate_struct(fields)))
    return certificates


def flipped(data: bytes) -> bytes:
    return bytes([data[0] ^ 0x01]) + data[1:]


def build_transparency() -> str:
    certificates = transparency_certificates()
    leaves = [merkle_leaf(cert) for cert in certificates]
    roots = {size: merkle_root(leaves[:size]) for size in range(9)}
    inclusion = []
    for size in TRANSPARENCY_SIZES:
        for index in range(size):
            path = merkle_path(index, leaves[:size])
            if not verify_inclusion(leaves[index], index, size, path, roots[size]):
                raise AssertionError(f"inclusion {index} dans {size} refusée par le vérificateur de référence")
            inclusion.append({"treeSize": size, "leafIndex": index, "path": [b64url(p) for p in path]})
    consistency = []
    for first, second in TRANSPARENCY_CONSISTENCY:
        proof = merkle_consistency(first, leaves[:second])
        if not verify_consistency(first, second, roots[first], roots[second], proof):
            raise AssertionError(f"cohérence {first} → {second} refusée par le vérificateur de référence")
        consistency.append({"first": first, "second": second, "proof": [b64url(p) for p in proof]})
    sth = {"treeSize": "8", "rootHash": b64url(roots[8]), "timestamp": str(RECEIVED_AT)}

    path_2_in_7 = merkle_path(2, leaves[:7])
    path_5_in_8 = merkle_path(5, leaves[:8])
    inclusion_forgeries = [
        ("chemin dont un octet change", 5, 8, [flipped(path_5_in_8[0])] + path_5_in_8[1:], roots[8]),
        ("index décalé", 6, 8, path_5_in_8, roots[8]),
        ("taille gonflée, même chemin", 5, 9, path_5_in_8, roots[8]),
        ("racine d'une autre taille", 2, 7, path_2_in_7, roots[8]),
        ("index au-delà de la taille", 8, 8, path_5_in_8, roots[8]),
    ]
    proof_3_7 = merkle_consistency(3, leaves[:7])
    consistency_forgeries = [
        ("preuve dont un octet change", 3, 7, roots[3], roots[7], [flipped(proof_3_7[0])] + proof_3_7[1:]),
        ("ancienne racine d'une autre taille", 3, 7, roots[2], roots[7], proof_3_7),
        ("arbre réécrit : nouvelle racine d'un autre contenu", 3, 7, roots[3], merkle_root(leaves[1:8]), proof_3_7),
        ("tailles inversées", 7, 3, roots[7], roots[3], proof_3_7),
        ("preuve vide", 3, 7, roots[3], roots[7], []),
    ]
    for name, index, size, path, root in inclusion_forgeries:
        if verify_inclusion(leaves[min(index, 7)], index, size, path, root):
            raise AssertionError(f"la falsification « {name} » passe la vérification d'inclusion")
    for name, first, second, first_root, second_root, proof in consistency_forgeries:
        if verify_consistency(first, second, first_root, second_root, proof):
            raise AssertionError(f"la falsification « {name} » passe la vérification de cohérence")
    altered = dict(sth, treeSize="9")
    document = {
        "format": "seal-transparency-v1",
        "subject": "Journal de transparence : PROTOCOL.md, section 13 (KEY-15, ADR 0059, RFC 9162 2.1)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "certificates": [b64url(cert) for cert in certificates],
        "leafHashes": [b64url(leaf) for leaf in leaves],
        "roots": [{"treeSize": size, "rootHash": b64url(root)} for size, root in roots.items()],
        "inclusion": inclusion,
        "consistency": consistency,
        "sth": signed("Tête signée de l'arbre de huit feuilles", "sth", sth, "ca"),
        "inclusionForgeries": [
            {"name": name, "leafIndex": index, "treeSize": size, "path": [b64url(p) for p in path],
             "rootHash": b64url(root)}
            for name, index, size, path, root in inclusion_forgeries
        ],
        "consistencyForgeries": [
            {"name": name, "first": first, "second": second, "firstRoot": b64url(a), "secondRoot": b64url(b),
             "proof": [b64url(p) for p in proof]}
            for name, first, second, a, b, proof in consistency_forgeries
        ],
        "sthForgeries": [
            forgery("Tête signée par une autre clé", "sth", sth, sign(SIGNERS["other"], encode(sth_struct(sth))), "ca"),
            forgery("Taille changée après la signature", "sth", altered,
                    sign(SIGNERS["ca"], encode(sth_struct(sth))), "ca"),
        ],
    }
    return json.dumps(document, ensure_ascii=True, indent=2) + "\n"


# Vecteurs publics de Certificate Transparency (RFC 6962 ; certificate-transparency-go, merkle/testdata) : huit
# feuilles, leurs racines, un chemin d'inclusion et deux preuves de cohérence. Une implémentation fausse de l'arbre
# arrête le générateur avant d'écrire quoi que ce soit.
RFC6962_LEAVES = ("", "00", "10", "2021", "3031", "40414243", "5051525354555657", "606162636465666768696a6b6c6d6e6f")
RFC6962_ROOTS = {
    1: "6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d",
    2: "fac54203e7cc696cf0dfcb42c92a1d9dbaf70ad9e621f4bd8d98662f00e3c125",
    3: "aeb6bcfe274b70a14fb067a5e5578264db0fa9b51af5e0ba159158f329e06e77",
    4: "d37ee418976dd95753c1c73862b9398fa2a2cf9b4ff0fdfe8b30cd95209614b7",
    5: "4e3bbb1f7b478dcfe71fb631631519a3bca12c9aefca1612bfce4c13a86264d4",
    6: "76e67dadbcdf1e10e1b74ddc608abd2f98dfb16fbce75277b5232a127f2087ef",
    7: "ddb89be403809e325750d3d263cd78929c2942b7942a34b77e122c9594a74c8c",
    8: "5dc9da79a70659a9ad559cb701ded9a2ab9d823aad2f4960cfe370eff4604328",
}
RFC6962_PATH_0_OF_8 = (
    "96a296d224f285c67bee93c30f8a309157f0daa35dc5b87e410b78630a09cfc7",
    "5f083f0a1a33ca076a95279832580db3e0ef4584bdff1f54c8a360f50de3031e",
    "6b47aaf29ee3c2af9af889bc1fb9254dabd31177f16232dd6aab035ca39bf6e4",
)
RFC6962_CONSISTENCY_6_TO_8 = (
    "0ebc5d3437fbe2db158b9f126a1d118e308181031d0a949f8dededebc558ef6a",
    "ca854ea128ed050b41b35ffc1b87b8eb2bde461e9e3b5596ece6b9d5975a0ae0",
    "d37ee418976dd95753c1c73862b9398fa2a2cf9b4ff0fdfe8b30cd95209614b7",
)


def check_rfc6962() -> None:
    leaves = [merkle_leaf(bytes.fromhex(data)) for data in RFC6962_LEAVES]
    for size, root in RFC6962_ROOTS.items():
        if merkle_root(leaves[:size]).hex() != root:
            raise AssertionError(f"racine de taille {size} différente de RFC 6962")
    if tuple(p.hex() for p in merkle_path(0, leaves)) != RFC6962_PATH_0_OF_8:
        raise AssertionError("chemin d'inclusion de la feuille 0 différent de RFC 6962")
    if tuple(p.hex() for p in merkle_consistency(6, leaves)) != RFC6962_CONSISTENCY_6_TO_8:
        raise AssertionError("preuve de cohérence 6 → 8 différente de RFC 6962")



# ---- MSG-50, ADR 0060 : X-Wing (draft-connolly-cfrg-xwing-kem-11), suite SEAL1-XWING-A256GCM-ED25519 ----
#
# cryptography 50 (OpenSSL 3.5) fournit l'HPKE X-Wing (KEM 0x647a), mais pas d'encapsulation à aléa fixé. Les
# encapsulations X-Wing des vecteurs sont donc produites une fois par la bibliothèque du client (@hpke/hybridkem-x-wing,
# `src/client/tools/xwing-wraps.ts`, aléa fixé ici) et figées dans xwing-wraps.json ; chaque génération les rouvre par
# cryptography, implémentation indépendante, avant de les écrire. Le calcul X-Wing de ce fichier ne sert qu'aux vecteurs.

XWING_SUITE = "SEAL1-XWING-A256GCM-ED25519"
XWING_KEM = "X-WING"
XWING_PUBLIC_BYTES = 1216
XWING_ENC_BYTES = 1120
XWING_SEEDS = {
    USER_ID: sha256("SEAL vecteurs, graine X-Wing : Alice".encode("utf-8")),
    VICTIM_ID: sha256("SEAL vecteurs, graine X-Wing : Bob".encode("utf-8")),
}
XWING_EK_IDS = {USER_ID: bytes(range(0xE0, 0xF0)), VICTIM_ID: bytes(range(0xF0, 0x100))}
XWING_MESSAGE_ID = uuid_v7(SENT_AT, bytes(range(0xE0, 0xEA)))


XWING_LABEL = b"\\.//^\\"  # draft-connolly-cfrg-xwing-kem-11, 5.3 : XWingLabel, les 6 octets 5c 2e 2f 2f 5e 5c


def xwing_parts(seed: bytes):
    """draft-connolly-cfrg-xwing-kem-11, 5.2 : graine étendue par SHAKE256 en 96 octets, 64 pour ML-KEM-768 (d ‖ z),
    32 pour X25519 ; clé publique pk_M ‖ pk_X de 1 216 octets."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import mlkem, x25519

    expanded = hashlib.shake_256(seed).digest(96)
    ml = mlkem.MLKEM768PrivateKey.from_seed_bytes(expanded[:64])
    x = x25519.X25519PrivateKey.from_private_bytes(expanded[64:96])
    raw = (serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return ml, x, ml.public_key().public_bytes(*raw) + x.public_key().public_bytes(*raw)


def xwing_keys(seed: bytes):
    from cryptography.hazmat.primitives import hpke

    ml, x, public = xwing_parts(seed)
    return hpke.MLKEM768X25519PrivateKey(ml, x), public


def xwing_decapsulate(seed: bytes, ct: bytes) -> bytes:
    """draft-connolly-cfrg-xwing-kem-11, 5.4 : ss = SHA3-256(ss_M ‖ ss_X ‖ ct_X ‖ pk_X ‖ XWingLabel)."""
    from cryptography.hazmat.primitives.asymmetric import x25519

    ml, x, public = xwing_parts(seed)
    ct_m, ct_x = ct[:1088], ct[1088:]
    ss_m = ml.decapsulate(ct_m)
    ss_x = x.exchange(x25519.X25519PublicKey.from_public_bytes(ct_x))
    return hashlib.sha3_256(ss_m + ss_x + ct_x + public[1184:] + XWING_LABEL).digest()


def xwing_open(seed: bytes, enc: bytes, wrapped: bytes, info: bytes, aad: bytes) -> bytes | None:
    """HPKE X-Wing de cryptography, mode base avec AAD. L'API publique `hpke.Suite.decrypt` ne prend pas d'AAD : on
    appelle la fonction interne qu'elle enveloppe, épinglée avec cryptography 50.0.2 (tools/requirements.txt)."""
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.bindings._rust import openssl as rust_openssl
    from cryptography.hazmat.primitives import hpke

    suite = hpke.Suite(hpke.KEM.MLKEM768_X25519, hpke.KDF.HKDF_SHA256, hpke.AEAD.AES_256_GCM)
    try:
        return rust_openssl.hpke._decrypt_with_aad(suite, enc + wrapped, xwing_keys(seed)[0], info=info, aad=aad)
    except InvalidTag:  # encapsulation altérée ou d'une autre clé : ML-KEM rejette implicitement, l'AEAD refuse
        return None


def check_xwing_draft() -> dict:
    """La dérivation de clé et la décapsulation de ce fichier, contrôlées sur le premier vecteur officiel du brouillon."""
    vector = json.loads(XWING_DRAFT_VECTOR.read_text(encoding="ascii"))
    seed = bytes.fromhex(vector["seed"])
    if xwing_keys(seed)[1].hex() != vector["pk"]:
        raise SystemExit("gen_vectors.py : la clé publique X-Wing diffère du vecteur du brouillon")
    if xwing_decapsulate(seed, bytes.fromhex(vector["ct"])).hex() != vector["ss"]:
        raise SystemExit("gen_vectors.py : la décapsulation X-Wing diffère du vecteur du brouillon")
    return vector


def xwing_request(recipient_id: str, info: bytes, aad: bytes, cek: bytes, label: str) -> dict:
    eseed = sha256(("SEAL vecteurs, aléa X-Wing 1 : " + label).encode("utf-8")) + sha256(
        ("SEAL vecteurs, aléa X-Wing 2 : " + label).encode("utf-8")
    )
    return {
        "publicKey": b64url(xwing_keys(XWING_SEEDS[recipient_id])[1]),
        "info": b64url(info),
        "aad": b64url(aad),
        "cek": b64url(cek),
        "eseed": b64url(eseed),
    }


def frozen_xwing_wraps(requests: list[dict], write_requests: bool) -> list[dict]:
    """Les encapsulations figées qui répondent exactement à `requests` ; sinon, la marche à suivre."""
    frozen = json.loads(XWING_WRAPS.read_text(encoding="ascii")) if XWING_WRAPS.exists() else []
    by_request = {json.dumps(entry["request"], sort_keys=True): entry for entry in frozen}
    found = [by_request.get(json.dumps(request, sort_keys=True)) for request in requests]
    if any(entry is None for entry in found):
        if write_requests:
            XWING_REQUESTS.write_text(json.dumps(requests, indent=2) + "\n", encoding="ascii")
        raise SystemExit(
            "gen_vectors.py : encapsulations X-Wing à figer ; depuis src/client : node tools/xwing-wraps.ts, puis "
            "relancer gen_vectors.py"
        )
    return [entry for entry in found if entry is not None]


def build_xwing(write_requests: bool = False) -> str:
    draft = check_xwing_draft()
    fields = signed_payload_fields(suite=XWING_SUITE, messageId=XWING_MESSAGE_ID)
    signed_payload = encode(signed_payload_struct(fields))
    signature = sign(IK_SEED, signed_payload)
    header = dict(message_header(), suite=XWING_SUITE, messageId=XWING_MESSAGE_ID)
    cek = sha256("SEAL vecteurs, CEK : X-Wing".encode("utf-8"))
    nonce = sha256("SEAL vecteurs, nonce : X-Wing".encode("utf-8"))[:12]
    # CDC 7.3 : Plaintext = bytes(SignedPayload) ‖ bytes(signature) ‖ bytes(padding), padding vide ici.
    plaintext = raw_bytes(signed_payload) + raw_bytes(signature) + raw_bytes(b"")
    aad = message_aad(header)
    ciphertext = crypto_lib().AESGCM(cek).encrypt(nonce, plaintext, aad)
    recipients = sorted(fields["recipientIds"], key=uuid)
    infos = {recipient: wrap_info(header, recipient, XWING_EK_IDS[recipient]) for recipient in recipients}
    requests = [xwing_request(r, infos[r], aad, cek, f"X-Wing, {r}") for r in recipients]
    wraps = []
    for recipient, entry in zip(recipients, frozen_xwing_wraps(requests, write_requests)):
        enc, wrapped = from_b64url(entry["enc"]), from_b64url(entry["wrappedCek"])
        if len(enc) != XWING_ENC_BYTES or xwing_open(XWING_SEEDS[recipient], enc, wrapped, infos[recipient], aad) != cek:
            raise SystemExit("gen_vectors.py : une encapsulation X-Wing figée ne s'ouvre pas par cryptography")
        wraps.append({"recipientId": recipient, "ekId": b64url(XWING_EK_IDS[recipient]), "enc": entry["enc"],
                      "wrappedCek": entry["wrappedCek"]})
    envelope = {
        "v": header["v"], "suite": XWING_SUITE, "messageId": header["messageId"],
        "conversationId": header["conversationId"], "senderId": header["senderId"],
        "senderCertSerial": b64url(header["senderCertSerial"]), "nonce": b64url(nonce),
        "ciphertext": b64url(ciphertext), "wraps": wraps,
    }
    bob = next(index for index, wrap in enumerate(wraps) if wrap["recipientId"] == VICTIM_ID)

    def with_bob(envelope_changes: dict | None = None, **wrap_changes) -> dict:
        changed = [dict(wrap) for wrap in wraps]
        changed[bob].update(wrap_changes)
        return dict(envelope, **(envelope_changes or {}), wraps=changed)

    altered = bytearray(from_b64url(wraps[bob]["enc"]))
    altered[0] ^= 1
    if xwing_open(XWING_SEEDS[VICTIM_ID], bytes(altered), from_b64url(wraps[bob]["wrappedCek"]), infos[VICTIM_ID],
                  aad) is not None:
        raise SystemExit("gen_vectors.py : une encapsulation X-Wing altérée s'ouvre encore")
    forgeries = [
        {"name": "encapsulation X-Wing altérée d'un octet", "envelope": with_bob(enc=b64url(bytes(altered))),
         "status": "undecryptable"},
        {"name": "enc de 32 octets sous la suite X-Wing", "envelope": with_bob(enc=b64url(bytes(32))),
         "status": "integrity_failed"},
        {"name": "suite X25519 annoncée sur des encapsulations X-Wing",
         "envelope": dict(envelope, suite=SUITE), "status": "integrity_failed"},
        {"name": "sous-clé X25519 de Bob désignée sous la suite X-Wing",
         "envelope": with_bob(ekId=b64url(BOB_EK_ID)), "status": "undecryptable"},
    ]
    # PROTOCOL.md 6.5, étape 5 : l'émetteur signe la suite X25519 et envoie sous X-Wing. L'enveloppe est bien formée et
    # ses encapsulations s'ouvrent ; seul le client, qui relit SignedPayload, la refuse. Le serveur l'accepte.
    downgraded = encode(signed_payload_struct(dict(fields, suite=SUITE)))
    downgraded_nonce = sha256("SEAL vecteurs, nonce : X-Wing, suite signée X25519".encode("utf-8"))[:12]
    downgraded_plaintext = raw_bytes(downgraded) + raw_bytes(sign(IK_SEED, downgraded)) + raw_bytes(b"")
    signed_forgeries = [
        {"name": "suite X25519 signée sous une enveloppe X-Wing",
         "envelope": dict(envelope, nonce=b64url(downgraded_nonce),
                          ciphertext=b64url(crypto_lib().AESGCM(cek).encrypt(downgraded_nonce, downgraded_plaintext,
                                                                             aad))),
         "status": "integrity_failed"},
    ]
    binding = dict(binding_fields(), ekId=b64url(XWING_EK_IDS[USER_ID]), kem=XWING_KEM,
                   ekPublic=b64url(xwing_keys(XWING_SEEDS[USER_ID])[1]))
    keyring = keyring_document(USER_ID, extra={"v": 2})
    keyring["eks"].append({
        "ekId": b64url(XWING_EK_IDS[USER_ID]), "kem": XWING_KEM, "seed": b64url(XWING_SEEDS[USER_ID]),
        "createdAt": NOT_BEFORE, "expiresAt": NOT_BEFORE + SUBKEY_VALIDITY_DAYS * DAY_MS,
    })

    def keyring_variant(name: str, document: dict) -> dict:
        payload = seal_vault(USER_ID, VAULT_VERSION, keyring_bytes(document))
        return vault_forgery(name, payload, "keyring")

    xwing_only = keyring["eks"][1]
    vault_rejections = [
        keyring_variant("trousseau v1 avec une sous-clé X-Wing", dict(keyring, v=1)),
        keyring_variant("graine X-Wing de 31 octets", dict(keyring, eks=[keyring["eks"][0],
                        dict(xwing_only, seed=b64url(XWING_SEEDS[USER_ID][:31]))])),
        keyring_variant("sous-clé X-Wing avec un pkcs8", dict(keyring, eks=[keyring["eks"][0],
                        dict(xwing_only, pkcs8=keyring["eks"][0]["pkcs8"])])),
        keyring_variant("version 3", dict(keyring, v=3)),
    ]
    document = {
        "format": "seal-xwing-v1",
        "subject": "X-Wing et suite SEAL1-XWING-A256GCM-ED25519 : PROTOCOL.md 4.4, 5.2 et 6 (MSG-50, MSG-51, ADR 0060)",
        "generator": "src/protocol/tools/gen_vectors.py",
        "draft": {key: draft[key] for key in ("source", "seed", "pk", "eseed", "ct", "ss")},
        "suite": XWING_SUITE,
        "kem": XWING_KEM,
        "sender": {"userId": USER_ID, "ikPublic": b64url(public_key(IK_SEED)), "certificate": sender_certificate()},
        "recipients": [
            {"userId": r, "ekId": b64url(XWING_EK_IDS[r]), "seed": b64url(XWING_SEEDS[r]),
             "ekPublic": b64url(xwing_keys(XWING_SEEDS[r])[1])}
            for r in recipients
        ],
        "message": {
            "signedPayload": b64url(signed_payload), "signature": b64url(signature), "cek": b64url(cek),
            "nonce": b64url(nonce), "plaintext": b64url(plaintext), "aad": b64url(aad),
            "infos": {r: b64url(infos[r]) for r in recipients},
            "eseeds": {r: request["eseed"] for r, request in zip(recipients, requests)},
            "serverReceivedAt": str(RECEIVED_AT), "body": MESSAGE_BODY,
            "envelope": envelope,
            "envelopeHash": b64url(envelope_hash(envelope)),
        },
        "forgeries": forgeries,
        "signedForgeries": signed_forgeries,
        "binding": signed("liaison de sous-clé X-Wing", "subkeyBinding", binding, "ik"),
        "bindingRejections": [
            {"name": "X-WING avec une clé de 32 octets", "fields": dict(binding, ekPublic=b64url(EK_PUBLIC))},
            {"name": "X25519 avec une clé de 1 216 octets", "fields": dict(binding, kem=KEM)},
        ],
        "vault": {
            "userId": USER_ID, "recoveryKey": b64url(RECOVERY_KEY), "keyring": keyring,
            "keyringBytes": b64url(keyring_bytes(keyring)),
            "payload": seal_vault(USER_ID, VAULT_VERSION, keyring_bytes(keyring)),
            "nextVersion": xwing_next_version(keyring),
        },
        "vaultRejections": vault_rejections,
        "proof": xwing_proof(envelope, signed_payload, cek),
    }
    return json.dumps(document, indent=2, ensure_ascii=True) + "\n"


XWING_NEXT_EK_ID = bytes(range(0xC0, 0xD0))
XWING_NEXT_SEED = sha256("SEAL vecteurs, graine X-Wing : autre appareil".encode("utf-8"))
XWING_NEXT_NONCE_B = sha256("SEAL vecteurs, nonceB : coffre X-Wing suivant".encode("utf-8"))[:12]


def xwing_next_version(keyring: dict) -> dict:
    """KEY-21, PROTOCOL.md 5.5 : le trousseau v2 augmenté d'une sous-clé X-Wing, celle qu'un autre appareil publie à la
    rotation, rechiffré par la même VDK sous l'AAD de la version suivante, avec un nonceB propre."""
    created_at = NOT_BEFORE + NEXT_CREATED_AT_DAYS * DAY_MS
    document = dict(keyring, eks=keyring["eks"] + [{
        "ekId": b64url(XWING_NEXT_EK_ID), "kem": XWING_KEM, "seed": b64url(XWING_NEXT_SEED),
        "createdAt": created_at, "expiresAt": created_at + SUBKEY_VALIDITY_DAYS * DAY_MS,
    }])
    version = VAULT_VERSION + 1
    payload = dict(
        seal_vault(USER_ID, VAULT_VERSION, keyring_bytes(keyring)),
        vaultVersion=version,
        nonceB=b64url(XWING_NEXT_NONCE_B),
        blob=b64url(crypto_lib().AESGCM(VDK).encrypt(XWING_NEXT_NONCE_B, keyring_bytes(document),
                                                    vault_aad(USER_ID, version))),
    )
    if rejecting_layer(USER_ID, RECOVERY_KEY, payload) != "keyring":
        raise SystemExit("gen_vectors.py : la version suivante du coffre X-Wing ne s'ouvre pas")
    return {"ekId": b64url(XWING_NEXT_EK_ID), "createdAt": created_at,
            "ekPublic": b64url(xwing_keys(XWING_NEXT_SEED)[1]), "payload": payload}


def xwing_proof(envelope: dict, signed_payload: bytes, cek: bytes) -> dict:
    """NR-06, MSG-50 : le fichier de preuve du message X-Wing ; verify_proof.py l'accepte comme celui de la suite X25519."""
    bob = recipient_certificate()
    receipts = []
    for label in ("DELIVERED", "READ"):
        fields = receipt_fields(envelope, signed_payload, label)
        receipts.append(dict(with_millis(fields, "at"), signature=b64url(sign(OTHER_SEED, encode(receipt_struct(fields)))),
                             recipientCertificate=with_millis(bob, "notBefore", "notAfter")))
    return dict(proof_document(), envelope=envelope, cek=b64url(cek), timestampToken=signed_token(envelope),
                receipts=receipts)


def main() -> int:
    parser = argparse.ArgumentParser(description="Vecteurs de référence de SEAL (PROTOCOL.md).")
    parser.add_argument("--check", action="store_true", help="échoue si un fichier n'est pas à jour")
    check = parser.parse_args().check
    check_unicode_guard()
    check_rfc6962()
    outputs = [
        (OUTPUT, build(), f"{len(VALID)} cas valides, {len(INVALID)} cas à rejeter"),
        (PASSWORD_OUTPUT, build_password_policy(), f"{len(PASSWORD_CASES)} cas"),
        (RFC8032_OUTPUT, build_rfc8032(), f"{len(RFC8032_TESTS)} tests"),
        (IDENTITY_OUTPUT, build_identity(), "certificats, preuve, liaison et falsifications"),
        (VAULT_OUTPUT, build_vault(), "clé de récupération, coffre et falsifications"),
        (HKDF_OUTPUT, build_hkdf(), f"{len(HKDF_TESTS)} cas"),
        (X25519_OUTPUT, build_x25519(), "Alice, Bob et leur secret partagé"),
        (TOTP_OUTPUT, build_totp(), f"{len(TOTP_TESTS)} cas"),
        (ENVELOPE_OUTPUT, build_envelope(), "message, encapsulations et falsifications"),
        (NON_REPUDIATION_OUTPUT, build_non_repudiation(), "jeton, CRL, accusés et falsifications"),
        (PROOF_OUTPUT, build_proof(), "fichier de preuve du message de envelope.json"),
        (PROOF_FORGERIES_OUTPUT, build_proof_forgeries(), "preuves falsifiées, une par étape du vérificateur"),
        (GROUP_OPS_OUTPUT, build_group_ops(), "chaîne de six opérations de groupe et falsifications"),
        (FINGERPRINT_OUTPUT, build_fingerprint(), "empreintes de trois clés d'identité, une clé refusée"),
        (TRANSPARENCY_OUTPUT, build_transparency(), "arbres, preuves, tête signée et falsifications"),
        (XWING_OUTPUT, build_xwing(write_requests=not check), "X-Wing, enveloppe, liaison, coffre v2 et falsifications"),
    ]
    if check:
        stale = [path for path, content, _ in outputs if not path.exists() or path.read_text(encoding="ascii") != content]
        for path in stale:
            print(f"{path} n'est pas à jour : lancez python3 tools/gen_vectors.py", file=sys.stderr)
        if stale:
            return 1
        for path, _, summary in outputs:
            print(f"{path.name} est à jour ({summary})")
        return 0
    for path, content, summary in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="ascii")
        print(f"{path.name} écrit ({summary})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
