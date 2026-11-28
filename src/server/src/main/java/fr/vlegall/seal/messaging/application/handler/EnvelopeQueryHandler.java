package fr.vlegall.seal.messaging.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.messaging.application.EnvelopeReader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeHeader;
import fr.vlegall.seal.messaging.application.port.in.EnvelopeQuery;
import java.time.Instant;
import tools.jackson.databind.JsonNode;

@ApplicationService
public class EnvelopeQueryHandler implements EnvelopeQuery {

    @Override
    public EnvelopeHeader read(JsonNode envelope, Instant now) {
        return new EnvelopeHeaderView(EnvelopeReader.read(envelope, now));
    }
}
