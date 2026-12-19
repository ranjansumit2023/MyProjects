package com.sumit.spamblocker;

/** The blocking rule (pure logic, no Android parts, so it can be tested directly). */
public final class Rules {
    private Rules() {}

    /** A second call from the same unknown number within this time is let through. */
    public static final long URGENT_WINDOW_MS = 3 * 60 * 1000L;

    public enum Verdict {
        BLOCK_HIDDEN(true, "Hidden / private number"),
        BLOCK_MARKED_SPAM(true, "On your spam list"),
        BLOCK_140_SERIES(true, "Telemarketing 140-series"),
        ALLOW_NO_CONTACTS_ACCESS(false, "Allowed: contacts access not given"),
        ALLOW_CONTACT(false, "Allowed: in your contacts"),
        ALLOW_URGENT_REPEAT(false, "Allowed: called again within 3 minutes"),
        BLOCK_UNKNOWN(true, "Unknown number");

        public final boolean block;
        public final String label;

        Verdict(boolean block, String label) { this.block = block; this.label = label; }
    }

    /** Reduce a number to its plain Indian 10-digit form where possible (drops +91, 0091, 91, leading 0). */
    public static String normalize(String raw) {
        if (raw == null) return "";
        String d = raw.replaceAll("[^0-9]", "");
        if (d.startsWith("00")) d = d.substring(2);
        if (d.length() == 12 && d.startsWith("91")) d = d.substring(2);
        if (d.length() == 11 && d.startsWith("0")) d = d.substring(1);
        return d;
    }

    public static boolean is140Series(String normalized) {
        return normalized != null && normalized.startsWith("140");
    }

    /**
     * @param normalized       number from normalize()
     * @param hidden           caller hid the number
     * @param contactsReadable app has contacts access
     * @param isContact        number is in phone contacts
     * @param markedSpam       number is on Sir's permanent spam list
     * @param lastBlockedAt    when this number was last blocked as unknown (0 = never)
     * @param now              current time
     */
    public static Verdict decide(String normalized, boolean hidden, boolean contactsReadable,
                                 boolean isContact, boolean markedSpam, long lastBlockedAt, long now) {
        if (hidden || normalized == null || normalized.isEmpty()) return Verdict.BLOCK_HIDDEN;
        if (markedSpam) return Verdict.BLOCK_MARKED_SPAM;
        if (is140Series(normalized)) return Verdict.BLOCK_140_SERIES;
        if (!contactsReadable) return Verdict.ALLOW_NO_CONTACTS_ACCESS;
        if (isContact) return Verdict.ALLOW_CONTACT;
        if (lastBlockedAt > 0 && now >= lastBlockedAt && now - lastBlockedAt <= URGENT_WINDOW_MS) {
            return Verdict.ALLOW_URGENT_REPEAT;
        }
        return Verdict.BLOCK_UNKNOWN;
    }
}
