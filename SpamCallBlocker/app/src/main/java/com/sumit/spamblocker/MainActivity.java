package com.sumit.spamblocker;

import android.Manifest;
import android.app.Activity;
import android.app.role.RoleManager;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    static final int REQ_ROLE = 1;
    static final int REQ_CONTACTS = 2;

    private LinearLayout root;
    private Store store;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        store = new Store(this);
        ScrollView sv = new ScrollView(this);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(16);
        root.setPadding(pad, pad, pad, pad);
        sv.addView(root);
        setContentView(sv);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    boolean protectionOn() {
        RoleManager rm = getSystemService(RoleManager.class);
        return rm != null && rm.isRoleHeld(RoleManager.ROLE_CALL_SCREENING);
    }

    boolean contactsOn() {
        return checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED;
    }

    void refresh() {
        root.removeAllViews();
        heading("Spam Call Blocker");

        boolean on = protectionOn();
        status(on ? "Protection: ON" : "Protection: OFF", on);
        if (!on) button("Turn on protection", "btn_role", v -> askRole());

        boolean ct = contactsOn();
        status(ct ? "Contacts access: given" : "Contacts access: NOT given (unknown callers ring normally until given)", ct);
        if (!ct) button("Give contacts access", "btn_contacts",
                v -> requestPermissions(new String[]{Manifest.permission.READ_CONTACTS}, REQ_CONTACTS));

        int mins = store.windowMinutes();
        text("Rule: contacts always ring. Your spam list, hidden numbers and 140-series numbers are always blocked. "
                + "Any other unknown number comes through SILENT (no ring); if it calls again within "
                + mins + (mins == 1 ? " minute" : " minutes") + ", it rings.", 15, false);

        heading("Repeat-call time");
        text("Ring if an unknown number calls again within (minutes, " + Rules.MIN_WINDOW_MIN + " to "
                + Rules.MAX_WINDOW_MIN + "):", 15, false);
        EditText minIn = new EditText(this);
        minIn.setInputType(InputType.TYPE_CLASS_NUMBER);
        minIn.setText(String.valueOf(mins));
        minIn.setTag("input_minutes");
        root.addView(minIn);
        button("Save minutes", "btn_save_minutes", v -> {
            int m;
            try { m = Integer.parseInt(minIn.getText().toString().trim()); } catch (NumberFormatException e) { m = -1; }
            if (m < Rules.MIN_WINDOW_MIN || m > Rules.MAX_WINDOW_MIN) {
                toast("Type a number from " + Rules.MIN_WINDOW_MIN + " to " + Rules.MAX_WINDOW_MIN);
                return;
            }
            store.setWindowMinutes(m);
            toast("Saved: " + m + (m == 1 ? " minute" : " minutes"));
            refresh();
        });

        heading("Spam list (blocked forever)");
        EditText in = new EditText(this);
        in.setHint("Type a number");
        in.setInputType(InputType.TYPE_CLASS_PHONE);
        in.setTag("input_number");
        root.addView(in);
        button("Add to spam list", "btn_add", v -> {
            String raw = in.getText().toString();
            if (Rules.normalize(raw).isEmpty()) { toast("Type a number first"); return; }
            toast(store.addSpam(raw) ? "Added" : "Already on the list");
            refresh();
        });
        List<String> spam = new ArrayList<>(store.spamList());
        Collections.sort(spam);
        if (spam.isEmpty()) text("No numbers yet.", 15, false);
        for (String n : spam) {
            row(n, "Remove", "btn_remove_" + n, v -> { store.removeSpam(n); toast("Removed " + n); refresh(); });
        }

        heading("Blocked and silenced calls");
        List<String> log = store.log();
        if (log.isEmpty()) text("No calls blocked or silenced yet.", 15, false);
        SimpleDateFormat f = new SimpleDateFormat("dd MMM, hh:mm a", Locale.ENGLISH);
        for (String line : log) {
            String[] p = line.split("\\|", 3);
            if (p.length < 3) continue;
            String when = f.format(new Date(Long.parseLong(p[0])));
            String num = p[1].isEmpty() ? "(hidden)" : p[1];
            String label = when + "\n" + num + "\n" + p[2];
            if (!p[1].isEmpty() && !store.isSpam(p[1])) {
                row(label, "Mark spam forever", "btn_mark_" + p[1], v -> {
                    store.addSpam(p[1]); toast("Marked " + p[1]); refresh();
                });
            } else {
                text(label, 15, false);
            }
        }
    }

    void askRole() {
        RoleManager rm = getSystemService(RoleManager.class);
        if (rm == null || !rm.isRoleAvailable(RoleManager.ROLE_CALL_SCREENING)) {
            toast("This phone does not allow a spam-call app");
            return;
        }
        startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_CALL_SCREENING), REQ_ROLE);
    }

    @Override
    protected void onActivityResult(int req, int res, android.content.Intent data) {
        super.onActivityResult(req, res, data);
        refresh();
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        refresh();
    }

    // ---- small UI helpers ----
    int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density); }

    void heading(String s) {
        TextView t = text(s, 22, true);
        t.setPadding(0, dp(16), 0, dp(6));
    }

    void status(String s, boolean good) {
        TextView t = text(s, 18, true);
        t.setTextColor(good ? Color.rgb(0, 128, 0) : Color.rgb(200, 0, 0));
    }

    TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(4), 0, dp(4));
        root.addView(t);
        return t;
    }

    void button(String label, String tag, View.OnClickListener l) {
        Button btn = new Button(this);
        btn.setText(label);
        btn.setTag(tag);
        btn.setOnClickListener(l);
        root.addView(btn);
    }

    void row(String label, String btnLabel, String tag, View.OnClickListener l) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        r.setPadding(0, dp(4), 0, dp(4));
        TextView t = new TextView(this);
        t.setText(label);
        t.setTextSize(16);
        r.addView(t, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        Button btn = new Button(this);
        btn.setText(btnLabel);
        btn.setTag(tag);
        btn.setOnClickListener(l);
        r.addView(btn);
        root.addView(r);
    }

    void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }
}
