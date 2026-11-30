package fr.vlegall.seal.keys.application.handler;

import fr.vlegall.seal.common.ApplicationService;
import fr.vlegall.seal.common.UserId;
import fr.vlegall.seal.keys.domain.port.out.KeyChangeNotificationPort;
import fr.vlegall.seal.keys.domain.port.out.KeyContactsPort;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * KEY-34, ADR 0043 (précisions), ADR 0046 : annonce {@code key.changed} aux amis et aux membres des conversations du
 * titulaire, à chaque certificat émis. Partagé par les handlers ; appelé dans leur transaction, l'annonce part après sa
 * validation.
 */
@ApplicationService
public class KeyChangeAnnouncer {

    private final List<KeyContactsPort> contacts;
    private final KeyChangeNotificationPort notifications;

    public KeyChangeAnnouncer(List<KeyContactsPort> contacts, KeyChangeNotificationPort notifications) {
        this.contacts = List.copyOf(contacts);
        this.notifications = notifications;
    }

    void certificateIssued(UserId owner) {
        Set<UserId> told = new HashSet<>();
        contacts.forEach(port -> told.addAll(port.contactsOf(owner)));
        told.remove(owner);
        notifications.changed(owner, Set.copyOf(told));
    }
}
