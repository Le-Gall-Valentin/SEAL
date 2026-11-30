-- ADR 0043 (point 6), ADR 0046 (point 3) : msg.send porte senderSeq en clair. Le serveur le garde pour rendre
-- lastSenderSeq (CNV-04) et refuser un rejeu : au moins 1, jamais deux fois pour une conversation et un émetteur. La
-- table messages est vide avant le lot 4.
ALTER TABLE messages ADD COLUMN sender_seq bigint NOT NULL CONSTRAINT messages_sender_seq_check CHECK (sender_seq >= 1);
CREATE UNIQUE INDEX messages_sender_seq ON messages (conversation_id, sender_id, sender_seq);
-- FRD-10, ADR 0046 : les statistiques d'interaction (dernier message, messages sur 30 jours) par cet index.
CREATE INDEX messages_received ON messages (conversation_id, server_received_at);

-- ADR 0046 (point 4) : chaque période d'appartenance, pour juger l'étape 8 de 7.7 même après un départ suivi d'un
-- retour ; conversation_members ne garde que la dernière. Les appartenances existantes sont reprises.
CREATE TABLE membership_periods (
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES users,
  joined_seq      bigint NOT NULL,
  left_seq        bigint,
  PRIMARY KEY (conversation_id, user_id, joined_seq),
  CHECK (left_seq IS NULL OR left_seq >= joined_seq)
);
CREATE INDEX membership_periods_user_id ON membership_periods (user_id);
-- Une seule période ouverte par membre : la base le garantit, en plus du verrou de la conversation.
CREATE UNIQUE INDEX membership_periods_open ON membership_periods (conversation_id, user_id) WHERE left_seq IS NULL;

INSERT INTO membership_periods (conversation_id, user_id, joined_seq, left_seq)
  SELECT conversation_id, user_id, joined_seq, left_seq FROM conversation_members;
