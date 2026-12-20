package com.sumit.spamblocker;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Saved data: the permanent spam list, last-blocked times and the blocked-call log. Survives restarts. */
public final class Store {
    private static final String PREFS = "spam_store";
    private static final String KEY_SPAM = "spam_list";
    private static final String KEY_LOG = "blocked_log";
    private static final String KEY_LAST = "last_blocked_";
    private static final String KEY_WINDOW = "window_minutes";
    public static final int LOG_MAX = 300;

    private final SharedPreferences p;

    public Store(Context c) { p = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    public synchronized Set<String> spamList() { return new HashSet<>(p.getStringSet(KEY_SPAM, new HashSet<>())); }

    public synchronized boolean isSpam(String normalized) { return spamList().contains(normalized); }

    public synchronized boolean addSpam(String raw) {
        String n = Rules.normalize(raw);
        if (n.isEmpty()) return false;
        Set<String> s = spamList();
        boolean added = s.add(n);
        p.edit().putStringSet(KEY_SPAM, s).commit();
        return added;
    }

    public synchronized void removeSpam(String normalized) {
        Set<String> s = spamList();
        s.remove(normalized);
        p.edit().putStringSet(KEY_SPAM, s).commit();
    }

    public synchronized int windowMinutes() {
        return Rules.clampMinutes(p.getInt(KEY_WINDOW, Rules.DEFAULT_WINDOW_MIN));
    }

    public synchronized void setWindowMinutes(int m) { p.edit().putInt(KEY_WINDOW, Rules.clampMinutes(m)).commit(); }

    public synchronized long lastBlocked(String normalized) { return p.getLong(KEY_LAST + normalized, 0L); }

    public synchronized void setLastBlocked(String normalized, long t) { p.edit().putLong(KEY_LAST + normalized, t).commit(); }

    /** Log entry format: time|number|reason (newest first). */
    public synchronized void addLog(long time, String number, String reason) {
        List<String> l = new ArrayList<>(log());
        l.add(0, time + "|" + (number == null ? "" : number) + "|" + reason.replace("|", "/"));
        while (l.size() > LOG_MAX) l.remove(l.size() - 1);
        p.edit().putString(KEY_LOG, String.join("\n", l)).commit();
    }

    public synchronized List<String> log() {
        String s = p.getString(KEY_LOG, "");
        if (s.isEmpty()) return Collections.emptyList();
        List<String> out = new ArrayList<>();
        Collections.addAll(out, s.split("\n"));
        return out;
    }
}
