package fr.vlegall.archfixture.alpha.infrastructure.ws;

import fr.vlegall.archfixture.ws.application.port.in.InboundFrameHandler;

/** Permis : une trame se traite dans l'adaptateur ws de son contexte. */
public class AlphaFrame implements InboundFrameHandler {
    @Override
    public String type() {
        return "alpha.do";
    }
}
