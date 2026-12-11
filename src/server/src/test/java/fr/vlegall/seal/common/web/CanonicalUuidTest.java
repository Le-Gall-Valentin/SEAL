package fr.vlegall.seal.common.web;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ADR 0006 : un identifiant n'a qu'une forme, 8-4-4-4-12 en minuscules")
class CanonicalUuidTest {

    @Test
    @DisplayName("ADR 0006 : la forme canonique est lue")
    void adr0006CanonicalFormIsRead() {
        UUID id = UUID.fromString("01a26685-dc7d-75ab-8182-51f3285f29e0");

        assertThat(CanonicalUuid.parse(id.toString())).contains(id);
    }

    @Test
    @DisplayName("ADR 0006, SEC-01 : forme courte, majuscules, accolades, espaces ou vide sont refusés")
    void adr0006OtherFormsAreRefused() {
        for (String value : new String[] {
            "1-2-3-4-5",
            "01A26685-DC7D-75AB-8182-51F3285F29E0",
            "{01a26685-dc7d-75ab-8182-51f3285f29e0}",
            " 01a26685-dc7d-75ab-8182-51f3285f29e0",
            "01a26685dc7d75ab818251f3285f29e0",
            ""
        }) {
            assertThat(CanonicalUuid.parse(value)).as(value).isEmpty();
        }
    }
}
