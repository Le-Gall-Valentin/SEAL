package fr.vlegall.seal.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import fr.vlegall.seal.support.SealIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.UnrecognizedPropertyException;
import tools.jackson.databind.json.JsonMapper;

@SealIntegrationTest
class JsonConfigurationIT {

    @Autowired
    private JsonMapper jsonMapper;

    @Test
    @DisplayName("Section 14 : un champ JSON inconnu est refusé")
    void unknownFieldsAreRefused() {
        assertThatExceptionOfType(UnrecognizedPropertyException.class)
                .isThrownBy(() -> jsonMapper.readValue("{\"name\":\"a\",\"admin\":true}", Probe.class));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"count\":\"5\"}",
                "{\"count\":5.9}",
                "{\"count\":15.0}",
                "{\"flag\":1}",
                "{\"flag\":\"true\"}",
                "{\"level\":0}",
                "{\"name\":1}",
                "{\"name\":true}",
                "{\"name\":\"a\",\"name\":\"b\"}"
            })
    @DisplayName("Section 14, ACC-05 : aucune conversion d'un scalaire vers un autre type, aucune clé en double")
    void scalarsAreNeverCoerced(String json) {
        assertThatExceptionOfType(JacksonException.class).isThrownBy(() -> jsonMapper.readValue(json, Strict.class));
    }

    @Test
    @DisplayName("Section 14 : les valeurs du bon type passent")
    void wellTypedValuesPass() {
        assertThat(jsonMapper.readValue("{\"name\":\"a\",\"count\":5,\"flag\":false,\"level\":\"HIGH\"}", Strict.class))
                .isEqualTo(new Strict("a", 5, false, Level.HIGH));
    }

    record Probe(String name) {}

    enum Level {
        LOW,
        HIGH
    }

    record Strict(String name, Integer count, Boolean flag, Level level) {}
}
