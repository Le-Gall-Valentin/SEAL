package fr.vlegall.seal.messaging.application;

import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.messaging.domain.model.MessageException;
import fr.vlegall.seal.messaging.domain.model.VisibleEnvelope;
import fr.vlegall.seal.messaging.domain.model.Wrap;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import tools.jackson.core.JacksonException;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * MSG-21, MSG-25 : lecture stricte de l'enveloppe visible (CDC 7.3, PROTOCOL.md 6.1). Objet aux champs exacts, aucun
 * champ inconnu ; {@code v} entier égal à 1 ; suite connue ; UUID en minuscules ; octets en base64url canonique sans
 * remplissage. Les tailles, le format UUIDv7 et la fenêtre de 5 minutes sont ceux de {@link VisibleEnvelope}. Tout
 * écart lève {@link MessageException.Invalid}, sans détail. Les clés en double sont refusées par le lecteur {@link
 * #strict}, comme par celui des trames (WireFrames).
 */
public final class EnvelopeReader {

    private static final Set<String> ENVELOPE_FIELDS = Set.of(
            "v",
            "suite",
            "messageId",
            "conversationId",
            "senderId",
            "senderCertSerial",
            "nonce",
            "ciphertext",
            "wraps");
    private static final Set<String> WRAP_FIELDS = Set.of("recipientId", "ekId", "enc", "wrappedCek");
    private static final Pattern LOWERCASE_UUID =
            Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private EnvelopeReader() {}

    /** Lecteur JSON strict, comme celui des trames (WireFrames) : clés en double et jetons en trop refusés. */
    public static JsonMapper strict(JsonMapper json) {
        return json.rebuild()
                .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
                .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                .build();
    }

    /** {@code envelopeJson} lu par un lecteur {@link #strict} ; illisible, {@link MessageException.Invalid}. */
    public static JsonNode parse(JsonMapper strict, String envelopeJson) {
        try {
            return strict.readTree(envelopeJson);
        } catch (JacksonException unreadable) {
            throw new MessageException.Invalid();
        }
    }

    /** L'enveloppe, contrôlée à l'heure {@code now} du serveur (MSG-25). */
    public static VisibleEnvelope read(JsonNode node, Instant now) {
        requireFields(node, ENVELOPE_FIELDS);
        JsonNode version = node.get("v");
        if (!version.isIntegralNumber()
                || !version.canConvertToInt()
                || version.intValue() != VisibleEnvelope.VERSION) {
            throw new MessageException.Invalid();
        }
        if (!VisibleEnvelope.SUITE.equals(string(node, "suite"))) {
            throw new MessageException.Invalid();
        }
        JsonNode wrapNodes = node.get("wraps");
        if (!wrapNodes.isArray()) {
            throw new MessageException.Invalid();
        }
        List<Wrap> wraps = new ArrayList<>();
        for (JsonNode wrap : wrapNodes) {
            requireFields(wrap, WRAP_FIELDS);
            wraps.add(new Wrap(
                    uuid(wrap, "recipientId"), bytes(wrap, "ekId"), bytes(wrap, "enc"), bytes(wrap, "wrappedCek")));
        }
        VisibleEnvelope envelope = new VisibleEnvelope(
                uuid(node, "messageId"),
                uuid(node, "conversationId"),
                uuid(node, "senderId"),
                bytes(node, "senderCertSerial"),
                bytes(node, "nonce"),
                bytes(node, "ciphertext"),
                wraps,
                node.toString());
        envelope.requireFresh(now);
        return envelope;
    }

    private static void requireFields(JsonNode node, Set<String> fields) {
        if (node == null
                || !node.isObject()
                || !Set.copyOf(node.propertyNames()).equals(fields)) {
            throw new MessageException.Invalid();
        }
    }

    private static String string(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (!value.isString()) {
            throw new MessageException.Invalid();
        }
        return value.asString();
    }

    private static UUID uuid(JsonNode node, String field) {
        String value = string(node, field);
        if (!LOWERCASE_UUID.matcher(value).matches()) {
            throw new MessageException.Invalid();
        }
        return UUID.fromString(value);
    }

    private static byte[] bytes(JsonNode node, String field) {
        return Base64Url.parse(string(node, field)).orElseThrow(MessageException.Invalid::new);
    }
}
