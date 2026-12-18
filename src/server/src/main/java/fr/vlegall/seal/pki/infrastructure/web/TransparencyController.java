package fr.vlegall.seal.pki.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.pki.application.port.in.TransparencyQuery;
import fr.vlegall.seal.pki.domain.model.SealCertificate;
import fr.vlegall.seal.pki.infrastructure.web.dto.TransparencyViews.ConsistencyView;
import fr.vlegall.seal.pki.infrastructure.web.dto.TransparencyViews.InclusionView;
import fr.vlegall.seal.pki.infrastructure.web.dto.TransparencyViews.SthView;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * KEY-15, ADR 0059 (décision 2), PROTOCOL.md section 13 : journal de transparence des certificats, pour la session
 * complète comme {@code /pki/ca} et {@code /pki/crl} (SecurityConfig).
 */
@RestController
@RequestMapping("/api/v1/pki/log")
public class TransparencyController {

    private final TransparencyQuery transparency;

    public TransparencyController(TransparencyQuery transparency) {
        this.transparency = transparency;
    }

    @GetMapping("/sth")
    public SthView sth() {
        return SthView.of(transparency.head());
    }

    @GetMapping("/inclusion")
    public InclusionView inclusion(@RequestParam String serial, @RequestParam long treeSize) {
        byte[] decoded = Base64Url.parse(serial)
                .filter(bytes -> bytes.length == SealCertificate.SERIAL_BYTES)
                .orElseThrow(() -> new SealException(ErrorCode.VALIDATION_FAILED, "serial"));
        return InclusionView.of(transparency.inclusion(decoded, treeSize));
    }

    @GetMapping("/consistency")
    public ConsistencyView consistency(@RequestParam long from, @RequestParam long to) {
        return ConsistencyView.of(transparency.consistency(from, to));
    }
}
