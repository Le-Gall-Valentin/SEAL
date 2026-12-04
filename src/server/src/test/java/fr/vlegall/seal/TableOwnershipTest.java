package fr.vlegall.seal;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * ADR 0009, ADR 0053 (décision 7) : une table n'est écrite et lue que par la persistance de son contexte. ArchUnit ne
 * voit pas les littéraux SQL : ce test lit les sources de production.
 */
@DisplayName("ADR 0009, ADR 0053 : propriété des tables par contexte")
class TableOwnershipTest {

    private static final Path SOURCES = Path.of("src/main/java/fr/vlegall/seal");

    private static List<String> filesNaming(String table) {
        try (Stream<Path> files = Files.walk(SOURCES)) {
            return files.filter(file -> file.toString().endsWith(".java"))
                    .filter(file -> {
                        try {
                            return Files.readString(file).contains(table);
                        } catch (IOException e) {
                            throw new UncheckedIOException(e);
                        }
                    })
                    .map(file -> SOURCES.relativize(file).toString().replace('\\', '/'))
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Test
    @DisplayName("GRP-10, ADR 0053 (décision 7) : seule la persistance du contexte conversations nomme group_ops")
    void groupOpsBelongsToConversationsPersistence() {
        List<String> naming = filesNaming("group_ops");

        assertThat(naming).isNotEmpty().allMatch(file -> file.startsWith("conversations/infrastructure/persistence/"));
    }
}
