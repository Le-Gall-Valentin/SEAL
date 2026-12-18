package fr.vlegall.seal.keys.infrastructure.web;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.common.web.Base64Url;
import fr.vlegall.seal.crypto.Ed25519;
import fr.vlegall.seal.keys.domain.model.ProofOfPossession;
import fr.vlegall.seal.keys.domain.model.SubkeyBinding;
import fr.vlegall.seal.keys.domain.model.SubkeyKem;
import fr.vlegall.seal.support.AuthClient;
import fr.vlegall.seal.support.RecordingMailSender;
import fr.vlegall.seal.support.TestAccount;
import jakarta.servlet.http.Cookie;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

/** Compte vérifié et sa clé d'identité (KEY-03, KEY-04), pour les tests des clés et du journal (KEY-15). */
public final class KeysTestClient {

    static final String CHALLENGE = "/api/v1/keys/challenge";
    static final String IDENTITY = "/api/v1/keys/identity";
    static final String RESET = "/api/v1/keys/identity/reset";
    static final String VAULT = "/api/v1/keys/vault";
    static final String SUBKEYS = "/api/v1/keys/subkeys";

    private static final SecureRandom RANDOM = new SecureRandom();

    public final AuthClient client;
    public final UUID id;
    public final Cookie session;
    final Ed25519.GeneratedKey ik;

    private final MockMvc mvc;
    private final TestAccount account;

    private KeysTestClient(MockMvc mvc, TestAccount account, Ed25519.GeneratedKey ik) {
        this.mvc = mvc;
        this.account = account;
        this.client = account.client;
        this.id = account.id;
        this.session = account.session;
        this.ik = ik;
    }

    /** Compte inscrit et vérifié, en session complète, sans clé publiée. */
    public static KeysTestClient account(MockMvc mvc, RecordingMailSender mail, String name) throws Exception {
        return new KeysTestClient(mvc, TestAccount.register(mvc, mail, name), Ed25519.generate());
    }

    /** Requête non sûre de ce compte, jeton CSRF compris. */
    MockHttpServletRequestBuilder unsafe(MockHttpServletRequestBuilder request, @Nullable Map<String, ?> body)
            throws Exception {
        return account.unsafe(request, body);
    }

    /** KEY-03 : nouveau défi, qui remplace le précédent. */
    byte[] challenge() throws Exception {
        return Base64Url.decode(challengeBody().get("challenge").asString());
    }

    /** Réponse entière de {@code POST /keys/challenge}. */
    JsonNode challengeBody() throws Exception {
        return AuthClient.body(mvc.perform(unsafe(post(CHALLENGE), null))
                .andExpect(status().isOk())
                .andReturn());
    }

    /** Corps de {@code PUT /keys/identity} : preuve signée par {@code key} pour le compte {@code signedFor}. */
    static Map<String, Object> proof(UUID signedFor, byte[] challenge, Ed25519.GeneratedKey key) {
        byte[] signature = Ed25519.sign(
                key.privateKey(), new ProofOfPossession(new UserId(signedFor), key.publicKey(), challenge).encode());
        Map<String, Object> body = new HashMap<>();
        body.put("ikPublic", Base64Url.encode(key.publicKey()));
        body.put("challenge", Base64Url.encode(challenge));
        body.put("signature", Base64Url.encode(signature));
        return body;
    }

    /** Preuve de ce compte, par sa clé d'identité, sur un défi neuf. */
    Map<String, Object> proof() throws Exception {
        return proof(id, challenge(), ik);
    }

    ResultActions putIdentity(Map<String, Object> body) throws Exception {
        return mvc.perform(unsafe(put(IDENTITY), body));
    }

    /** Publie la clé d'identité et renvoie le numéro de série du certificat émis. */
    public byte[] publishIdentity() throws Exception {
        JsonNode certificate =
                AuthClient.body(putIdentity(proof()).andExpect(status().isOk()).andReturn());
        return Base64Url.decode(certificate.get("serial").asString());
    }

    /**
     * Corps de {@code PUT /keys/vault} : champs aux bonnes tailles, blob de {@code blobBytes} marqué au premier
     * octet.
     */
    static Map<String, Object> vault(long version, int blobBytes, int marker) {
        byte[] blob = new byte[blobBytes];
        blob[0] = (byte) marker;
        Map<String, Object> body = new HashMap<>();
        body.put("vaultVersion", version);
        body.put("salt", Base64Url.encode(new byte[32]));
        body.put("nonceK", Base64Url.encode(new byte[12]));
        body.put("wrappedVdk", Base64Url.encode(new byte[48]));
        body.put("nonceB", Base64Url.encode(new byte[12]));
        body.put("blob", Base64Url.encode(blob));
        return body;
    }

    /** KEY-32 : écrit le coffre de ce compte. */
    void saveVault(Map<String, Object> vault) throws Exception {
        mvc.perform(unsafe(put(VAULT), vault)).andExpect(status().isNoContent());
    }

    /** KEY-34 : corps de {@code POST /keys/identity/reset}, preuve de {@code key} sur un défi neuf et coffre. */
    Map<String, Object> resetBody(Ed25519.GeneratedKey key, Map<String, Object> vault) throws Exception {
        Map<String, Object> body = proof(id, challenge(), key);
        body.put("vault", vault);
        return body;
    }

    ResultActions reset(Map<String, Object> body) throws Exception {
        return mvc.perform(unsafe(post(RESET), body));
    }

    /** Corps de {@code POST /keys/subkeys} : liaison de sous-clé X25519 (KEY-05) signée par {@code signer}. */
    static Map<String, Object> binding(
            UUID owner, byte[] serial, byte[] ekId, Instant createdAt, Instant expiresAt, Ed25519.GeneratedKey signer) {
        return binding(owner, serial, ekId, SubkeyKem.X25519, createdAt, expiresAt, signer);
    }

    /** Liaison d'une sous-clé du mécanisme {@code kem} (MSG-50), clé publique factice à sa taille. */
    static Map<String, Object> binding(
            UUID owner,
            byte[] serial,
            byte[] ekId,
            SubkeyKem kem,
            Instant createdAt,
            Instant expiresAt,
            Ed25519.GeneratedKey signer) {
        byte[] ekPublic = new byte[kem.publicKeyBytes()];
        ekPublic[0] = 9;
        SubkeyBinding signed = new SubkeyBinding(new UserId(owner), serial, ekId, kem, ekPublic, createdAt, expiresAt);
        Map<String, Object> body = new HashMap<>();
        body.put("certSerial", Base64Url.encode(serial));
        body.put("ekId", Base64Url.encode(ekId));
        body.put("kem", kem.wireName());
        body.put("ekPublic", Base64Url.encode(ekPublic));
        body.put("createdAt", createdAt.toString());
        body.put("expiresAt", expiresAt.toString());
        body.put("signature", Base64Url.encode(Ed25519.sign(signer.privateKey(), signed.encode())));
        return body;
    }

    /** 16 octets tirés au hasard, comme le client : aucune collision entre tests sur la base partagée. */
    static byte[] freshEkId() {
        byte[] ekId = new byte[SubkeyBinding.EK_ID_BYTES];
        RANDOM.nextBytes(ekId);
        return ekId;
    }

    /** KEY-05 : publie une sous-clé du certificat {@code serial}, signée par la clé d'identité de ce compte. */
    byte[] publishSubkey(byte[] serial, Instant now) throws Exception {
        byte[] ekId = freshEkId();
        mvc.perform(unsafe(post(SUBKEYS), binding(id, serial, ekId, now, now.plus(SubkeyBinding.VALIDITY), ik)))
                .andExpect(status().isNoContent());
        return ekId;
    }
}
