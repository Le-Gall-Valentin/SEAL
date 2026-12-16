package fr.vlegall.seal.friends.infrastructure.web;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.web.PageView;
import fr.vlegall.seal.friends.infrastructure.web.dto.ReceivedInvitationView;
import fr.vlegall.seal.friends.infrastructure.web.dto.SentInvitationView;
import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * API-03, ADR 0057 (audit de la PR 2, B6) : les deux pages d'invitations, déclarées pour la seule spécification, ont
 * exactement la forme de {@link PageView}, que sert vraiment {@code GET /friend-requests}.
 */
@DisplayName("API-03 : pages d'invitations de la spécification, de la forme de PageView")
class InvitationPagesTest {

    private static List<String> shape(Class<?> page) {
        return Arrays.stream(page.getRecordComponents())
                .map(component ->
                        component.getName() + ":" + component.getType().getName())
                .toList();
    }

    private static List<String> elementTypes(Class<?> page) {
        return Arrays.stream(page.getRecordComponents())
                .map(RecordComponent::getGenericType)
                .map(Object::toString)
                .toList();
    }

    @Test
    @DisplayName("API-03 : mêmes composants, dans le même ordre, que PageView")
    void api03PagesMirrorPageView() {
        assertThat(shape(FriendRequestsController.ReceivedInvitationsPage.class))
                .isEqualTo(shape(PageView.class));
        assertThat(shape(FriendRequestsController.SentInvitationsPage.class)).isEqualTo(shape(PageView.class));
    }

    @Test
    @DisplayName("API-03 : chaque page porte la vue de sa direction")
    void api03PagesCarryTheirView() {
        assertThat(elementTypes(FriendRequestsController.ReceivedInvitationsPage.class))
                .first()
                .asString()
                .endsWith(ReceivedInvitationView.class.getName() + ">");
        assertThat(elementTypes(FriendRequestsController.SentInvitationsPage.class))
                .first()
                .asString()
                .endsWith(SentInvitationView.class.getName() + ">");
    }
}
