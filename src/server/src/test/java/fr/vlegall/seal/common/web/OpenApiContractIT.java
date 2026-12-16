package fr.vlegall.seal.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.SealIntegrationTest;
import fr.vlegall.seal.support.TestAccount;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * API-03, ADR 0057 (décision 5) : la spécification OpenAPI, générée par springdoc en développement, est versionnée
 * dans {@code src/protocol/openapi.json} et sert de référence aux types du client. Ce test échoue si elle a changé
 * sans que le fichier suive ; {@code -Dopenapi.write=true} le réécrit.
 */
@SealIntegrationTest
@DisplayName("API-03 : spécification OpenAPI de référence")
class OpenApiContractIT {

    private static final Path SPEC = Path.of("..", "protocol", "openapi.json");

    private static final JsonMapper JSON =
            JsonMapper.builder().enable(SerializationFeature.INDENT_OUTPUT).build();

    @Autowired
    private MockMvc mvc;

    @Autowired
    private RecordingMailSender mail;

    @Test
    @DisplayName("API-03 : un anonyme ne lit pas la spécification, même en développement")
    void api03AnonymousIsRefused() throws Exception {
        mvc.perform(get("/v3/api-docs").secure(true)).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("API-03 : la spécification de /api/v1 est celle de src/protocol/openapi.json")
    void api03SpecificationMatchesTheVersionedFile() throws Exception {
        TestAccount reader = TestAccount.fresh(mvc, mail, "oapi");
        String body = mvc.perform(reader.safe(get("/v3/api-docs")))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        ObjectNode spec = (ObjectNode) JSON.readTree(body);
        // L'adresse du serveur dépend du lancement : elle ne fait pas partie du contrat.
        spec.remove("servers");
        assertThat(spec.get("paths").propertyNames()).allMatch(path -> path.startsWith("/api/v1/"));
        String canonical = JSON.writeValueAsString(spec) + "\n";

        if (Boolean.getBoolean("openapi.write")) {
            Files.writeString(SPEC, canonical, StandardCharsets.UTF_8);
        }
        JsonNode schemas = spec.get("components").get("schemas");
        // L'enveloppe est servie telle quelle, en objet JSON (@JsonRawValue), pas en chaîne.
        assertThat(schemas.get("MessageView")
                        .get("properties")
                        .get("envelope")
                        .get("type")
                        .asString())
                .isEqualTo("object");
        // Les invitations reçues et envoyées ont chacune leur page typée.
        assertThat(schemas.has("ReceivedInvitationView")).isTrue();
        JsonNode versioned = JSON.readTree(Files.readString(SPEC, StandardCharsets.UTF_8));
        assertThat(spec)
                .as("src/protocol/openapi.json est à régénérer : ./mvnw verify -Dit.test=OpenApiContractIT"
                        + " -Dopenapi.write=true")
                .isEqualTo(versioned);
    }
}
