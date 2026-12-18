package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.server.RequestPath;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.util.ServletRequestPathUtils;

/**
 * ADR 0061 (décision 5), A01 : une adresse de page ({@link ClientPages}) n'est ouverte à tous que si le gestionnaire
 * générique des pages la traite. Une route d'un autre contrôleur au chemin voisin (documentation OpenAPI, route à
 * venir) garde ainsi sa propre règle, jamais ouverte par ce motif.
 */
@Component
public class ClientPageMatcher implements RequestMatcher {

    private final ObjectProvider<RequestMappingHandlerMapping> mappings;

    public ClientPageMatcher(
            @Qualifier("requestMappingHandlerMapping") ObjectProvider<RequestMappingHandlerMapping> mappings) {
        this.mappings = mappings;
    }

    @Override
    public boolean matches(HttpServletRequest request) {
        return ClientPages.matches(request) && handledByOtherPage(request);
    }

    private boolean handledByOtherPage(HttpServletRequest request) {
        RequestPath previous = ServletRequestPathUtils.hasParsedRequestPath(request)
                ? ServletRequestPathUtils.getParsedRequestPath(request)
                : null;
        ServletRequestPathUtils.parseAndCache(request);
        try {
            HandlerExecutionChain chain = mappings.getObject().getHandler(request);
            return chain != null
                    && chain.getHandler() instanceof HandlerMethod method
                    && method.getBeanType().equals(ClientRoutesController.class)
                    && method.getMethod().getName().equals(ClientRoutesController.OTHER_PAGE);
        } catch (Exception lookupFailed) {
            // A10 : un échec de la recherche ne rend jamais la page publique.
            return false;
        } finally {
            if (previous == null) {
                ServletRequestPathUtils.clearParsedRequestPath(request);
            } else {
                ServletRequestPathUtils.setParsedRequestPath(previous, request);
            }
        }
    }
}
