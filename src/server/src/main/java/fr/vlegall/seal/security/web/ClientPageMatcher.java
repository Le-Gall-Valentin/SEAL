package fr.vlegall.seal.security.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerExecutionChain;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.web.util.ServletRequestPathUtils;

/**
 * ADR 0061 (décision 5), A01 : une adresse de page ({@link ClientPages}) n'est ouverte à tous que si le gestionnaire
 * générique des pages, celui du motif {@link ClientPages#PATTERN}, la traite. Une route d'un autre contrôleur au chemin
 * voisin (documentation OpenAPI, route à venir) garde ainsi sa propre règle, jamais ouverte par ce motif. Seules les
 * correspondances des contrôleurs annotés sont consultées : les ressources statiques n'ouvrent rien.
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
        return ClientPages.matches(request) && handledByOtherPage(new IsolatedRequest(request));
    }

    private boolean handledByOtherPage(HttpServletRequest request) {
        ServletRequestPathUtils.parseAndCache(request);
        try {
            HandlerExecutionChain chain = mappings.getObject().getHandler(request);
            return chain != null && chain.getHandler() instanceof HandlerMethod method && isOtherPage(method);
        } catch (Exception lookupFailed) {
            // A10 : un échec de la recherche ne rend jamais la page publique.
            return false;
        }
    }

    private static boolean isOtherPage(HandlerMethod method) {
        GetMapping mapping = method.getMethodAnnotation(GetMapping.class);
        return method.getBeanType().equals(ClientRoutesController.class)
                && mapping != null
                && List.of(mapping.value()).contains(ClientPages.PATTERN);
    }

    /**
     * La requête vue par la recherche : ses attributs (chemin analysé, motif retenu, variables) restent dans cette
     * enveloppe, sans toucher la requête qui poursuit son chemin.
     */
    private static final class IsolatedRequest extends HttpServletRequestWrapper {

        private final Map<String, Object> written = new HashMap<>();
        private final Set<String> removed = new HashSet<>();

        IsolatedRequest(HttpServletRequest request) {
            super(request);
        }

        @Override
        public Object getAttribute(String name) {
            if (written.containsKey(name)) {
                return written.get(name);
            }
            return removed.contains(name) ? null : super.getAttribute(name);
        }

        @Override
        public Enumeration<String> getAttributeNames() {
            Set<String> names = new HashSet<>(Collections.list(super.getAttributeNames()));
            names.removeAll(removed);
            names.addAll(written.keySet());
            return Collections.enumeration(new ArrayList<>(names));
        }

        @Override
        public void setAttribute(String name, Object value) {
            if (value == null) {
                removeAttribute(name);
                return;
            }
            removed.remove(name);
            written.put(name, value);
        }

        @Override
        public void removeAttribute(String name) {
            written.remove(name);
            removed.add(name);
        }
    }
}
