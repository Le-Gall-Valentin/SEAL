package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeQuery;
import java.time.Instant;
import tools.jackson.databind.json.JsonMapper;

@ApplicationService
public class EnvelopeQueryHandler implements EnvelopeQuery {

    private final JsonMapper json;

    public EnvelopeQueryHandler(JsonMapper json) {
        this.json = EnvelopeReader.strict(json);
    }

    @Override
    public EnvelopeHeader read(String envelopeJson, Instant now) {
        return new EnvelopeHeaderView(EnvelopeReader.read(EnvelopeReader.parse(json, envelopeJson), now));
    }
}
