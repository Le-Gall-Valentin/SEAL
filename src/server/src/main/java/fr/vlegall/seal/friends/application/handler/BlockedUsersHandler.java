package fr.vlegall.seal.friends.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.friends.application.port.in.BlockedUsersQuery;
import fr.vlegall.seal.friends.domain.model.Block;
import fr.vlegall.seal.friends.domain.model.BlockedUser;
import fr.vlegall.seal.friends.domain.model.Person;
import fr.vlegall.seal.friends.domain.port.out.BlockRepository;
import fr.vlegall.seal.friends.domain.port.out.DirectoryPort;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.transaction.annotation.Transactional;

/** FRD-12, ADR 0056 (décision 6) : la liste des comptes bloqués, comptes encore actifs seulement. */
@ApplicationService
public class BlockedUsersHandler implements BlockedUsersQuery {

    private final BlockRepository blocks;
    private final DirectoryPort directory;

    public BlockedUsersHandler(BlockRepository blocks, DirectoryPort directory) {
        this.blocks = blocks;
        this.directory = directory;
    }

    @Override
    @Transactional(readOnly = true)
    public List<BlockedUser> blocked(UserId user) {
        List<Block> rows = blocks.blockedBy(user);
        Map<UserId, Person> active = directory
                .activeProfiles(rows.stream().map(Block::blocked).toList())
                .stream()
                .collect(Collectors.toMap(Person::user, Function.identity()));
        return rows.stream()
                .filter(row -> active.containsKey(row.blocked()))
                .map(row ->
                        new BlockedUser(row.blocked(), active.get(row.blocked()).username(), row.blockedAt()))
                .toList();
    }
}
