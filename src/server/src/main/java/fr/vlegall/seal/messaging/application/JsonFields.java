package fr.vlegall.seal.messaging.application;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Lecture stricte des champs d'une enveloppe ou d'un accusé : champs exacts, UUID en minuscules, octets en base64url
 * canonique. Tout écart lève {@link MessageException.Invalid} (MSG-21, ADR 0049).
 */
public final class JsonFields {

    private static final Pattern LOWERCASE_UUID =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private JsonFields() {}

    public static void requireFields(JsonNode node, Set<String> fields) {
        if (node == null
                || !node.isObject()
                || !Set.copyOf(node.propertyNames()).equals(fields)) {
            throw new MessageException.Invalid();
        }
    }

    public static String string(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (!value.isString()) {
            throw new MessageException.Invalid();
        }
        return value.asString();
    }

    public static UUID uuid(JsonNode node, String field) {
        String value = string(node, field);
        if (!LOWERCASE_UUID.matcher(value).matches()) {
            throw new MessageException.Invalid();
        }
        return UUID.fromString(value);
    }

    public static byte[] bytes(JsonNode node, String field) {
        return Base64Url.parse(string(node, field)).orElseThrow(MessageException.Invalid::new);
    }
}
