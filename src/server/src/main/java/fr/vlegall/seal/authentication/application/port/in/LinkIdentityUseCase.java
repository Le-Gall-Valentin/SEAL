package fr.vlegall.seal.authentication.application.port.in;

import fr.vlegall.seal.authentication.domain.model.ExternalIdentity;
import fr.vlegall.seal.authentication.domain.model.IdentityLink;
import fr.vlegall.seal.authentication.domain.model.LinkStart;
import fr.vlegall.seal.common.UserId;

/** ACC-04, ADR 0055 : lier un fournisseur au compte, par un aller-retour OAuth en mode liaison. */
public interface LinkIdentityUseCase {

    /** En mode sudo : le départ est-il permis vers ce fournisseur ({@code registrationId}) ? */
    LinkStart begin(UserId user, String registrationId);

    /** Au retour : lie l'identité revenue du fournisseur au compte, et le journalise. */
    IdentityLink link(UserId user, ExternalIdentity identity);
}
