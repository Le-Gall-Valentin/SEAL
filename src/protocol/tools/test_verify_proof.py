#!/usr/bin/env python3
"""Tests du vérificateur indépendant (NR-07, ADR 0049), sur vectors/proof.json et vectors/proof-forgeries.json.

Usage, depuis src/protocol : python3 tools/test_verify_proof.py
"""

from __future__ import annotations

import io
import json
import sys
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


if __name__ == "__main__":
    unittest.main(verbosity=2)
