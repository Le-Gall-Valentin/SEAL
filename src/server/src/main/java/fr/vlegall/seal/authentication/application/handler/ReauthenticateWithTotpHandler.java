package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.application.port.in.ReauthenticateWithTotpUseCase;
import fr.vlegall.seal.authentication.domain.port.out.SecondFactorPort;
import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;

@ApplicationService
public class ReauthenticateWithTotpHandler implements ReauthenticateWithTotpUseCase {

    private final SecondFactorPort secondFactor;

    public ReauthenticateWithTotpHandler(SecondFactorPort secondFactor) {
        this.secondFactor = secondFactor;
    }

    /**
     * AUTH-55 : le TOTP compte comme facteur du mode sudo (ADR 0055). Pas de transaction ici : {@code mfa} vérifie le
     * code et retient son pas dans la sienne.
     */
    @Override
    public boolean reauthenticate(UserId user, String code) {
        return secondFactor.verifyTotp(user, code);
    }
}
