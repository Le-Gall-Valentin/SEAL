package fr.vlegall.archfixture.alpha.infrastructure.journal;

import fr.vlegall.archfixture.ws.application.port.in.InboundFrameHandler;

/** Contre-exemple : une trame traitée hors d'un adaptateur ws. */
public class StrayFrame implements InboundFrameHandler {
    @Override
    public String type() {
        return "alpha.stray";
    }
}
