package fr.vlegall.seal.authentication.domain.model;

import java.util.Comparator;
import java.util.HashSet;
import java.util.List;

/**
 * Méthodes de connexion d'un compte (ADR 0035, point 2) : un mot de passe ou non, et les fournisseurs liés, configurés
 * ou non (ACC-04 doit pouvoir délier), dans l'ordre des boutons de la maquette, avec leur courriel et leur date de
 * liaison (ADR 0055). L'écran Paramètres en tire la ré-authentification qu'il propose (AUTH-55).
 */
public record LoginMethods(boolean passwordSet, List<LinkedIdentity> identities) {

    /** @throws IllegalArgumentException si un fournisseur est répété : un compte n'a qu'une liaison par fournisseur */
    public LoginMethods {
        if (new HashSet<>(identities.stream().map(LinkedIdentity::provider).toList()).size() != identities.size()) {
            throw new IllegalArgumentException("fournisseur répété");
        }
        identities = List.copyOf(identities.stream()
                .sorted(Comparator.comparing(LinkedIdentity::provider))
                .toList());
    }

    /** Les fournisseurs liés, dans l'ordre des boutons. */
    public List<OAuthProvider> providers() {
        return identities.stream().map(LinkedIdentity::provider).toList();
    }

    /** ACC-04 : nombre de méthodes de connexion, mot de passe compris. */
    public int count() {
        return identities.size() + (passwordSet ? 1 : 0);
    }
}
