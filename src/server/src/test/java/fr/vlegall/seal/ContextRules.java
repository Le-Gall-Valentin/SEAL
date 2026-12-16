package fr.vlegall.seal;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import fr.vlegall.seal.common.ApplicationService;
import jakarta.persistence.Entity;
import java.io.Serializable;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.CrossOrigin;

/**
 * Règles de l'ADR 0008 (mise à jour d'après NIDO), construites pour un package racine : appliquées au code de SEAL par
 * {@link ArchitectureTest}, et aux contextes témoins de {@code fr.vlegall.archfixture} par {@link ContextRulesTest},
 * qui prouve que chacune attrape ses contre-exemples. Un contexte est un sous-package direct de la racine, hors
 * packages techniques.
 */
final class ContextRules {

    private static final Set<String> TECHNICAL_PACKAGES = Set.of("common", "security", "crypto");

    private ContextRules() {}

    // Règle 1
    static ArchRule domainIgnoresFrameworks(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..domain..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage(
                        "org.springframework..",
                        "jakarta..",
                        "org.hibernate..",
                        "tools.jackson..",
                        "com.fasterxml.jackson..");
    }

    // Règle 2
    static ArchRule domainDependsOnNothingAbove(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..domain..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage(root + "..application..", root + "..infrastructure..");
    }

    static ArchRule applicationIgnoresInfrastructure(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..application..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage(root + "..infrastructure..");
    }

    // Règle 3
    static ArchRule applicationUsesSpringOnlyForTransactions(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..application..")
                .should()
                .dependOnClassesThat(DescribedPredicate.describe(
                        "appartiennent à Spring, hors org.springframework.transaction",
                        javaClass -> javaClass.getPackageName().startsWith("org.springframework.")
                                && !javaClass.getPackageName().startsWith("org.springframework.transaction")));
    }

    static ArchRule applicationServicesLiveInHandlers(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .areAnnotatedWith(ApplicationService.class)
                .should()
                .resideInAPackage(root + "..application.handler..");
    }

    static ArchRule handlersAreApplicationServices(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..application.handler..")
                .and()
                .haveSimpleNameEndingWith("Handler")
                .should()
                .beAnnotatedWith(ApplicationService.class);
    }

    // Règle 4
    static ArchRule inboundPortsAreInterfaces(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..application.port.in..")
                .should()
                .beInterfaces();
    }

    static ArchRule outboundPortsAreInterfaces(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..domain.port.out..")
                .should()
                .beInterfaces();
    }

    static ArchRule adaptersImplementAnOutboundPort(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..infrastructure..")
                .and()
                .haveSimpleNameEndingWith("Adapter")
                .and()
                .areMetaAnnotatedWith(Component.class)
                .should()
                .implement(DescribedPredicate.describe(
                        "un port de domain/port/out",
                        javaInterface -> javaInterface.getPackageName().contains(".domain.port.out")));
    }

    // Règle 5
    static ArchRule controllersUseOnlyUseCases(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..infrastructure.web..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage(
                        root + "..application.handler..",
                        root + "..infrastructure.persistence..",
                        root + "..domain.port.out..");
    }

    // Règle 6
    static ArchRule entitiesResideInPersistenceEntity(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .areAnnotatedWith(Entity.class)
                .should()
                .resideInAPackage(root + "..infrastructure.persistence.entity..");
    }

    static ArchRule onlyInfrastructureUsesEntities(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + "..infrastructure..")
                .should()
                .dependOnClassesThat()
                .areAnnotatedWith(Entity.class);
    }

    // Règle 7
    static ArchRule contextsTalkThroughInboundPorts(String root) {
        return classes().that(belongToAContext(root)).should(onlyReachOtherContextsThroughInboundPorts(root));
    }

    // Règle 8
    static ArchRule onlyInfrastructureUsesSecurity(String root) {
        return noClasses()
                .that(belongToAContext(root))
                .and()
                .resideOutsideOfPackage(root + "..infrastructure..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage(root + ".security..");
    }

    static ArchRule transversePackagesIgnoreContexts(String root) {
        return noClasses()
                .that()
                .resideInAnyPackage(root + ".common..", root + ".security..", root + ".crypto..")
                .should()
                .dependOnClassesThat(belongToAContext(root));
    }

    static ArchRule cryptoDependsOnlyOnTheJdk(String root) {
        return classes()
                .that()
                .resideInAPackage(root + ".crypto..")
                .should()
                .onlyDependOnClassesThat()
                .resideInAnyPackage(root + ".crypto..", "java..", "javax..");
    }

    // Règle 9 : deux contextes peuvent s'appeler l'un l'autre, chacun par un adaptateur de infrastructure/<autre
    // contexte>/ vers le port d'entrée de l'autre (ADR 0008, mise à jour du 2026-11-08). ArchUnit 1.5 ne compare pas
    // l'origine et la cible d'une même dépendance : la règle ignore donc toute dépendance d'un sous-package
    // d'infrastructure vers un application/port/in, et c'est la règle 7 qui borne ce chemin aux seuls adaptateurs de
    // infrastructure/<autre contexte>/ vers ce contexte. Tout autre cycle reste interdit.
    static ArchRule firstLevelPackagesHaveNoCycles(String root) {
        return slices().matching(root + ".(*)..")
                .should()
                .beFreeOfCycles()
                .ignoreDependency(crossContextAdapter(root), contextUseCase(root));
    }

    /**
     * Classe rangée dans un sous-package de {@code <contexte>/infrastructure/} qui ne porte pas le nom du contexte. Le
     * prédicat ne distingue pas un adaptateur vers un autre contexte d'un contrôleur : la règle 7 borne ce chemin.
     */
    private static DescribedPredicate<JavaClass> crossContextAdapter(String root) {
        return DescribedPredicate.describe("une classe d'un sous-package de infrastructure/", type -> {
            String[] parts = relativePackage(root, type);
            return parts.length >= 3 && parts[1].equals("infrastructure") && !parts[2].equals(parts[0]);
        });
    }

    /** Interface rangée dans {@code <contexte>/application/port/in}. */
    private static DescribedPredicate<JavaClass> contextUseCase(String root) {
        return DescribedPredicate.describe("un cas d'usage de application/port/in", type -> {
            String[] parts = relativePackage(root, type);
            return parts.length >= 4
                    && parts[1].equals("application")
                    && parts[2].equals("port")
                    && parts[3].equals("in");
        });
    }

    private static String[] relativePackage(String root, JavaClass type) {
        String name = type.getPackageName();
        return name.startsWith(root + ".") ? name.substring(root.length() + 1).split("\\.") : new String[0];
    }

    // Règle 10
    static ArchRule clockIsInjected(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .doNotHaveFullyQualifiedName(root + ".common.TimeConfiguration")
                .should()
                .callMethod(Instant.class, "now")
                .orShould()
                .callMethod(LocalDate.class, "now")
                .orShould()
                .callMethod(LocalDateTime.class, "now")
                .orShould()
                .callMethod(ZonedDateTime.class, "now")
                .orShould()
                .callMethod(OffsetDateTime.class, "now")
                .orShould()
                .callMethod(System.class, "currentTimeMillis")
                .orShould()
                .callMethod(Clock.class, "systemUTC")
                .orShould()
                .callMethod(Clock.class, "systemDefaultZone");
    }

    // Règle 11
    static ArchRule configurationPropertiesLiveInCommon(String root) {
        return classes()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .areAnnotatedWith(ConfigurationProperties.class)
                .should()
                .resideInAPackage(root + ".common..");
    }

    // Règle 12
    static ArchRule onlyAuthenticationHandlesPasswords(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".authentication..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage(
                        // Interface et délégation, puis chaque famille d'encodeurs : un appel direct à un encodeur
                        // ne dépend que de son propre package.
                        "org.springframework.security.crypto.password..",
                        "org.springframework.security.crypto.factory..",
                        "org.springframework.security.crypto.argon2..",
                        "org.springframework.security.crypto.bcrypt..",
                        "org.springframework.security.crypto.scrypt..",
                        "org.springframework.security.crypto.password4j..");
    }

    // ADR 0008 (moindre privilège), ADR 0025 (point 17) : AccountLookupQuery livre courriel et mots personnels ; seul
    // authentication en a besoin. Ses types imbriqués (Contact) comptent aussi.
    static ArchRule onlyAuthenticationLooksUpAccounts(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackages(root + ".authentication..", root + ".identity..")
                .should()
                .dependOnClassesThat()
                .haveNameMatching(
                        Pattern.quote(root + ".identity.application.port.in.AccountLookupQuery") + "(\\$.*)?");
    }

    /**
     * NR-03, ADR 0049 : {@code StampMessageUseCase} fait signer par l'Autorité le jeton de son choix ; seul l'adaptateur
     * de messaging, qui vient d'accepter le message, le demande.
     */
    static ArchRule onlyMessagingStampsMessages(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackages(root + ".pki..", root + ".messaging.infrastructure.pki..")
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(root + ".pki.application.port.in.StampMessageUseCase");
    }

    // KEY-34, ADR 0036 : pki émet ou remplace un certificat sans vérifier ni preuve de possession ni mode sudo ;
    // il fait confiance à son seul appelant, l'adaptateur keys/infrastructure/pki, que keys n'atteint qu'après ces
    // contrôles.
    static ArchRule onlyKeysAsksPkiForCertificates(String root) {
        String ports = root + ".pki.application.port.in.";
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackages(root + ".pki..", root + ".keys.infrastructure.pki..")
                .should()
                .dependOnClassesThat()
                .haveNameMatching("(" + Pattern.quote(ports + "IssueCertificateUseCase") + "|"
                        + Pattern.quote(ports + "ReplaceCertificateUseCase") + "|"
                        // ADR 0046 (point 5) : ce port lit tout certificat sans contrôle ; keys décide qui le lit.
                        + Pattern.quote(ports + "CertificateBySerialQuery") + ")(\\$.*)?");
    }

    // ADR 0046 (audit, B6) : les ports de messaging font confiance à leur appelant (serverSeq alloué, appartenance et
    // GRP-05 vérifiés, verrou tenu) ; seul conversations, qui fait ces contrôles, les atteint.
    static ArchRule onlyConversationsReachesMessaging(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackages(root + ".messaging..", root + ".conversations.infrastructure.messaging..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage(root + ".messaging.application.port.in..");
    }

    // TRN-14, ADR 0043 : une trame reçue est un adaptateur entrant ; elle se traite dans infrastructure/ws de son
    // contexte, qui n'appelle que ses propres ports.
    static ArchRule frameHandlersLiveInWsAdapters(String root) {
        return classes()
                .that()
                .implement(root + ".ws.application.port.in.InboundFrameHandler")
                .should()
                .resideInAPackage(root + ".*.infrastructure.ws..");
    }

    // ADR 0026, point 10 : le poivre des mots de passe ne sert qu'au hacheur d'authentication (moindre privilège).
    static ArchRule onlyAuthenticationReadsThePepper(String root) {
        String pepper = root + ".common.PasswordPepper";
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".authentication..")
                .and()
                .doNotHaveFullyQualifiedName(pepper)
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(pepper);
    }

    // AUTH-41, ADR 0055 : la clé serveur SEAL_DATA_KEY ne sert qu'au chiffrement du secret TOTP (moindre privilège).
    static ArchRule onlyMfaReadsTheDataKey(String root) {
        String key = root + ".common.DataKey";
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".mfa..")
                .and()
                .doNotHaveFullyQualifiedName(key)
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(key);
    }

    // Règle 12, complétée par l'ADR 0018
    static ArchRule noDirectBouncyCastle(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage("org.bouncycastle..")
                .because("seul Argon2PasswordEncoder de Spring Security se sert de Bouncy Castle (ADR 0018)");
    }

    // Règle 14
    static ArchRule onlyCommonMailSendsMail(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".common.mail..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage("org.springframework.mail..", "jakarta.mail..")
                .because("un courriel part après la validation de la transaction, par MailDispatcher (ADR 0019)");
    }

    // DATA-05, ADR 0057 (audit de la PR 2, B13)
    static ArchRule onlyCommonPersistenceUsesTheDriver(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".common.persistence..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage("org.postgresql..")
                .because(
                        "seul ApplicationRoleCallback a besoin du pilote, pour l'empreinte SCRAM de seal_app (DATA-05)");
    }

    // Règle 13
    static ArchRule noCors(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage("org.springframework.web.cors..")
                .orShould()
                .dependOnClassesThat()
                .belongToAnyOf(CrossOrigin.class);
    }

    // Règle 15 (mise à jour du 2026-11-20 de l'ADR 0008) : le domaine ne dépend pas du format des sessions ; ce qui s'y
    // garde est un instantané d'infrastructure (ADR 0032). Exceptions et énumérations sont sérialisables par nature.
    static ArchRule domainIsNotSerializable(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..domain..")
                .and()
                .areNotAssignableTo(Throwable.class)
                .and()
                .areNotEnums()
                .should()
                .beAssignableTo(Serializable.class)
                .because("une session garde un instantané d'infrastructure, jamais un objet du domaine (ADR 0032)");
    }

    // Règle 16 (ADR 0034) : seul security.session écrit le contexte de sécurité dans la session. La règle voit les
    // appels
    // et les références de méthode (contexts::saveContext) ; une écriture directe de l'attribut SPRING_SECURITY_CONTEXT
    // dans la session lui échappe, sa constante étant recopiée dans le code compilé.
    static ArchRule onlySecuritySessionStoresTheSecurityContext(String root) {
        return noClasses()
                .that()
                .resideInAPackage(root + "..")
                .and()
                .resideOutsideOfPackage(root + ".security.session..")
                .should()
                .accessTargetWhere(DescribedPredicate.<JavaAccess<?>>describe(
                        "SecurityContextRepository.saveContext",
                        access -> "saveContext".equals(access.getTarget().getName())
                                && access.getTarget().getOwner().isAssignableTo(SecurityContextRepository.class)))
                .because("seul security.session, par SessionEstablisher, écrit le contexte SEAL dans la session :"
                        + " ouverture, élévation et ré-authentification changent l'identifiant et le jeton CSRF"
                        + " (ADR 0007, point 2 ; ADR 0034)");
    }

    private static DescribedPredicate<JavaClass> belongToAContext(String root) {
        return DescribedPredicate.describe(
                "appartiennent à un contexte de " + root,
                javaClass -> contextOf(root, javaClass.getPackageName()).isPresent());
    }

    private static ArchCondition<JavaClass> onlyReachOtherContextsThroughInboundPorts(String root) {
        return new ArchCondition<>(
                "n'atteindre un autre contexte que depuis infrastructure/<autre contexte>, vers son application.port.in") {
            @Override
            public void check(JavaClass origin, ConditionEvents events) {
                String from = contextOf(root, origin.getPackageName()).orElseThrow();
                for (Dependency dependency : origin.getDirectDependenciesFromSelf()) {
                    JavaClass target = dependency.getTargetClass().getBaseComponentType();
                    Optional<String> to = contextOf(root, target.getPackageName());
                    if (to.isEmpty() || to.get().equals(from)) {
                        continue;
                    }
                    boolean allowed = inPackage(
                                    origin.getPackageName(), root + "." + from + ".infrastructure." + to.get())
                            && inPackage(target.getPackageName(), root + "." + to.get() + ".application.port.in");
                    if (!allowed) {
                        events.add(SimpleConditionEvent.violated(dependency, dependency.getDescription()));
                    }
                }
            }
        };
    }

    private static Optional<String> contextOf(String root, String packageName) {
        if (!packageName.startsWith(root + ".")) {
            return Optional.empty();
        }
        String rest = packageName.substring(root.length() + 1);
        int dot = rest.indexOf('.');
        String first = dot < 0 ? rest : rest.substring(0, dot);
        return TECHNICAL_PACKAGES.contains(first) ? Optional.empty() : Optional.of(first);
    }

    private static boolean inPackage(String packageName, String base) {
        return packageName.equals(base) || packageName.startsWith(base + ".");
    }
}
