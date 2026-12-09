package fr.vlegall.seal.authentication.infrastructure.security;

import fr.vlegall.seal.authentication.domain.model.OAuthProvider;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

/**
 * Utilisateur des fournisseurs OIDC, Google et Microsoft (section 5.4 du CDC, AUTH-34) : le service de Spring, dont
 * l'appel à {@code userinfo} est borné dans le temps (A10) — Microsoft n'en a pas, son jeton d'identité suffit —, puis
 * le contrôle de l'identité, pour qu'un refus passe par l'échec du retour OAuth.
 */
final class OidcProviderUserService implements OAuth2UserService<OidcUserRequest, OidcUser> {

    private final OidcUserService users = new OidcUserService();

    OidcProviderUserService() {
        DefaultOAuth2UserService userInfo = new DefaultOAuth2UserService();
        userInfo.setRestOperations(ProviderHttp.restTemplate());
        users.setOauth2UserService(userInfo);
    }

    @Override
    public OidcUser loadUser(OidcUserRequest request) {
        OAuthProvider provider = OAuthProvider.fromRegistrationId(
                        request.getClientRegistration().getRegistrationId())
                .filter(found -> found == OAuthProvider.GOOGLE || found == OAuthProvider.MICROSOFT)
                .orElseThrow(ExternalIdentities::invalid);
        OidcUser user = users.loadUser(request);
        if (user == null) {
            throw ExternalIdentities.invalid();
        }
        ExternalIdentities.from(provider, user);
        return user;
    }
}
