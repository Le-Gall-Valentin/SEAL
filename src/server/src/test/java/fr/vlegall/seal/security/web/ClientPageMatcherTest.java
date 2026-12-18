package fr.vlegall.seal.security.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.servlet.http.HttpServletRequest;
import java.lang.reflect.Method;
import java.util.Collections;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.util.ServletRequestPathUtils;

/** ADR 0061 (décision 5), A01 : une page n'est publique que si le gestionnaire générique des pages la traite. */
class ClientPageMatcherTest {

    private final RequestMappingHandlerMapping mapping = mock(RequestMappingHandlerMapping.class);

    @SuppressWarnings("unchecked")
    private ClientPageMatcher matcher() {
        ObjectProvider<RequestMappingHandlerMapping> provider = mock(ObjectProvider.class);
        when(provider.getObject()).thenReturn(mapping);
        return new ClientPageMatcher(provider);
    }

    private static HandlerExecutionChain chain(Object bean, String name, Class<?>... parameters) throws Exception {
        Method method = bean.getClass().getDeclaredMethod(name, parameters);
        return new HandlerExecutionChain(new HandlerMethod(bean, method));
    }

    private static MockHttpServletRequest page() {
        return new MockHttpServletRequest("GET", "/autre/route");
    }

    @Test
    @DisplayName("ADR 0061 (décision 5), TRN-02 : traitée par le gestionnaire générique, l'adresse est une page")
    void adr0061GenericHandlerOpensThePage() throws Exception {
        when(mapping.getHandler(any()))
                .thenReturn(chain(new ClientRoutesController(), "otherPage", HttpServletRequest.class));

        assertThat(matcher().matches(page())).isTrue();
    }

    @Test
    @DisplayName("ADR 0061 (décision 5), A01 : la route d'un autre contrôleur au chemin voisin n'est jamais ouverte")
    void a01OtherHandlerKeepsItsOwnRule() throws Exception {
        when(mapping.getHandler(any())).thenReturn(chain(new OtherController(), "route"));

        assertThat(matcher().matches(page())).isFalse();
    }

    @Test
    @DisplayName("A01, A10 : aucun gestionnaire, ou une recherche en échec, ne rendent jamais la page publique")
    void a10NoHandlerOrFailedLookupStaysClosed() throws Exception {
        when(mapping.getHandler(any())).thenReturn(null);
        assertThat(matcher().matches(page())).isFalse();

        when(mapping.getHandler(any())).thenThrow(new IllegalStateException("recherche"));
        assertThat(matcher().matches(page())).isFalse();
    }

    @Test
    @DisplayName("ADR 0061 (décision 5) : la recherche ne laisse aucun attribut sur la requête")
    void adr0061LookupLeavesNoAttribute() throws Exception {
        when(mapping.getHandler(any())).thenAnswer(invocation -> {
            HttpServletRequest seen = invocation.getArgument(0);
            seen.setAttribute("seal.test.correspondance", "posé par la recherche");
            assertThat(ServletRequestPathUtils.hasParsedRequestPath(seen)).isTrue();
            return chain(new ClientRoutesController(), "otherPage", HttpServletRequest.class);
        });
        MockHttpServletRequest request = page();

        assertThat(matcher().matches(request)).isTrue();
        assertThat(Collections.list(request.getAttributeNames())).isEmpty();
    }

    @Test
    @DisplayName("A01 : un POST ou une adresse de l'API ne consultent pas les gestionnaires")
    void a01NonPagesAreRejectedFirst() {
        assertThat(matcher().matches(new MockHttpServletRequest("POST", "/autre/route")))
                .isFalse();
        assertThat(matcher().matches(new MockHttpServletRequest("GET", "/api/v1/x")))
                .isFalse();
    }

    /** Un contrôleur voisin, comme la documentation OpenAPI ou une route à venir. */
    static final class OtherController {
        String route() {
            return "autre";
        }
    }
}
