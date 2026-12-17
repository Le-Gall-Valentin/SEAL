package fr.vlegall.seal;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.belongToAnyOf;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Règles d'architecture des ADR 0001 et 0008 (mise à jour d'après NIDO), vérifiées à chaque build. */
class ArchitectureTest {

    private static final String ROOT = "fr.vlegall.seal";

    private static final JavaClasses CLASSES = new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages(ROOT);

    private static final DescribedPredicate<JavaClass> JCA_PRIMITIVES = resideInAnyPackage(
                    "javax.crypto..", "java.security.spec..", "java.security.interfaces..")
            .or(belongToAnyOf(
                    Signature.class,
                    MessageDigest.class,
                    KeyFactory.class,
                    KeyPairGenerator.class,
                    KeyPair.class,
                    PrivateKey.class,
                    PublicKey.class))
            .as("des primitives de la JCA");

    @Test
    @DisplayName("ADR 0001 : seul le package crypto manipule la JCA")
    void onlyTheCryptoPackageUsesTheJca() {
        noClasses()
                .that()
                .resideOutsideOfPackage("fr.vlegall.seal.crypto..")
                .should()
                .dependOnClassesThat(JCA_PRIMITIVES)
                .because("toute primitive cryptographique passe par fr.vlegall.seal.crypto (ADR 0001)")
                .check(CLASSES);
    }

    @Test
    @DisplayName("OPS-04, ADR 0058 : les comptes et amitiés semés ne sont atteints que par le semeur du profil demo")
    void seedUseCasesAreReachedOnlyByTheDemoSeeder() {
        String seedAccounts = "fr.vlegall.seal.identity.application.port.in.SeedDemoAccountUseCase";
        String seedFriendships = "fr.vlegall.seal.friends.application.port.in.SeedFriendshipUseCase";
        noClasses()
                .that()
                .doNotHaveFullyQualifiedName("fr.vlegall.seal.friends.infrastructure.identity.DemoSeeder")
                .and()
                .areNotAssignableTo(seedAccounts)
                .and()
                .areNotAssignableTo(seedFriendships)
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(seedAccounts)
                .orShould()
                .dependOnClassesThat()
                .haveFullyQualifiedName(seedFriendships)
                .because("aucun point d'API ne crée de compte actif ni d'amitié sans invitation (OPS-04)")
                .check(CLASSES);
        String writer = "fr.vlegall.seal.identity.application.handler.DemoAccountWriter";
        noClasses()
                .that()
                .doNotHaveFullyQualifiedName("fr.vlegall.seal.identity.application.handler.SeedDemoAccountHandler")
                .and()
                .doNotHaveFullyQualifiedName(writer)
                .should()
                .dependOnClassesThat()
                .haveFullyQualifiedName(writer)
                .because("DemoAccountWriter crée des comptes actifs sans vérification du courriel (OPS-04)")
                .check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règles 1 et 2 : couches du domaine et de l'application")
    void layersPointDownwards() {
        ContextRules.domainIgnoresFrameworks(ROOT).check(CLASSES);
        ContextRules.domainDependsOnNothingAbove(ROOT).check(CLASSES);
        ContextRules.applicationIgnoresInfrastructure(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName(
            "ADR 0008, règle 3 : l'application ne dépend de Spring que pour les transactions, par @ApplicationService")
    void applicationLayerConventions() {
        ContextRules.applicationUsesSpringOnlyForTransactions(ROOT).check(CLASSES);
        ContextRules.applicationServicesLiveInHandlers(ROOT).check(CLASSES);
        ContextRules.handlersAreApplicationServices(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 4 : ports en interfaces, adaptateurs qui implémentent un port")
    void portsAndAdapters() {
        ContextRules.inboundPortsAreInterfaces(ROOT).check(CLASSES);
        ContextRules.outboundPortsAreInterfaces(ROOT).check(CLASSES);
        ContextRules.adaptersImplementAnOutboundPort(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règles 5 et 6 : couche web et entités JPA")
    void webAndPersistence() {
        ContextRules.controllersUseOnlyUseCases(ROOT).check(CLASSES);
        ContextRules.entitiesResideInPersistenceEntity(ROOT).check(CLASSES);
        ContextRules.onlyInfrastructureUsesEntities(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 7 : les contextes ne se parlent que par leurs cas d'usage")
    void contextsTalkThroughInboundPorts() {
        ContextRules.contextsTalkThroughInboundPorts(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 8 : packages transverses indépendants des contextes, crypto en Java pur")
    void transversePackages() {
        ContextRules.onlyInfrastructureUsesSecurity(ROOT).check(CLASSES);
        ContextRules.transversePackagesIgnoreContexts(ROOT).check(CLASSES);
        ContextRules.cryptoDependsOnlyOnTheJdk(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 9 : aucun cycle entre packages de premier niveau")
    void noCycles() {
        ContextRules.firstLevelPackagesHaveNoCycles(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 10 : horloge injectée")
    void clockIsInjected() {
        ContextRules.clockIsInjected(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 11 : @ConfigurationProperties dans common")
    void configurationPropertiesLiveInCommon() {
        ContextRules.configurationPropertiesLiveInCommon(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 12 : seul le contexte authentication manipule les mots de passe")
    void onlyAuthenticationHandlesPasswords() {
        ContextRules.onlyAuthenticationHandlesPasswords(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("KEY-34, ADR 0036 : seul l'adaptateur keys/infrastructure/pki fait émettre ou remplacer un certificat")
    void onlyKeysAsksPkiForCertificates() {
        ContextRules.onlyKeysAsksPkiForCertificates(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("NR-03, ADR 0049 : seul l'adaptateur messaging/infrastructure/pki fait signer un jeton d'horodatage")
    void onlyMessagingStampsMessages() {
        ContextRules.onlyMessagingStampsMessages(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, ADR 0025 (point 17) : seul authentication lit les coordonnées d'un compte")
    void onlyAuthenticationLooksUpAccounts() {
        ContextRules.onlyAuthenticationLooksUpAccounts(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0026, point 10 : seul authentication lit le poivre des mots de passe")
    void onlyAuthenticationReadsThePepper() {
        ContextRules.onlyAuthenticationReadsThePepper(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("AUTH-41, ADR 0055 : seul mfa lit la clé serveur SEAL_DATA_KEY")
    void onlyMfaReadsTheDataKey() {
        ContextRules.onlyMfaReadsTheDataKey(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0018, règle 12 : aucune classe n'importe Bouncy Castle")
    void noDirectBouncyCastle() {
        ContextRules.noDirectBouncyCastle(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0019, règle 14 : seul common.mail parle au serveur SMTP")
    void onlyCommonMailSendsMail() {
        ContextRules.onlyCommonMailSendsMail(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("DATA-05, ADR 0057 : seul common.persistence importe le pilote PostgreSQL")
    void onlyCommonPersistenceUsesTheDriver() {
        ContextRules.onlyCommonPersistenceUsesTheDriver(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("TRN-02, ADR 0008, règle 13 : aucune ouverture CORS")
    void noCors() {
        ContextRules.noCors(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0008, règle 15 : le domaine ne dépend pas du format des sessions (aucune classe sérialisable)")
    void domainIsNotSerializable() {
        ContextRules.domainIsNotSerializable(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0007, ADR 0034, règle 16 : seul security.session écrit le contexte de sécurité dans la session")
    void onlySecuritySessionStoresTheSecurityContext() {
        ContextRules.onlySecuritySessionStoresTheSecurityContext(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("ADR 0046 (audit, B6) : seul conversations/infrastructure/messaging atteint les ports de messaging")
    void onlyConversationsReachesMessaging() {
        ContextRules.onlyConversationsReachesMessaging(ROOT).check(CLASSES);
    }

    @Test
    @DisplayName("TRN-14, ADR 0043 (audit, B23) : une trame reçue se traite dans infrastructure/ws de son contexte")
    void frameHandlersLiveInWsAdapters() {
        ContextRules.frameHandlersLiveInWsAdapters(ROOT).check(CLASSES);
    }
}
