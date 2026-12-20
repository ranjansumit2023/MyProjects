package com.sumit.spamblocker;

import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;

/** Applies the rule to one incoming call and records blocks. */
public final class Screener {
    private Screener() {}

    public static Rules.Verdict screen(Context c, String rawNumber, boolean hidden, long now) {
        Store store = new Store(c);
        String n = Rules.normalize(rawNumber);
        boolean readable = c.checkSelfPermission(android.Manifest.permission.READ_CONTACTS)
                == PackageManager.PERMISSION_GRANTED;
        boolean contact = readable && !n.isEmpty() && isContact(c, rawNumber);
        Rules.Verdict v = Rules.decide(n, hidden, readable, contact, !n.isEmpty() && store.isSpam(n),
                n.isEmpty() ? 0L : store.lastBlocked(n), now, store.windowMinutes() * 60_000L);
        if (v == Rules.Verdict.SILENCE_UNKNOWN) store.setLastBlocked(n, now);
        if (v.block || v.silence) store.addLog(now, n, v.label);
        return v;
    }

    static boolean isContact(Context c, String rawNumber) {
        Uri uri = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(rawNumber));
        try (Cursor cur = c.getContentResolver().query(uri,
                new String[]{ContactsContract.PhoneLookup._ID}, null, null, null)) {
            return cur != null && cur.moveToFirst();
        } catch (Exception e) {
            return false;
        }
    }
}
