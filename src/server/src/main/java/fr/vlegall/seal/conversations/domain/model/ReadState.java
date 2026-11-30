package fr.vlegall.seal.conversations.domain.model;

/** CNV-04, CNV-05 : arrivée d'un membre ({@code joinedSeq}) et pointeur de lecture ({@code lastReadSeq}). */
public record ReadState(long joinedSeq, long lastReadSeq) {}
