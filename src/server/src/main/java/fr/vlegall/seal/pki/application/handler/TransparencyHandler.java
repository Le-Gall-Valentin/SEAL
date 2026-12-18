package fr.vlegall.seal.pki.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.ErrorCode;
import fr.vlegall.seal.common.SealException;
import fr.vlegall.seal.pki.application.port.in.TransparencyQuery;
import fr.vlegall.seal.pki.domain.model.MerkleTree;
import fr.vlegall.seal.pki.domain.model.SignedTreeHead;
import fr.vlegall.seal.pki.domain.port.out.AuthoritySigner;
import fr.vlegall.seal.pki.domain.port.out.TransparencyLogReader;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.springframework.transaction.annotation.Transactional;

/**
 * KEY-15, ADR 0059 : têtes signées et preuves du journal de transparence, calculées sur les feuilles enregistrées
 * (RFC 9162, section 2.1). L'arbre est recalculé à chaque lecture : quelques centaines de feuilles à l'échelle de SEAL.
 */
@ApplicationService
public class TransparencyHandler implements TransparencyQuery {

    private final AuthoritySigner signer;
    private final TransparencyLogReader log;
    private final Clock clock;

    public TransparencyHandler(AuthoritySigner signer, TransparencyLogReader log, Clock clock) {
        this.signer = signer;
        this.log = log;
        this.clock = clock;
    }

    @Override
    @Transactional(readOnly = true)
    public SignedHead head() {
        List<byte[]> leaves = log.leaves(log.size());
        SignedTreeHead head = new SignedTreeHead(
                leaves.size(), MerkleTree.root(leaves), clock.instant().truncatedTo(ChronoUnit.MILLIS));
        return new Head(head, signer.sign(head.encode()));
    }

    @Override
    @Transactional(readOnly = true)
    public Inclusion inclusion(byte[] serial, long treeSize) {
        if (treeSize < 1 || treeSize > log.size()) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "treeSize");
        }
        long index = log.indexOf(serial).orElseThrow(() -> new SealException(ErrorCode.NOT_FOUND));
        if (index >= treeSize) {
            throw new SealException(ErrorCode.NOT_FOUND);
        }
        List<byte[]> path = MerkleTree.inclusionPath(Math.toIntExact(index), log.leaves(treeSize));
        return new Proof(index, treeSize, path);
    }

    @Override
    @Transactional(readOnly = true)
    public List<byte[]> consistency(long from, long to) {
        if (from < 1 || from >= to || to > log.size()) {
            throw new SealException(ErrorCode.VALIDATION_FAILED, "from", "to");
        }
        return MerkleTree.consistencyProof(Math.toIntExact(from), log.leaves(to));
    }

    private record Head(SignedTreeHead head, byte[] signature) implements SignedHead {
        @Override
        public byte[] signature() {
            return signature.clone();
        }
    }

    private record Proof(long leafIndex, long treeSize, List<byte[]> path) implements Inclusion {
        Proof {
            path = List.copyOf(path);
        }
    }
}
