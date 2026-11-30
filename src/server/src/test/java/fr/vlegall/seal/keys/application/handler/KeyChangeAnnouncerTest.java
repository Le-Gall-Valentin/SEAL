package fr.vlegall.seal.keys.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.common.UserId;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("KEY-34, ADR 0046 : annonce d'un certificat émis")
class KeyChangeAnnouncerTest {

    private static final UserId OWNER = user(1);
    private static final UserId FRIEND = user(2);
    private static final UserId MEMBER = user(3);

    private static UserId user(int n) {
        return new UserId(UUID.fromString("0192f7a1-0000-7000-8000-00000000000" + n));
    }

    @Test
    @DisplayName("KEY-34 : amis et membres réunis sans doublon, le titulaire exclu, une seule annonce")
    void key34ContactsAreMergedWithoutTheOwner() {
        List<Set<UserId>> told = new ArrayList<>();
        KeyChangeAnnouncer announcer = new KeyChangeAnnouncer(
                List.of(owner -> Set.of(FRIEND, MEMBER), owner -> Set.of(MEMBER, owner)), (owner, recipients) -> {
                    assertThat(owner).isEqualTo(OWNER);
                    told.add(recipients);
                });

        announcer.certificateIssued(OWNER);

        assertThat(told).containsExactly(Set.of(FRIEND, MEMBER));
    }
}
