#!/usr/bin/env python3
"""Tests du vérificateur indépendant (NR-07, ADR 0049), sur vectors/proof.json et vectors/proof-forgeries.json.

Usage, depuis src/protocol : python3 tools/test_verify_proof.py
"""

from __future__ import annotations

import io
import json
import copy
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import verify_proof  # noqa: E402  (le vérificateur testé, sans rien de SEAL ni de gen_vectors.py)

VECTORS = Path(__file__).resolve().parent.parent / "vectors"
# KEY-10 : empreinte de l'Autorité des vecteurs (identity.json, section authority).
CA_FINGERPRINT = json.loads((VECTORS / "identity.json").read_text(encoding="utf-8"))["authority"]["fingerprint"]


def load(name: str) -> dict:
    return json.loads((VECTORS / name).read_text(encoding="utf-8"))


class VerifyProofTest(unittest.TestCase):
    def test_nr07_valid_proof_names_author_recipients_date_text_and_receipts(self) -> None:
        verdict = verify_proof.verify(load("proof.json"))

        self.assertEqual(verdict.author, "valentin.dupont")
        self.assertEqual(verdict.received_at, load("proof.json")["timestampToken"]["serverReceivedAt"])
        self.assertIn("UQAC", verdict.body)
        self.assertEqual([kind for _, kind, _ in verdict.receipts], ["DELIVERED", "READ"])

    def test_msg50_proof_of_an_xwing_message_is_accepted(self) -> None:
        """MSG-50, MSG-51 : la preuve d'un message X-Wing se vérifie comme les autres ; la signature reste Ed25519."""
        proof = load("xwing.json")["proof"]
        verdict = verify_proof.verify(proof)
        self.assertEqual(verdict.author, "valentin.dupont")
        self.assertIn("UQAC", verdict.body)
        self.assertEqual(proof["envelope"]["suite"], "SEAL1-XWING-A256GCM-ED25519")

    def test_msg50_a_suite_changed_after_timestamping_is_refused_at_step_1(self) -> None:
        """Une autre suite change l'empreinte de l'enveloppe : le jeton d'horodatage la refuse dès l'étape 1."""
        proof = copy.deepcopy(load("xwing.json")["proof"])
        proof["envelope"]["suite"] = "SEAL1-MLKEM-A256GCM-ED25519"
        with self.assertRaises(verify_proof.ProofError) as refused:
            verify_proof.verify(proof)
        self.assertEqual(refused.exception.step, 1)

    def test_msg50_an_unknown_suite_signed_and_timestamped_is_refused_at_step_3(self) -> None:
        """Signée, horodatée et annoncée par l'enveloppe, une suite inconnue reste refusée : contrôle de SUITES."""
        forgery = next(f for f in load("proof-forgeries.json")["forgeries"] if f["name"].startswith("suite inconnue"))
        self.assertNotIn(forgery["proof"]["envelope"]["suite"], verify_proof.SUITES)
        with self.assertRaises(verify_proof.ProofError) as refused:
            verify_proof.verify(forgery["proof"])
        self.assertEqual(refused.exception.step, 3)
        self.assertTrue(str(refused.exception).endswith("version ou suite inconnue"))

    def test_nr07_each_forgery_is_refused_at_its_step(self) -> None:
        forgeries = load("proof-forgeries.json")["forgeries"]
        self.assertEqual(sorted({forgery["step"] for forgery in forgeries}), [1, 2, 3, 4, 5, 6])
        for forgery in forgeries:
            with self.subTest(forgery["name"]):
                with self.assertRaises(verify_proof.ProofError) as refused:
                    verify_proof.verify(forgery["proof"], forgery.get("crl"))
                self.assertEqual(refused.exception.step, forgery["step"])

    def test_nr07_command_line_exit_codes(self) -> None:
        output = io.StringIO()
        with redirect_stdout(output):
            self.assertEqual(verify_proof.main([str(VECTORS / "proof.json"), "--ca-fingerprint", CA_FINGERPRINT]), 0)
        self.assertIn("Preuve valide.", output.getvalue())

        # Sans ancre prise hors de la preuve, la preuve n'est que cohérente (code 3), jamais dite valide.
        unanchored = io.StringIO()
        with redirect_stdout(unanchored):
            self.assertEqual(verify_proof.main([str(VECTORS / "proof.json")]), 3)
        self.assertIn("Autorité non confirmée", unanchored.getvalue())
        self.assertNotIn("Preuve valide.", unanchored.getvalue())

        errors = io.StringIO()
        with redirect_stderr(errors):
            self.assertEqual(verify_proof.main([str(VECTORS / "proof-forgeries.json")]), 2)
        self.assertIn("Preuve illisible", errors.getvalue())


class TrustAnchorTest(unittest.TestCase):
    def test_nr07_a_proof_under_another_authority_is_refused_when_the_fingerprint_is_given(self) -> None:
        with self.assertRaises(verify_proof.ProofError) as refused:
            verify_proof.verify(load("proof.json"), None, "00" * 32)
        self.assertEqual(refused.exception.step, 1)
        self.assertEqual(verify_proof.verify(load("proof.json"), None, CA_FINGERPRINT.lower()).author, "valentin.dupont")

    def test_nr07_control_and_direction_characters_are_escaped_in_the_output(self) -> None:
        shown = verify_proof.printable("ok\x1b[2J\u202eevil\u200d")

        self.assertEqual(shown, "ok\\u001b[2J\\u202eevil\u200d")

    def test_nr07_line_and_paragraph_separators_are_escaped_in_the_output(self) -> None:
        self.assertEqual(verify_proof.printable("a\u2028b\u2029c"), "a\\u2028b\\u2029c")

    def test_nr07_only_the_canonical_lowercase_uuid_is_read(self) -> None:
        canonical = "0192f7a1-ffff-7000-8000-00000000a11c"
        self.assertEqual(len(verify_proof.uuid(canonical)), 16)
        for variant in ("\r" + canonical[1:], " " + canonical, canonical.upper(), "urn:uuid:" + canonical,
                        "{" + canonical + "}", canonical.replace("-", ""), 42):
            with self.subTest(repr(variant)), self.assertRaises(ValueError):
                verify_proof.uuid(variant)


class MalformedProofTest(unittest.TestCase):
    """A10, PROTOCOL.md 11 : une preuve mal formée est illisible (code 2), jamais une étape refusée ni une preuve valide."""

    def run_main(self, document: object) -> int:
        with tempfile.NamedTemporaryFile("w", suffix=".json", encoding="utf-8", delete=False) as handle:
            handle.write(document if isinstance(document, str) else json.dumps(document))
        errors = io.StringIO()
        with redirect_stderr(errors), redirect_stdout(io.StringIO()):
            code = verify_proof.main([handle.name, "--ca-fingerprint", CA_FINGERPRINT])
        Path(handle.name).unlink()
        return code

    def altered(self, change) -> dict:
        proof = copy.deepcopy(load("proof.json"))
        change(proof)
        return proof

    def test_nr07_malformed_documents_exit_with_code_2(self) -> None:
        cases = {
            "tableau au lieu d'un objet": [],
            "imbrication profonde": "[" * 100_000 + "]" * 100_000,
            "type d'accusé booléen": self.altered(lambda proof: proof["receipts"][0].update(kind=True)),
            "date d'accusé hors des dates représentables": self.altered(
                lambda proof: proof["receipts"][0].update(at=2**63)
            ),
            "identifiant d'accusé qui n'est pas une chaîne": self.altered(
                lambda proof: proof["receipts"][0].update(recipientId=["x"])
            ),
            "accusés qui ne sont pas une liste": self.altered(lambda proof: proof.update(receipts={"a": 1})),
        }
        for name, document in cases.items():
            with self.subTest(name):
                self.assertEqual(self.run_main(document), 2)

    def test_nr07_a_boolean_token_rank_is_an_unreadable_token_at_step_1(self) -> None:
        proof = self.altered(lambda proof: proof["timestampToken"].update(serverSeq=True))
        with self.assertRaises(verify_proof.ProofError) as refused:
            verify_proof.verify(proof)
        self.assertEqual(refused.exception.step, 1)

    def test_nr07_unknown_receipt_kind_is_refused_at_step_6(self) -> None:
        proof = self.altered(lambda proof: proof["receipts"][0].update(kind=3))
        with self.assertRaises(verify_proof.ProofError) as refused:
            verify_proof.verify(proof)
        self.assertEqual(refused.exception.step, 6)


if __name__ == "__main__":
    unittest.main(verbosity=2)
