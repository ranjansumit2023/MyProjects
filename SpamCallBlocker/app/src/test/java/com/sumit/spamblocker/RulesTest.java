package com.sumit.spamblocker;

import static org.junit.Assert.*;
import static com.sumit.spamblocker.Rules.Verdict.*;

import org.junit.Test;

public class RulesTest {
    static final long NOW = 10_000_000L;

    @Test public void normalize() {
        assertEquals("9876543210", Rules.normalize("+91 98765-43210"));
        assertEquals("9876543210", Rules.normalize("09876543210"));
        assertEquals("9876543210", Rules.normalize("00919876543210"));
        assertEquals("9876543210", Rules.normalize("919876543210"));
        assertEquals("1401234567", Rules.normalize("+911401234567"));
        assertEquals("", Rules.normalize(null));
        assertEquals("", Rules.normalize("abc"));
    }

    @Test public void hiddenAlwaysBlocked() {
        assertEquals(BLOCK_HIDDEN, Rules.decide("9876543210", true, true, true, false, 0, NOW));
        assertEquals(BLOCK_HIDDEN, Rules.decide("", false, true, false, false, 0, NOW));
    }

    @Test public void spamListBeatsContactAndRepeat() {
        assertEquals(BLOCK_MARKED_SPAM, Rules.decide("9876543210", false, true, true, true, NOW - 1000, NOW));
    }

    @Test public void series140AlwaysBlocked() {
        assertEquals(BLOCK_140_SERIES, Rules.decide("1401234567", false, true, false, false, NOW - 1000, NOW));
        assertEquals(BLOCK_140_SERIES, Rules.decide("1401234567", false, false, false, false, 0, NOW));
    }

    @Test public void contactRings() {
        assertEquals(ALLOW_CONTACT, Rules.decide("9876543210", false, true, true, false, 0, NOW));
    }

    @Test public void noContactsAccessDoesNotBlockUnknown() {
        assertEquals(ALLOW_NO_CONTACTS_ACCESS, Rules.decide("9876543210", false, false, false, false, 0, NOW));
    }

    @Test public void unknownBlockedThenUrgentRepeatRings() {
        assertEquals(BLOCK_UNKNOWN, Rules.decide("9876543210", false, true, false, false, 0, NOW));
        assertEquals(ALLOW_URGENT_REPEAT, Rules.decide("9876543210", false, true, false, false, NOW - 60_000, NOW));
        assertEquals(ALLOW_URGENT_REPEAT, Rules.decide("9876543210", false, true, false, false, NOW - Rules.URGENT_WINDOW_MS, NOW));
        assertEquals(BLOCK_UNKNOWN, Rules.decide("9876543210", false, true, false, false, NOW - Rules.URGENT_WINDOW_MS - 1, NOW));
    }

    @Test public void series1600NotSpecial() {
        // 1600-series (banks) gets the normal unknown-number rule, not the 140 rule
        assertEquals(BLOCK_UNKNOWN, Rules.decide("1600123456", false, true, false, false, 0, NOW));
    }
}
