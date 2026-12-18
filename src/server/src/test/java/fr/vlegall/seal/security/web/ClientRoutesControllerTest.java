package fr.vlegall.seal.security.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/** ADR 0061 (décision 5) : le gestionnaire générique des pages, sans la sécurité devant lui. */
class ClientRoutesControllerTest {

    private final ClientRoutesController controller = new ClientRoutesController();

    @Test
    @DisplayName("ADR 0061 (décision 5), TRN-02 : une adresse de page rend le client compilé")
    void adr0061PageForwardsToTheClient() throws Exception {
        assertThat(controller.otherPage(new MockHttpServletRequest("GET", "/nimporte/quoi")))
                .isEqualTo("forward:/index.html");
    }

    @Test
    @DisplayName("ADR 0061 (décision 5), A01 : un fichier que le motif laisse passer est introuvable, jamais le client")
    void a01FileBehindThePatternIsNotFound() {
        assertThatThrownBy(() -> controller.otherPage(new MockHttpServletRequest("GET", "/amis/x.js")))
                .isInstanceOf(NoResourceFoundException.class);
    }
}
