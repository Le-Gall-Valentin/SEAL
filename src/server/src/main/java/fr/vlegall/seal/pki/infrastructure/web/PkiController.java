package fr.vlegall.seal.pki.infrastructure.web;

import fr.vlegall.seal.pki.application.port.in.AuthorityQuery;
import fr.vlegall.seal.pki.application.port.in.RevocationListQuery;
import fr.vlegall.seal.pki.infrastructure.web.dto.AuthorityView;
import fr.vlegall.seal.pki.infrastructure.web.dto.CrlView;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Clé publique de l'Autorité, épinglée par le client au premier usage (KEY-10, KEY-11), et liste de révocation (KEY-13),
 * pour la session complète.
 */
@RestController
@RequestMapping("/api/v1/pki")
public class PkiController {

    private final AuthorityQuery authority;
    private final RevocationListQuery revocations;

    public PkiController(AuthorityQuery authority, RevocationListQuery revocations) {
        this.authority = authority;
        this.revocations = revocations;
    }

    @GetMapping("/ca")
    public AuthorityView ca() {
        return AuthorityView.of(authority.authority());
    }

    /** KEY-13 : liste de révocation signée, pour la session complète comme {@code /ca} (ADR 0049, décision 7). */
    @GetMapping("/crl")
    public CrlView crl() {
        return CrlView.of(revocations.current());
    }
}
