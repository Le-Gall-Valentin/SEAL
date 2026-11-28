package fr.vlegall.seal.conversations.infrastructure.web;

import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.Page;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.conversations.application.port.in.ConversationMessagesQuery;
import fr.vlegall.seal.conversations.application.port.in.ReadPointerUseCase;
import fr.vlegall.seal.conversations.domain.model.ConversationId;
import fr.vlegall.seal.conversations.infrastructure.web.dto.MessagesPageView;
import fr.vlegall.seal.conversations.infrastructure.web.dto.ReadBody;
import fr.vlegall.seal.security.web.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.PositiveOrZero;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * CNV-05, CNV-08 en P0 (ADR 0043, point 8 ; ADR 0046) : historique et pointeur de lecture d'une conversation,
 * réservés à la session complète dans {@code SecurityConfig} ; l'appartenance est vérifiée par les handlers (CNV-06).
 */
@RestController
@RequestMapping("/api/v1/conversations/{id}")
public class ConversationMessagesController {

    private final ConversationMessagesQuery messages;
    private final ReadPointerUseCase pointers;

    public ConversationMessagesController(ConversationMessagesQuery messages, ReadPointerUseCase pointers) {
        this.messages = messages;
        this.pointers = pointers;
    }

    /** CNV-05 : {@code before} ou {@code after}, pas les deux ; sans curseur, les derniers messages. */
    @GetMapping("/messages")
    public MessagesPageView history(
            @CurrentUser UserId user,
            @PathVariable UUID id,
            @RequestParam Optional<@PositiveOrZero Long> before,
            @RequestParam Optional<@PositiveOrZero Long> after,
            @RequestParam(defaultValue = "50") @Min(1) @Max(Page.MAX_LIMIT) int limit) {
        if (before.isPresent() && after.isPresent()) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "before", "after");
        }
        return MessagesPageView.of(
                messages.page(user, new ConversationId(id), optional(before), optional(after), limit));
    }

    /** CNV-08 en P0 : 204 ; le pointeur ne recule jamais. */
    @PostMapping("/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void read(@CurrentUser UserId user, @PathVariable UUID id, @Valid @RequestBody ReadBody body) {
        pointers.markRead(user, new ConversationId(id), body.upToServerSeq());
    }

    private static OptionalLong optional(Optional<Long> value) {
        return value.map(OptionalLong::of).orElseGet(OptionalLong::empty);
    }
}
