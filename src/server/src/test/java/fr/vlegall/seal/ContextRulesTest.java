package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchRule;
import fr.vlegall.archfixture.alpha.application.handler.AlphaHandler;
import fr.vlegall.archfixture.alpha.application.port.in.AlphaUseCase;
import fr.vlegall.archfixture.alpha.domain.model.AlphaException;
import fr.vlegall.archfixture.alpha.domain.model.AlphaKind;
import fr.vlegall.archfixture.alpha.domain.model.AlphaThing;
import fr.vlegall.archfixture.alpha.domain.port.out.AlphaStore;
import fr.vlegall.archfixture.alpha.infrastructure.beta.BetaAdapter;
import fr.vlegall.archfixture.alpha.infrastructure.journal.JournalAdapter;
import fr.vlegall.archfixture.alpha.infrastructure.persistence.adapter.AlphaStoreAdapter;
import fr.vlegall.archfixture.alpha.infrastructure.persistence.entity.AlphaEntity;
import fr.vlegall.archfixture.alpha.infrastructure.persistence.repository.AlphaJpaRepository;
import fr.vlegall.archfixture.alpha.infrastructure.web.ControllerUsingUseCase;
import fr.vlegall.archfixture.alpha.infrastructure.ws.AlphaFrame;
import fr.vlegall.archfixture.authentication.infrastructure.HashingAdapter;
import fr.vlegall.archfixture.authentication.infrastructure.identity.AccountLookupAdapter;
import fr.vlegall.archfixture.authentication.infrastructure.security.PepperedHasher;
import fr.vlegall.archfixture.beta.application.port.in.BetaUseCase;
import fr.vlegall.archfixture.beta.infrastructure.alpha.AlphaAdapter;
import fr.vlegall.archfixture.common.FixtureProperties;
import fr.vlegall.archfixture.common.TimeConfiguration;
import fr.vlegall.archfixture.common.mail.FixtureMailer;
import fr.vlegall.archfixture.common.persistence.FixtureRoleSetup;
import fr.vlegall.archfixture.conversations.infrastructure.messaging.StoringBridge;
import fr.vlegall.archfixture.crypto.PureCrypto;
import fr.vlegall.archfixture.keys.infrastructure.pki.CertificationAdapter;
import fr.vlegall.archfixture.messaging.infrastructure.pki.StampingAdapter;
import fr.vlegall.archfixture.mfa.infrastructure.crypto.SecretSealing;
import fr.vlegall.archfixture.security.FixtureJournal;
import fr.vlegall.archfixture.security.session.FixtureSessionWriter;
import fr.vlegall.archfixture.ws.application.port.in.InboundFrameHandler;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Les règles de l'ADR 0008 attrapent bien ce qu'elles doivent attraper : appliquées aux contextes témoins de
 * {@code fr.vlegall.archfixture}, chaque règle signale ses contre-exemples et laisse passer les cas permis.
 */
class ContextRulesTest {

    private static final String ROOT = "fr.vlegall.archfixture";
    private static final JavaClasses FIXTURES = new ClassFileImporter().importPackages(ROOT);

    private static JavaClasses only(Class<?>... classes) {
        return new ClassFileImporter().importClasses(classes);
    }

    private static void expectViolations(ArchRule rule, String... offenders) {
        var assertion = assertThatThrownBy(() -> rule.check(FIXTURES)).isInstanceOf(AssertionError.class);
        for (String offender : offenders) {
            assertion.hasMessageContaining(offender);
        }
    }

    private static void expectAllowed(ArchRule rule, Class<?>... classes) {
        assertThatCode(() -> rule.check(only(classes))).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("ADR 0008, règle 1 : le domaine ignore Spring, JPA, Hibernate, Jackson et jakarta")
    void rule1DomainIgnoresFrameworks() {
        expectViolations(ContextRules.domainIgnoresFrameworks(ROOT), "JacksonInDomain", "MisplacedEntity");
        expectAllowed(ContextRules.domainIgnoresFrameworks(ROOT), AlphaThing.class);
    }

    @Test
    @DisplayName(
            "ADR 0008, règle 2 : le domaine ne dépend de rien au-dessus de lui, l'application pas de l'infrastructure")
    void rule2LayersPointDownwards() {
        expectViolations(ContextRules.domainDependsOnNothingAbove(ROOT), "DomainUsingApplication");
        expectViolations(ContextRules.applicationIgnoresInfrastructure(ROOT), "HandlerUsingEntity");
        expectAllowed(ContextRules.applicationIgnoresInfrastructure(ROOT), AlphaHandler.class, AlphaStore.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 3 : l'application ne dépend de Spring que pour les transactions")
    void rule3ApplicationUsesSpringOnlyForTransactions() {
        expectViolations(ContextRules.applicationUsesSpringOnlyForTransactions(ROOT), "HandlerUsingSpringWeb");
        expectAllowed(ContextRules.applicationUsesSpringOnlyForTransactions(ROOT), AlphaHandler.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 3 : un handler porte @ApplicationService, et seul un handler la porte")
    void rule3HandlersAreApplicationServices() {
        expectViolations(ContextRules.applicationServicesLiveInHandlers(ROOT), "MisplacedApplicationService");
        expectViolations(ContextRules.handlersAreApplicationServices(ROOT), "UnannotatedHandler");
        expectAllowed(ContextRules.applicationServicesLiveInHandlers(ROOT), AlphaHandler.class);
        expectAllowed(ContextRules.handlersAreApplicationServices(ROOT), AlphaHandler.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 4 : les ports sont des interfaces et tout adaptateur implémente un port sortant")
    void rule4PortsAndAdapters() {
        expectViolations(ContextRules.inboundPortsAreInterfaces(ROOT), "ConcreteUseCase");
        expectViolations(ContextRules.outboundPortsAreInterfaces(ROOT), "ConcreteStore");
        expectViolations(ContextRules.adaptersImplementAnOutboundPort(ROOT), "LooseAdapter");
        expectAllowed(ContextRules.inboundPortsAreInterfaces(ROOT), AlphaUseCase.class, BetaUseCase.class);
        expectAllowed(ContextRules.outboundPortsAreInterfaces(ROOT), AlphaStore.class);
        expectAllowed(ContextRules.adaptersImplementAnOutboundPort(ROOT), AlphaStoreAdapter.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 5 : la couche web n'appelle que des cas d'usage")
    void rule5ControllersUseOnlyUseCases() {
        expectViolations(
                ContextRules.controllersUseOnlyUseCases(ROOT), "ControllerUsingRepository", "ControllerUsingHandler");
        expectAllowed(ContextRules.controllersUseOnlyUseCases(ROOT), ControllerUsingUseCase.class);
    }

    @Test
    @DisplayName(
            "ADR 0008, règle 6 : les entités JPA résident dans persistence/entity et seule l'infrastructure en dépend")
    void rule6EntitiesStayInPersistence() {
        expectViolations(ContextRules.entitiesResideInPersistenceEntity(ROOT), "MisplacedEntity", "LooseEntity");
        expectViolations(ContextRules.onlyInfrastructureUsesEntities(ROOT), "HandlerUsingEntity");
        expectAllowed(ContextRules.entitiesResideInPersistenceEntity(ROOT), AlphaEntity.class);
        // AlphaHandler entre dans le périmètre de la règle : une règle qui n'examine rien échouerait.
        expectAllowed(
                ContextRules.onlyInfrastructureUsesEntities(ROOT),
                AlphaEntity.class,
                AlphaJpaRepository.class,
                AlphaHandler.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 7 : un contexte n'en atteint un autre que depuis infrastructure/<autre contexte>")
    void rule7ContextsTalkThroughInboundPorts() {
        expectViolations(
                ContextRules.contextsTalkThroughInboundPorts(ROOT),
                "HandlerCallingBeta",
                "AdapterReachingBetaDomain",
                "ControllerCallingBeta");
        expectAllowed(ContextRules.contextsTalkThroughInboundPorts(ROOT), BetaAdapter.class, BetaUseCase.class);
    }

    @Test
    @DisplayName(
            "ADR 0008, règle 8 : seule l'infrastructure utilise security, les packages transverses ignorent les contextes")
    void rule8TransversePackages() {
        expectViolations(ContextRules.onlyInfrastructureUsesSecurity(ROOT), "DomainUsingSecurity");
        expectViolations(ContextRules.transversePackagesIgnoreContexts(ROOT), "CommonUsingAlpha");
        expectViolations(ContextRules.cryptoDependsOnlyOnTheJdk(ROOT), "CryptoUsingSpring");
        expectAllowed(
                ContextRules.onlyInfrastructureUsesSecurity(ROOT),
                JournalAdapter.class,
                FixtureJournal.class,
                AlphaHandler.class);
        expectAllowed(
                ContextRules.transversePackagesIgnoreContexts(ROOT), TimeConfiguration.class, FixtureJournal.class);
        expectAllowed(ContextRules.cryptoDependsOnlyOnTheJdk(ROOT), PureCrypto.class);
    }

    @Test
    @DisplayName(
            "ADR 0008, règle 9 : aucun cycle entre packages de premier niveau, hors appels entre adaptateurs de contextes")
    void rule9NoCycles() {
        expectViolations(ContextRules.firstLevelPackagesHaveNoCycles(ROOT), "CycleA", "BetaUsingAlpha");
        expectAllowed(ContextRules.firstLevelPackagesHaveNoCycles(ROOT), TimeConfiguration.class, FixtureJournal.class);
        // Deux contextes qui s'appellent par leurs adaptateurs infrastructure/<autre contexte>/ (règle 7).
        expectAllowed(
                ContextRules.firstLevelPackagesHaveNoCycles(ROOT),
                BetaAdapter.class,
                AlphaAdapter.class,
                AlphaUseCase.class,
                BetaUseCase.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 10 : l'horloge système ne se lit que dans common.TimeConfiguration")
    void rule10ClockIsInjected() {
        expectViolations(ContextRules.clockIsInjected(ROOT), "HandlerReadingSystemClock");
        // AlphaThing entre dans le périmètre : une règle qui n'examine rien échoue, c'est le garde-fou contre le vide.
        expectAllowed(ContextRules.clockIsInjected(ROOT), TimeConfiguration.class, AlphaThing.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 11 : @ConfigurationProperties seulement dans common")
    void rule11ConfigurationPropertiesLiveInCommon() {
        expectViolations(ContextRules.configurationPropertiesLiveInCommon(ROOT), "AlphaProperties");
        expectAllowed(ContextRules.configurationPropertiesLiveInCommon(ROOT), FixtureProperties.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 12 : seul le contexte authentication manipule les encodeurs de mots de passe")
    void rule12OnlyAuthenticationUsesPasswordEncoders() {
        expectViolations(
                ContextRules.onlyAuthenticationHandlesPasswords(ROOT),
                "PasswordAdapter",
                "Argon2Adapter",
                "Password4jAdapter");
        expectAllowed(ContextRules.onlyAuthenticationHandlesPasswords(ROOT), HashingAdapter.class, AlphaThing.class);
    }

    @Test
    @DisplayName("ADR 0008, ADR 0025 (point 17) : seul authentication dépend d'AccountLookupQuery, Contact compris")
    void adr0025OnlyAuthenticationLooksUpAccounts() {
        expectViolations(ContextRules.onlyAuthenticationLooksUpAccounts(ROOT), "ContactAdapter", "LookupAdapter");
        expectAllowed(
                ContextRules.onlyAuthenticationLooksUpAccounts(ROOT), AccountLookupAdapter.class, AlphaThing.class);
    }

    @Test
    @DisplayName("KEY-34, ADR 0036 : seul l'adaptateur keys/infrastructure/pki fait émettre ou remplacer un certificat")
    void adr0036OnlyKeysAsksPkiForCertificates() {
        expectViolations(ContextRules.onlyKeysAsksPkiForCertificates(ROOT), "CertifyingAdapter", "ReplacingController");
        expectAllowed(ContextRules.onlyKeysAsksPkiForCertificates(ROOT), CertificationAdapter.class, AlphaThing.class);
    }

    @Test
    @DisplayName("NR-03, ADR 0049 : seul l'adaptateur messaging/infrastructure/pki fait signer un jeton d'horodatage")
    void adr0049OnlyMessagingStampsMessages() {
        expectViolations(ContextRules.onlyMessagingStampsMessages(ROOT), "ForgingAdapter");
        expectAllowed(ContextRules.onlyMessagingStampsMessages(ROOT), StampingAdapter.class, AlphaThing.class);
    }

    @Test
    @DisplayName("ADR 0026, point 10 : seul authentication dépend du poivre des mots de passe")
    void adr0026OnlyAuthenticationReadsThePepper() {
        expectViolations(ContextRules.onlyAuthenticationReadsThePepper(ROOT), "PepperReader");
        expectAllowed(ContextRules.onlyAuthenticationReadsThePepper(ROOT), PepperedHasher.class, AlphaThing.class);
    }

    @Test
    @DisplayName("AUTH-41, ADR 0055 : seul mfa lit la clé serveur SEAL_DATA_KEY")
    void auth41OnlyMfaReadsTheDataKey() {
        expectViolations(ContextRules.onlyMfaReadsTheDataKey(ROOT), "DataKeyReader");
        expectAllowed(ContextRules.onlyMfaReadsTheDataKey(ROOT), SecretSealing.class, AlphaThing.class);
    }

    @Test
    @DisplayName("TRN-02, ADR 0008, règle 13 : aucune ouverture CORS")
    void rule13NoCors() {
        expectViolations(ContextRules.noCors(ROOT), "CrossOriginController", "CorsConfig");
        expectAllowed(ContextRules.noCors(ROOT), ControllerUsingUseCase.class);
    }

    @Test
    @DisplayName("ADR 0018, règle 12 : aucune classe, même dans authentication, n'importe Bouncy Castle")
    void rule12NoDirectBouncyCastle() {
        expectViolations(ContextRules.noDirectBouncyCastle(ROOT), "BouncyCastleAdapter");
        expectAllowed(ContextRules.noDirectBouncyCastle(ROOT), HashingAdapter.class);
    }

    @Test
    @DisplayName("ADR 0019, règle 14 : seul common.mail parle au serveur SMTP")
    void rule14OnlyCommonMailSendsMail() {
        expectViolations(ContextRules.onlyCommonMailSendsMail(ROOT), "DirectMailer");
        expectAllowed(ContextRules.onlyCommonMailSendsMail(ROOT), FixtureMailer.class, AlphaThing.class);
    }

    @Test
    @DisplayName("DATA-05, ADR 0057 : seul common.persistence importe le pilote PostgreSQL")
    void data05OnlyCommonPersistenceUsesTheDriver() {
        expectViolations(ContextRules.onlyCommonPersistenceUsesTheDriver(ROOT), "DriverUser");
        expectAllowed(ContextRules.onlyCommonPersistenceUsesTheDriver(ROOT), FixtureRoleSetup.class, AlphaThing.class);
    }

    @Test
    @DisplayName("ADR 0008, règle 15 : aucune classe du domaine n'est sérialisable, hors exceptions et énumérations")
    void rule15DomainIsNotSerializable() {
        expectViolations(ContextRules.domainIsNotSerializable(ROOT), "SerializableThing");
        expectAllowed(
                ContextRules.domainIsNotSerializable(ROOT), AlphaThing.class, AlphaKind.class, AlphaException.class);
    }

    @Test
    @DisplayName("ADR 0007, ADR 0034, règle 16 : seul security.session écrit le contexte de sécurité dans la session")
    void rule16OnlySecuritySessionStoresTheSecurityContext() {
        expectViolations(
                ContextRules.onlySecuritySessionStoresTheSecurityContext(ROOT),
                "ContextWriter",
                "ContextWriterByReference");
        expectAllowed(
                ContextRules.onlySecuritySessionStoresTheSecurityContext(ROOT),
                FixtureSessionWriter.class,
                AlphaThing.class);
    }

    @Test
    @DisplayName("ADR 0046 (audit, B6) : seul conversations/infrastructure/messaging atteint les ports de messaging")
    void adr0046OnlyConversationsReachesMessaging() {
        expectViolations(ContextRules.onlyConversationsReachesMessaging(ROOT), "StoringClient");
        expectAllowed(ContextRules.onlyConversationsReachesMessaging(ROOT), StoringBridge.class, AlphaThing.class);
    }

    @Test
    @DisplayName("TRN-14, ADR 0043 (audit, B23) : une trame reçue se traite dans infrastructure/ws de son contexte")
    void trn14FrameHandlersLiveInWsAdapters() {
        expectViolations(ContextRules.frameHandlersLiveInWsAdapters(ROOT), "StrayFrame");
        expectAllowed(ContextRules.frameHandlersLiveInWsAdapters(ROOT), AlphaFrame.class, InboundFrameHandler.class);
    }
}
