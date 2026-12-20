package com.sumit.spamblocker;

import static org.junit.Assert.*;
import static com.sumit.spamblocker.Rules.Verdict.*;

import org.junit.Test;

public class RulesTest {
    static final long NOW = 100_000_000L;
    static final long W3 = 3 * 60_000L;

    static Rules.Verdict d(String n, boolean hidden, boolean readable, boolean contact, boolean spam, long last, long w) {
        return Rules.decide(n, hidden, readable, contact, spam, last, NOW, w);
    }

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
        assertEquals(BLOCK_HIDDEN, d("9876543210", true, true, true, false, 0, W3));
        assertEquals(BLOCK_HIDDEN, d("", false, true, false, false, 0, W3));
    }

    @Test public void spamListBeatsContactAndRepeat() {
        assertEquals(BLOCK_MARKED_SPAM, d("9876543210", false, true, true, true, NOW - 1000, W3));
    }

    @Test public void series140AlwaysBlocked() {
        assertEquals(BLOCK_140_SERIES, d("1401234567", false, true, false, false, NOW - 1000, W3));
        assertEquals(BLOCK_140_SERIES, d("1401234567", false, false, false, false, 0, W3));
    }

    @Test public void contactRings() {
        assertEquals(ALLOW_CONTACT, d("9876543210", false, true, true, false, 0, W3));
    }

    @Test public void noContactsAccessDoesNotTouchUnknown() {
        assertEquals(ALLOW_NO_CONTACTS_ACCESS, d("9876543210", false, false, false, false, 0, W3));
    }

    @Test public void unknownFirstCallSilencedNotBlocked() {
        Rules.Verdict v = d("9876543210", false, true, false, false, 0, W3);
        assertEquals(SILENCE_UNKNOWN, v);
        assertFalse(v.block);
        assertTrue(v.silence);
    }

    @Test public void repeatWithinWindowRings() {
        assertEquals(ALLOW_REPEAT, d("9876543210", false, true, false, false, NOW - 60_000, W3));
        assertEquals(ALLOW_REPEAT, d("9876543210", false, true, false, false, NOW - W3, W3));
        assertEquals(SILENCE_UNKNOWN, d("9876543210", false, true, false, false, NOW - W3 - 1, W3));
    }

    @Test public void customWindows1_2_5_10() {
        for (int m : new int[]{1, 2, 5, 10}) {
            long w = m * 60_000L;
            assertEquals("inside " + m, ALLOW_REPEAT, d("9876543210", false, true, false, false, NOW - w, w));
            assertEquals("outside " + m, SILENCE_UNKNOWN, d("9876543210", false, true, false, false, NOW - w - 1, w));
        }
    }

    @Test public void clampMinutes() {
        assertEquals(1, Rules.clampMinutes(0));
        assertEquals(60, Rules.clampMinutes(99));
        assertEquals(7, Rules.clampMinutes(7));
        assertEquals(3, Rules.DEFAULT_WINDOW_MIN);
    }

    @Test public void series1600NotSpecial() {
        assertEquals(SILENCE_UNKNOWN, d("1600123456", false, true, false, false, 0, W3));
    }
}
