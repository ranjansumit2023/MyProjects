package com.sumit.spamblocker;

/** The blocking rule (pure logic, no Android parts, so it can be tested directly). */
public final class Rules {
    private Rules() {}

    /** Default repeat window in minutes (Sir can change it in the app). */
    public static final int DEFAULT_WINDOW_MIN = 3;
    public static final int MIN_WINDOW_MIN = 1;
    public static final int MAX_WINDOW_MIN = 60;

    public enum Verdict {
        BLOCK_HIDDEN(true, false, "Blocked: hidden / private number"),
        BLOCK_MARKED_SPAM(true, false, "Blocked: on your spam list"),
        BLOCK_140_SERIES(true, false, "Blocked: telemarketing 140-series"),
        ALLOW_NO_CONTACTS_ACCESS(false, false, "Rang: contacts access not given"),
        ALLOW_CONTACT(false, false, "Rang: in your contacts"),
        ALLOW_REPEAT(false, false, "Rang: called again within your set minutes"),
        SILENCE_UNKNOWN(false, true, "Silenced: first call from unknown number");

        public final boolean block;
        public final boolean silence;
        public final String label;

        Verdict(boolean block, boolean silence, String label) {
            this.block = block; this.silence = silence; this.label = label;
        }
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
     * @param lastSilencedAt   when this number was last silenced as unknown (0 = never)
     * @param now              current time
     * @param windowMs         repeat window: a second call within this time rings
     */
    public static Verdict decide(String normalized, boolean hidden, boolean contactsReadable,
                                 boolean isContact, boolean markedSpam, long lastSilencedAt, long now,
                                 long windowMs) {
        if (hidden || normalized == null || normalized.isEmpty()) return Verdict.BLOCK_HIDDEN;
        if (markedSpam) return Verdict.BLOCK_MARKED_SPAM;
        if (is140Series(normalized)) return Verdict.BLOCK_140_SERIES;
        if (!contactsReadable) return Verdict.ALLOW_NO_CONTACTS_ACCESS;
        if (isContact) return Verdict.ALLOW_CONTACT;
        if (lastSilencedAt > 0 && now >= lastSilencedAt && now - lastSilencedAt <= windowMs) {
            return Verdict.ALLOW_REPEAT;
        }
        return Verdict.SILENCE_UNKNOWN;
    }

    public static int clampMinutes(int m) {
        return Math.max(MIN_WINDOW_MIN, Math.min(MAX_WINDOW_MIN, m));
    }
}
