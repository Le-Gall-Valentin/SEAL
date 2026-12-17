package fr.vlegall.seal.authentication.application.handler;

import static org.assertj.core.api.Assertions.assertThat;

import fr.vlegall.seal.authentication.domain.model.SecurityEventEntry;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.UserId;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ListSecurityEventsHandlerTest {

    @Test
    @DisplayName("ACC-08, SEC-03 : le journal lu est celui du compte de la session, borné par le curseur et la limite")
    void acc08ReadsTheSessionAccountJournal() {
        UserId user = new UserId(UUID.randomUUID());
        UUID before = UUID.randomUUID();
        SecurityEventEntry entry =
                new SecurityEventEntry(UUID.randomUUID(), "LOGOUT", Instant.EPOCH, null, null, null, null);
        List<String> reads = new ArrayList<>();
        ListSecurityEventsHandler handler = new ListSecurityEventsHandler((who, cursor, limit) -> {
            reads.add(who + "|" + cursor.orElseThrow() + "|" + limit);
            return new Page<>(List.of(entry), Optional.empty());
        });

        Page<SecurityEventEntry> page = handler.list(user, Optional.of(before), 20);

        assertThat(page.items()).containsExactly(entry);
        assertThat(reads).containsExactly(user + "|" + before + "|20");
    }
}
