package fr.vlegall.seal.authentication.application.handler;

import fr.vlegall.seal.authentication.domain.model.StoredCredential;
import fr.vlegall.seal.authentication.domain.port.out.CredentialRepository;
import fr.vlegall.seal.common.UserId;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalLong;

/** {@link CredentialRepository} en mémoire, partagé par les tests des cas d'usage d'{@code authentication}. */
class InMemoryCredentials implements CredentialRepository {

    private final Map<UserId, String> hashes = new HashMap<>();
    private final Map<UserId, Long> versions = new HashMap<>();

    @Override
    public void save(UserId user, String passwordHash) {
        hashes.put(user, passwordHash);
        versions.put(user, 1L);
    }

    @Override
    public boolean hasPassword(UserId user) {
        return hashes.containsKey(user);
    }

    @Override
    public Optional<StoredCredential> find(UserId user) {
        return Optional.ofNullable(hashes.get(user)).map(hash -> new StoredCredential(hash, versions.get(user)));
    }

    @Override
    public boolean changeHash(UserId user, String passwordHash) {
        if (hashes.replace(user, passwordHash) == null) {
            return false;
        }
        versions.merge(user, 1L, Long::sum);
        return true;
    }

    @Override
    public OptionalLong changeHashIfUnchanged(UserId user, String expectedHash, String newHash, boolean newVersion) {
        if (!expectedHash.equals(hashes.get(user))) {
            return OptionalLong.empty();
        }
        hashes.put(user, newHash);
        if (newVersion) {
            versions.merge(user, 1L, Long::sum);
        }
        return OptionalLong.of(versions.get(user));
    }

    @Override
    public boolean lock(UserId user) {
        return hashes.containsKey(user);
    }

    /** Hachés enregistrés, par compte. */
    Map<UserId, String> hashes() {
        return hashes;
    }

    @Override
    public OptionalLong defineIfAbsent(UserId user, String passwordHash) {
        if (hashes.containsKey(user)) {
            return OptionalLong.empty();
        }
        save(user, passwordHash);
        return OptionalLong.of(versions.getOrDefault(user, 1L));
    }

    @Override
    public void forget(UserId user) {
        hashes.remove(user);
        versions.remove(user);
    }
}
