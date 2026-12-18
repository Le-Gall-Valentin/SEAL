#!/usr/bin/env python3
"""Vérificateur indépendant d'une preuve SEAL (CDC 9, NR-07 ; PROTOCOL.md, section 11 ; ADR 0049).

Il réimplémente l'encodage canonique (PROTOCOL.md, section 2) sans réutiliser le code de SEAL, ni celui de
gen_vectors.py, et ne dépend que de la bibliothèque standard de Python et de `cryptography` (Ed25519, AES-GCM).
Il exécute, dans l'ordre, les sept étapes de CDC 9 et s'arrête à la première qui échoue.

Usage :
    python3 tools/verify_proof.py seal-preuve-….json --ca-fingerprint EMPREINTE [--crl liste.json]

`--ca-fingerprint` : l'empreinte SHA-256 de la clé de l'Autorité SEAL (64 caractères hexadécimaux), prise hors de la
preuve, par exemple dans Paramètres › Sécurité (KEY-10). La clé que porte le fichier n'est crue que si elle a cette
empreinte : sinon, n'importe qui pourrait signer une preuve avec sa propre « Autorité ».
`--crl` : une liste de révocation de GET /api/v1/pki/crl, dates en millisecondes ou en ISO 8601 (PROTOCOL.md 9).
Code de sortie : 0 si la preuve tient sous l'Autorité attendue ; 1 si une étape échoue (elle est nommée) ; 2 si le
fichier est illisible ; 3 si la preuve est cohérente mais qu'aucune empreinte d'Autorité n'a été donnée pour l'ancrer.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import struct
import sys
import unicodedata
import uuid as uuidlib
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

FORMAT = "seal-proof-v1"
# PROTOCOL.md 6.1 : la suite X25519 et, en P2, la suite X-Wing (MSG-50, ADR 0060) ; la signature reste Ed25519.
SUITES = {"SEAL1-X25519-A256GCM-ED25519", "SEAL1-XWING-A256GCM-ED25519"}
VERSION = 1
CERTIFICATE_USAGE = 0b11
VALIDITY_MS = 397 * 86_400_000
# 9999-12-31T23:59:59.999Z : au-delà, une date ne s'affiche pas (datetime) ; la preuve est illisible.
MAX_DATE_MS = 253_402_300_799_999
KINDS = {1: "DELIVERED", 2: "READ"}
U64_MAX = 2**63 - 1

# Ed25519 : une clé publique ou un R d'ordre faible, ou non canonique, est refusé avant toute vérification (CDC 6).
FIELD_PRIME = 2**255 - 19
SMALL_ORDER = [
    "0100000000000000000000000000000000000000000000000000000000000000",
    "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f",
    "0000000000000000000000000000000000000000000000000000000000000000",
    "0000000000000000000000000000000000000000000000000000000000000080",
    "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a",
    "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa",
    "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05",
    "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85",
]


def _y(point: bytes) -> int:
    return int.from_bytes(point, "little") & ((1 << 255) - 1)


SMALL_ORDER_Y = {_y(bytes.fromhex(point)) for point in SMALL_ORDER}

STEPS = {
    1: "jeton d'horodatage",
    2: "déchiffrement",
    3: "champs signés et enveloppe",
    4: "certificat de l'émetteur",
    5: "signature de l'émetteur",
    6: "accusés",
}


class ProofError(Exception):
    """La première étape de CDC 9 qui échoue, avec la raison."""

    def __init__(self, step: int, reason: str) -> None:
        super().__init__(f"Étape {step} ({STEPS[step]}) : {reason}")
        self.step = step


# --- Encodage canonique (PROTOCOL.md, section 2) -----------------------------------------------------------------


def integer(value: object) -> int:
    """Un entier JSON, jamais un booléen (que Python tient pour un entier)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("entier attendu")
    return value


def u8(value: int) -> bytes:
    value = integer(value)
    if not 0 <= value <= 0xFF:
        raise ValueError("u8 hors bornes")
    return bytes([value])


def u32(value: int) -> bytes:
    return struct.pack(">I", value)


def u64(value: int) -> bytes:
    if not 0 <= integer(value) <= U64_MAX:
        raise ValueError("u64 hors bornes")
    return struct.pack(">Q", value)


def raw(value: bytes) -> bytes:
    return u32(len(value)) + value


def text(value: str) -> bytes:
    if unicodedata.normalize("NFC", value) != value:
        raise ValueError("texte hors de la forme NFC")
    return raw(value.encode("utf-8"))


CANONICAL_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def uuid(value: str) -> bytes:
    """La seule forme écrite par SEAL : minuscules et tirets. Toute autre (espace, accolades, urn:) est refusée."""
    if not isinstance(value, str) or CANONICAL_UUID.fullmatch(value) is None:
        raise ValueError("UUID hors de la forme canonique")
    return uuidlib.UUID(value).bytes


def listing(items: list[bytes]) -> bytes:
    return u32(len(items)) + b"".join(items)


def structure(label: str, *fields: bytes) -> bytes:
    return text(label) + b"".join(fields)


class Reader:
    """Lecture stricte d'octets canoniques : tout reste, toute longueur fausse, est une erreur."""

    def __init__(self, data: bytes, label: str) -> None:
        self.data = data
        self.offset = 0
        if self.text() != label:
            raise ValueError("étiquette inattendue")

    def take(self, length: int) -> bytes:
        if self.offset + length > len(self.data):
            raise ValueError("lecture au-delà des octets")
        chunk = self.data[self.offset : self.offset + length]
        self.offset += length
        return chunk

    def u8(self) -> int:
        return self.take(1)[0]

    def u32(self) -> int:
        return struct.unpack(">I", self.take(4))[0]

    def u64(self) -> int:
        value = struct.unpack(">Q", self.take(8))[0]
        if value > U64_MAX:
            raise ValueError("u64 hors bornes")
        return value

    def bytes(self) -> bytes:
        return self.take(self.u32())

    def text(self) -> str:
        value = self.bytes().decode("utf-8")
        if unicodedata.normalize("NFC", value) != value:
            raise ValueError("texte hors de la forme NFC")
        return value

    def uuid(self) -> str:
        return str(uuidlib.UUID(bytes=self.take(16)))

    def end(self) -> None:
        if self.offset != len(self.data):
            raise ValueError("octets en trop")


def plain_parts(plaintext: bytes) -> tuple[bytes, bytes]:
    """Plaintext = bytes(SignedPayload) || bytes(signature) || bytes(padding) ; le padding est ignoré."""
    offset = 0
    parts = []
    for _ in range(3):
        if offset + 4 > len(plaintext):
            raise ValueError("Plaintext tronqué")
        length = struct.unpack(">I", plaintext[offset : offset + 4])[0]
        offset += 4
        if offset + length > len(plaintext):
            raise ValueError("Plaintext tronqué")
        parts.append(plaintext[offset : offset + length])
        offset += length
    if offset != len(plaintext):
        raise ValueError("Plaintext : octets en trop")
    return parts[0], parts[1]


# --- Lecture du fichier --------------------------------------------------------------------------------------------


def b64(value: object) -> bytes:
    if not isinstance(value, str):
        raise ValueError("octets attendus en base64url")
    decoded = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    if base64.urlsafe_b64encode(decoded).rstrip(b"=").decode("ascii") != value:
        raise ValueError("base64url non canonique")
    return decoded


def millis(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        if isinstance(value, str):
            moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return round(moment.timestamp() * 1000)
        raise ValueError("date attendue en millisecondes")
    return value


def printable(value: str) -> str:
    """Le texte d'un tiers, sans caractère de contrôle ni de direction : il ne peut ni effacer ni maquiller la sortie."""
    return "".join(
        f"\\u{ord(character):04x}"
        if unicodedata.category(character) in ("Cc", "Cf", "Zl", "Zp") and character not in "\u200c\u200d"
        else character
        for character in value
    )


def iso(ms: int) -> str:
    if not 0 <= ms <= MAX_DATE_MS:
        raise ValueError("date hors des dates représentables")
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def weak(point: bytes) -> bool:
    return len(point) != 32 or _y(point) >= FIELD_PRIME or _y(point) in SMALL_ORDER_Y


def ed25519_ok(public_key: bytes, message: bytes, signature: bytes) -> bool:
    if weak(public_key) or len(signature) != 64 or weak(signature[:32]):
        return False
    try:
        Ed25519PublicKey.from_public_bytes(public_key).verify(signature, message)
        return True
    except InvalidSignature:
        return False


def certificate_bytes(certificate: dict) -> bytes:
    return structure(
        "SEAL-cert-v1",
        raw(b64(certificate["serial"])),
        raw(b64(certificate["issuerKeyId"])),
        uuid(certificate["subjectId"]),
        text(certificate["username"]),
        raw(b64(certificate["ikPublic"])),
        u64(millis(certificate["notBefore"])),
        u64(millis(certificate["notAfter"])),
        u8(certificate["usage"]),
    )


def envelope_hash(envelope: dict) -> bytes:
    wraps = sorted(envelope["wraps"], key=lambda wrap: uuid(wrap["recipientId"]))
    return hashlib.sha256(
        structure(
            "SEAL-env-v1",
            u8(envelope["v"]),
            text(envelope["suite"]),
            uuid(envelope["messageId"]),
            uuid(envelope["conversationId"]),
            uuid(envelope["senderId"]),
            raw(b64(envelope["senderCertSerial"])),
            raw(b64(envelope["nonce"])),
            raw(b64(envelope["ciphertext"])),
            listing(
                [
                    uuid(wrap["recipientId"]) + raw(b64(wrap["ekId"])) + raw(b64(wrap["enc"])) + raw(b64(wrap["wrappedCek"]))
                    for wrap in wraps
                ]
            ),
        )
    ).digest()


def aad(envelope: dict) -> bytes:
    return structure(
        "SEAL-aad-v1",
        u8(envelope["v"]),
        text(envelope["suite"]),
        uuid(envelope["messageId"]),
        uuid(envelope["conversationId"]),
        uuid(envelope["senderId"]),
        raw(b64(envelope["senderCertSerial"])),
    )


def signed_payload(data: bytes) -> dict:
    reader = Reader(data, "SEAL-msg-v1")
    fields = {
        "v": reader.u8(),
        "suite": reader.text(),
        "messageId": reader.uuid(),
        "conversationId": reader.uuid(),
        "conversationType": reader.u8(),
        "senderId": reader.uuid(),
        "senderCertSerial": reader.bytes(),
        "sentAt": reader.u64(),
        "senderSeq": reader.u64(),
        "groupSeq": reader.u64(),
        "salt": reader.bytes(),
    }
    fields["recipientIds"] = [reader.uuid() for _ in range(reader.u32())]
    fields["contentType"] = reader.text()
    fields["body"] = reader.text()
    reader.end()
    return fields


@dataclass(frozen=True)
class Revocations:
    """Liste de révocation vérifiée : date de révocation par numéro de série (CDC 9, étape 4)."""

    dates: dict[bytes, int]

    def revoked_by(self, serial: bytes, at: int) -> bool:
        revoked_at = self.dates.get(serial)
        return revoked_at is not None and revoked_at <= at


def read_crl(crl: dict, authority: bytes) -> Revocations:
    entries = sorted(crl["revoked"], key=lambda entry: b64(entry["serial"]))
    encoded = structure(
        "SEAL-crl-v1",
        u64(millis(crl["issuedAt"])),
        u64(millis(crl["nextUpdate"])),
        listing([raw(b64(entry["serial"])) + u64(millis(entry["revokedAt"])) + u8(entry["reason"]) for entry in entries]),
    )
    if not ed25519_ok(authority, encoded, b64(crl["signature"])):
        raise ProofError(4, "la liste de révocation n'est pas signée par l'Autorité")
    return Revocations({b64(entry["serial"]): millis(entry["revokedAt"]) for entry in entries})


def check_certificate(
    certificate: dict, authority: bytes, subject: str, serial: bytes, at: int, revocations: Revocations | None, step: int
) -> bytes:
    """Autorité, émetteur, titulaire, numéro de série, usage, validité et révocation à `at` ; rend l'IK."""
    if b64(certificate["issuerKeyId"]) != hashlib.sha256(authority).digest()[:8]:
        raise ProofError(step, "certificat émis par une autre Autorité")
    if not ed25519_ok(authority, certificate_bytes(certificate), b64(certificate["signature"])):
        raise ProofError(step, "certificat non signé par l'Autorité")
    if certificate["subjectId"] != subject or b64(certificate["serial"]) != serial:
        raise ProofError(step, "certificat d'un autre titulaire ou d'un autre numéro de série")
    if certificate["usage"] != CERTIFICATE_USAGE:
        raise ProofError(step, "usage du certificat inattendu")
    not_before, not_after = millis(certificate["notBefore"]), millis(certificate["notAfter"])
    if not_after - not_before != VALIDITY_MS or not not_before <= at < not_after:
        raise ProofError(step, f"certificat hors de sa validité au {iso(at)}")
    if revocations is not None and revocations.revoked_by(serial, at):
        raise ProofError(step, f"certificat révoqué avant le {iso(at)}")
    return b64(certificate["ikPublic"])


@dataclass(frozen=True)
class Verdict:
    """Ce que la preuve établit (CDC 9, étape 7)."""

    author: str
    author_id: str
    recipients: list[str]
    received_at: int
    body: str
    receipts: list[tuple[str, str, int]]
    authority_fingerprint: str

    def describe(self, anchored: bool) -> str:
        lines = [
            "Preuve valide." if anchored else "Preuve cohérente, mais Autorité non confirmée.",
            f"Autorité : {self.authority_fingerprint}"
            + ("" if anchored else " (à comparer avec l'empreinte publiée par SEAL, KEY-10)"),
            f"Auteur : @{printable(self.author)} ({self.author_id})",
            f"Destinataires : {', '.join(printable(recipient) for recipient in self.recipients)}",
            f"Date : {iso(self.received_at)} (jeton d'horodatage de l'Autorité)",
            f"Texte : {printable(self.body)}",
        ]
        for recipient, kind, at in self.receipts:
            lines.append(f"Accusé {kind} de {printable(recipient)} : {iso(at)}")
        return "\n".join(lines)


def fingerprint(key: bytes) -> str:
    """KEY-10 : empreinte SHA-256 de la clé de l'Autorité, en hexadécimal majuscule, comme la montre SEAL."""
    return hashlib.sha256(key).hexdigest().upper()


def verify(proof: dict, crl: dict | None = None, ca_fingerprint: str | None = None) -> Verdict:
    """Les sept étapes de CDC 9, dans l'ordre ; lève ProofError à la première qui échoue."""
    if proof.get("format") != FORMAT:
        raise ValueError("format inconnu")
    envelope = proof["envelope"]
    authority = b64(proof["caPublicKey"])
    token = proof["timestampToken"]
    # Ancre de confiance : la clé du fichier n'est crue que sous l'empreinte attendue, prise hors de la preuve.
    if ca_fingerprint is not None and fingerprint(authority) != ca_fingerprint.strip().upper():
        raise ProofError(1, "la clé de l'Autorité n'est pas celle de l'empreinte attendue")

    # Étape 1 : jeton signé par l'Autorité, sur l'empreinte recalculée de l'enveloppe.
    try:
        token_bytes = structure(
            "SEAL-tsa-v1",
            uuid(token["messageId"]),
            uuid(token["conversationId"]),
            uuid(token["senderId"]),
            raw(b64(token["envelopeHash"])),
            u64(millis(token["serverReceivedAt"])),
            u64(token["serverSeq"]),
        )
    except (KeyError, ValueError) as error:
        raise ProofError(1, f"jeton illisible ({error})") from error
    if not ed25519_ok(authority, token_bytes, b64(token["signature"])):
        raise ProofError(1, "jeton non signé par l'Autorité")
    if b64(token["envelopeHash"]) != envelope_hash(envelope):
        raise ProofError(1, "l'enveloppe ne correspond pas à l'empreinte horodatée")
    for field in ("messageId", "conversationId", "senderId"):
        if token[field] != envelope[field]:
            raise ProofError(1, f"{field} du jeton différent de celui de l'enveloppe")
    received_at = millis(token["serverReceivedAt"])

    # Étape 2 : déchiffrement par la CEK, le nonce et l'AAD recalculée.
    try:
        plaintext = AESGCM(b64(proof["cek"])).decrypt(b64(envelope["nonce"]), b64(envelope["ciphertext"]), aad(envelope))
        payload_bytes, signature = plain_parts(plaintext)
        fields = signed_payload(payload_bytes)
    except (InvalidTag, ValueError) as error:
        raise ProofError(2, "la CEK ne déchiffre pas ce message, ou son contenu est illisible") from error

    # Étape 3 : champs signés égaux à ceux de l'enveloppe.
    expected = {
        "v": envelope["v"],
        "suite": envelope["suite"],
        "messageId": envelope["messageId"],
        "conversationId": envelope["conversationId"],
        "senderId": envelope["senderId"],
        "senderCertSerial": b64(envelope["senderCertSerial"]),
    }
    for field, value in expected.items():
        if fields[field] != value:
            raise ProofError(3, f"{field} signé différent de celui de l'enveloppe")
    if fields["v"] != VERSION or fields["suite"] not in SUITES:
        raise ProofError(3, "version ou suite inconnue")

    # Étape 4 : certificat de l'émetteur, valable et non révoqué à serverReceivedAt.
    revocations = read_crl(crl, authority) if crl is not None else None
    certificate = proof["senderCertificate"]
    ik = check_certificate(
        certificate, authority, envelope["senderId"], b64(envelope["senderCertSerial"]), received_at, revocations, 4
    )

    # Étape 5 : signature de l'émetteur sur SignedPayload.
    if not ed25519_ok(ik, payload_bytes, signature):
        raise ProofError(5, "signature de l'émetteur invalide")

    # Étape 6 : chaque accusé, par le certificat de son destinataire (ADR 0049, décision 15), sur ce SignedPayload.
    payload_hash = hashlib.sha256(payload_bytes).digest()
    receipts = []
    listed = proof.get("receipts", [])
    if not isinstance(listed, list):
        raise ValueError("accusés attendus en liste")
    for receipt in listed:
        at = millis(receipt["at"])
        iso(at)
        if integer(receipt["kind"]) not in KINDS:
            raise ProofError(6, "type d'accusé inconnu")
        recipient = receipt["recipientId"]
        uuid(recipient)
        # ADR 0049, décision 19 : un accusé tient à son message, signé par un destinataire autre que l'émetteur, au
        # plus tôt à son arrivée.
        if recipient == envelope["senderId"] or recipient not in fields["recipientIds"]:
            raise ProofError(6, "accusé d'un compte qui n'est pas destinataire du message")
        if at < received_at:
            raise ProofError(6, "accusé daté avant l'arrivée du message")
        recipient_ik = check_certificate(
            receipt["recipientCertificate"],
            authority,
            receipt["recipientId"],
            b64(receipt["recipientCertSerial"]),
            at,
            revocations,
            6,
        )
        if receipt["messageId"] != envelope["messageId"] or receipt["conversationId"] != envelope["conversationId"]:
            raise ProofError(6, "accusé d'un autre message")
        if b64(receipt["payloadHash"]) != payload_hash:
            raise ProofError(6, "l'accusé porte sur un autre SignedPayload")
        receipt_bytes = structure(
            "SEAL-receipt-v1",
            u8(receipt["kind"]),
            uuid(receipt["messageId"]),
            uuid(receipt["conversationId"]),
            uuid(receipt["recipientId"]),
            raw(b64(receipt["recipientCertSerial"])),
            raw(b64(receipt["payloadHash"])),
            u64(at),
        )
        if not ed25519_ok(recipient_ik, receipt_bytes, b64(receipt["signature"])):
            raise ProofError(6, "signature d'un accusé invalide")
        receipts.append((recipient, KINDS[receipt["kind"]], at))

    # Étape 7 : ce que la preuve établit.
    return Verdict(
        certificate["username"],
        envelope["senderId"],
        fields["recipientIds"],
        received_at,
        fields["body"],
        receipts,
        fingerprint(authority),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Vérifie une preuve SEAL hors ligne (CDC 9, NR-07).")
    parser.add_argument("proof", type=Path, help="fichier seal-preuve-….json")
    parser.add_argument("--crl", type=Path, help="liste de révocation (GET /api/v1/pki/crl)")
    parser.add_argument(
        "--ca-fingerprint", help="empreinte SHA-256 de la clé de l'Autorité SEAL, prise hors de la preuve (KEY-10)"
    )
    arguments = parser.parse_args(argv)
    try:
        proof = json.loads(arguments.proof.read_text(encoding="utf-8"))
        crl = json.loads(arguments.crl.read_text(encoding="utf-8")) if arguments.crl is not None else None
        anchored = arguments.ca_fingerprint is not None
        print(verify(proof, crl, arguments.ca_fingerprint).describe(anchored))
        return 0 if anchored else 3
    except ProofError as error:
        print(f"Preuve refusée. {error}", file=sys.stderr)
        return 1
    except Exception as error:  # noqa: BLE001  A10 : toute autre erreur rend la preuve illisible (code 2), jamais valide.
        print(f"Preuve illisible : {printable(type(error).__name__ + ' ' + str(error))}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
