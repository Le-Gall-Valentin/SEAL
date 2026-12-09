package fr.vlegall.seal.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

/**
 * Compte au TOTP actif (AUTH-40 à AUTH-44) : {@code session} est la session qui l'a activé, renommée et dotée du
 * facteur TOTP (ADR 0055).
 */
public record TotpAccount(TestAccount account, String secret, List<String> recoveryCodes, Cookie session) {

    public TotpAccount {
        recoveryCodes = List.copyOf(recoveryCodes);
    }

    /** Active le TOTP depuis la session du compte, encore en mode sudo. */
    public static TotpAccount enable(MockMvc mvc, TestAccount account, Clock clock) throws Exception {
        String secret = AuthClient.body(mvc.perform(account.unsafe(post("/api/v1/account/totp/setup"), null))
                        .andExpect(status().isOk())
                        .andReturn())
                .get("secret")
                .asString();
        MvcResult enabled = mvc.perform(account.unsafe(
                        post("/api/v1/account/totp/enable"), Map.of("code", TotpCodes.at(secret, clock.instant(), 0))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode body = AuthClient.body(enabled);
        List<String> codes = new ArrayList<>();
        body.get("recoveryCodes").forEach(node -> codes.add(node.asString()));
        return new TotpAccount(account, secret, codes, AuthClient.sessionOf(enabled));
    }

    /** Code TOTP du pas qui contient l'instant de {@code clock}, décalé de {@code offset} pas. */
    public String code(Clock clock, long offset) {
        return TotpCodes.at(secret, clock.instant(), offset);
    }
}
