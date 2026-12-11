package fr.vlegall.seal.conversations.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.OptionalLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("CNV-04, CNV-07 : fenêtre de lecture d'un membre")
class ReadStateTest {

    @Test
    @DisplayName("CNV-04 : un membre actif voit tout, et ses non-lus partent de son pointeur")
    void cnv04ActiveMember() {
        ReadState state = new ReadState(3, 7);
        assertThat(state.left()).isFalse();
        assertThat(state.ceilingSeq()).isEqualTo(Long.MAX_VALUE);
        assertThat(state.unreadFloorSeq()).isEqualTo(7);
    }

    @Test
    @DisplayName("CNV-07, ADR 0056 (décision 23) : un ancien membre voit jusqu'à son départ, sans aucun non-lu")
    void cnv07FormerMemberHasNothingUnread() {
        ReadState state = new ReadState(3, 4, OptionalLong.of(9));
        assertThat(state.left()).isTrue();
        assertThat(state.ceilingSeq()).isEqualTo(9);
        assertThat(state.unreadFloorSeq()).isEqualTo(9);
    }
}
