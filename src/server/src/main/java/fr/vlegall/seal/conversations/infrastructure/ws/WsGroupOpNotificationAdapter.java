package fr.vlegall.seal.conversations.infrastructure.ws;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.domain.model.SignedGroupOp;
import fr.vlegall.seal.conversations.domain.port.out.GroupOpNotificationPort;
import fr.vlegall.seal.conversations.infrastructure.web.dto.GroupOpView;
import fr.vlegall.seal.ws.application.port.in.NotifyUsersUseCase;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * GRP-10, ADR 0051 (décision 5) : la trame {@code group.op} (CDC 12.2), un élément du journal tel que le rend
 * {@code GET /{id}/ops}, écrit par le mappeur de l'API.
 */
@Component
public class WsGroupOpNotificationAdapter implements GroupOpNotificationPort {

    static final String TYPE = "group.op";

    private final NotifyUsersUseCase notify;
    private final JsonMapper json;

    public WsGroupOpNotificationAdapter(NotifyUsersUseCase notify, JsonMapper json) {
        this.notify = notify;
        this.json = json.rebuild().build(); // copie propre : le mappeur partagé n'est pas exposé (EI_EXPOSE_REP2)
    }

    @Override
    public void announce(Set<UserId> audience, SignedGroupOp op) {
        notify.announce(audience, TYPE, json.valueToTree(GroupOpView.of(op)));
    }
}
