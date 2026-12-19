package com.sumit.spamblocker;

import static org.junit.Assert.*;

import android.Manifest;
import android.app.Application;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.telecom.Call;
import android.telecom.TelecomManager;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowActivity;
import org.robolectric.shadows.ShadowRoleManager;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class AppTest {
    Application app;

    @Before public void setUp() {
        app = RuntimeEnvironment.getApplication();
        Robolectric.setupContentProvider(FakeContacts.class, "com.android.contacts");
        shadowOf(app).grantPermissions(Manifest.permission.READ_CONTACTS);
    }

    // ---------- Screener (rule + saved data + contacts lookup) ----------
    @Test public void screenerFullFlow() {
        long t = 1_000_000_000L;
        Store s = new Store(app);
        assertEquals(Rules.Verdict.ALLOW_CONTACT, Screener.screen(app, "+91 99999 00000", false, t));
        assertEquals(Rules.Verdict.BLOCK_UNKNOWN, Screener.screen(app, "+919876543210", false, t));
        assertEquals(Rules.Verdict.ALLOW_URGENT_REPEAT, Screener.screen(app, "09876543210", false, t + 120_000));
        assertEquals(Rules.Verdict.BLOCK_UNKNOWN, Screener.screen(app, "9876543210", false, t + 3_600_000));
        assertEquals(Rules.Verdict.BLOCK_140_SERIES, Screener.screen(app, "1401112222", false, t));
        assertEquals(Rules.Verdict.BLOCK_HIDDEN, Screener.screen(app, null, true, t));
        s.addSpam("+91 99999 00000");
        assertEquals(Rules.Verdict.BLOCK_MARKED_SPAM, Screener.screen(app, "9999900000", false, t));
        List<String> log = s.log();
        assertEquals(5, log.size());
        assertTrue(log.get(0).contains("On your spam list"));
        // data survives a fresh Store object (as after a phone restart)
        assertTrue(new Store(app).isSpam("9999900000"));
    }

    @Test public void noContactsAccessLetsUnknownRing() {
        shadowOf(app).denyPermissions(Manifest.permission.READ_CONTACTS);
        assertEquals(Rules.Verdict.ALLOW_NO_CONTACTS_ACCESS, Screener.screen(app, "9876543210", false, 5L));
        assertEquals(Rules.Verdict.BLOCK_140_SERIES, Screener.screen(app, "1401112222", false, 5L));
    }

    @Test public void logKeepsAtMost300() {
        Store s = new Store(app);
        for (int i = 0; i < 310; i++) s.addLog(i, "98765" + String.format("%05d", i), "Unknown number");
        assertEquals(300, s.log().size());
        assertTrue(s.log().get(0).startsWith("309|"));
    }

    // ---------- The real call-screening service, fed a real incoming-call object ----------
    static Call.Details details(String number, int presentation, int direction) throws Exception {
        Class<?> b = Class.forName("android.telecom.ParcelableCall$ParcelableCallBuilder");
        Object o = b.getConstructor().newInstance();
        for (Method sm : b.getMethods()) // fill every list field with an empty list (a real call always has them)
            if (sm.getName().startsWith("set") && sm.getParameterCount() == 1
                    && java.util.List.class.isAssignableFrom(sm.getParameterTypes()[0]))
                sm.invoke(o, new ArrayList<>());
        b.getMethod("setId", String.class).invoke(o, "c1");
        b.getMethod("setHandle", Uri.class).invoke(o, number == null ? null : Uri.fromParts("tel", number, null));
        b.getMethod("setHandlePresentation", int.class).invoke(o, presentation);
        b.getMethod("setCallDirection", int.class).invoke(o, direction);
        Object pc = b.getMethod("createParcelableCall").invoke(o);
        Method m = Call.Details.class.getDeclaredMethod("createFromParcelableCall", pc.getClass());
        m.setAccessible(true);
        return (Call.Details) m.invoke(null, pc);
    }

    /** Runs the service on one call and returns true if it told Android to block. */
    boolean serviceBlocks(String number, int presentation, int direction) throws Exception {
        BlockerService svc = Robolectric.setupService(BlockerService.class);
        List<Object[]> calls = new ArrayList<>();
        Class<?> adapterCls = Class.forName("com.android.internal.telecom.ICallScreeningAdapter");
        Object proxy = Proxy.newProxyInstance(adapterCls.getClassLoader(), new Class<?>[]{adapterCls},
                (p, method, args) -> { calls.add(new Object[]{method.getName(), args}); return null; });
        Field f = android.telecom.CallScreeningService.class.getDeclaredField("mCallScreeningAdapter");
        f.setAccessible(true);
        f.set(svc, proxy);
        svc.onScreenCall(details(number, presentation, direction));
        assertEquals(1, calls.size());
        Object[] args = (Object[]) calls.get(0)[1];
        Object parcel = args[args.length - 1];
        Field dis = parcel.getClass().getDeclaredField("mShouldDisallowCall");
        dis.setAccessible(true);
        return (boolean) dis.get(parcel);
    }

    @Test public void realServiceBlocksAndAllows() throws Exception {
        int IN = Call.Details.DIRECTION_INCOMING, OUT = Call.Details.DIRECTION_OUTGOING;
        int OK = TelecomManager.PRESENTATION_ALLOWED;
        assertFalse(serviceBlocks("+919999900000", OK, IN));        // contact rings
        assertTrue(serviceBlocks("+919876543210", OK, IN));         // unknown blocked
        assertFalse(serviceBlocks("+919876543210", OK, IN));        // same within 3 min rings
        assertTrue(serviceBlocks("+911401234567", OK, IN));         // 140 blocked
        assertTrue(serviceBlocks(null, TelecomManager.PRESENTATION_RESTRICTED, IN)); // hidden blocked
        assertFalse(serviceBlocks("+911401234567", OK, OUT));       // your own outgoing call never touched
        new Store(app).addSpam("9999900000");
        assertTrue(serviceBlocks("+919999900000", OK, IN));         // marked spam blocked even if contact
    }

    // ---------- Main screen: every button ----------
    static List<View> all(View v, List<View> out) {
        out.add(v);
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) all(((ViewGroup) v).getChildAt(i), out);
        return out;
    }

    static String screenText(MainActivity a) {
        StringBuilder sb = new StringBuilder();
        for (View v : all(a.getWindow().getDecorView(), new ArrayList<>()))
            if (v instanceof TextView) sb.append(((TextView) v).getText()).append('\n');
        return sb.toString();
    }

    static <T extends View> T byTag(MainActivity a, String tag) {
        return (T) a.getWindow().getDecorView().findViewWithTag(tag);
    }

    @Test public void mainScreenButtons() {
        shadowOf(app).denyPermissions(Manifest.permission.READ_CONTACTS);
        Store s = new Store(app);
        s.addLog(1_700_000_000_000L, "9123456789", "Unknown number");
        s.addLog(1_700_000_000_000L, "", "Hidden / private number");

        ActivityController<MainActivity> c = Robolectric.buildActivity(MainActivity.class).setup();
        MainActivity a = c.get();
        String txt = screenText(a);
        assertTrue(txt.contains("Protection: OFF"));
        assertTrue(txt.contains("Contacts access: NOT given"));
        assertTrue(txt.contains("9123456789"));
        assertTrue(txt.contains("(hidden)"));

        // Turn on protection -> opens Android's "set as spam app" screen
        ShadowRoleManager srm = shadowOf(a.getSystemService(RoleManager.class));
        srm.addAvailableRole(RoleManager.ROLE_CALL_SCREENING);
        ((Button) byTag(a, "btn_role")).performClick();
        Intent next = shadowOf(a).getNextStartedActivity();
        assertNotNull("role request screen must open", next);
        srm.addHeldRole(RoleManager.ROLE_CALL_SCREENING);
        shadowOf(a).receiveResult(next, android.app.Activity.RESULT_OK, null);
        assertTrue(screenText(a).contains("Protection: ON"));
        assertNull(byTag(a, "btn_role"));

        // Give contacts access -> asks Android for permission
        ((Button) byTag(a, "btn_contacts")).performClick();
        ShadowActivity.PermissionsRequest pr = shadowOf(a).getLastRequestedPermission();
        assertEquals(Manifest.permission.READ_CONTACTS, pr.requestedPermissions[0]);
        shadowOf(app).grantPermissions(Manifest.permission.READ_CONTACTS);
        a.onRequestPermissionsResult(pr.requestCode, pr.requestedPermissions, new int[]{0});
        assertTrue(screenText(a).contains("Contacts access: given"));

        // Add to spam list: empty, then real number, then duplicate
        ((Button) byTag(a, "btn_add")).performClick();
        assertTrue(s.spamList().isEmpty());
        ((EditText) byTag(a, "input_number")).setText("+91 88888 77777");
        ((Button) byTag(a, "btn_add")).performClick();
        assertTrue(s.isSpam("8888877777"));
        assertNotNull(byTag(a, "btn_remove_8888877777"));
        ((EditText) byTag(a, "input_number")).setText("08888877777");
        ((Button) byTag(a, "btn_add")).performClick();
        assertEquals(1, s.spamList().size());

        // Mark spam forever from the blocked-calls log
        ((Button) byTag(a, "btn_mark_9123456789")).performClick();
        assertTrue(s.isSpam("9123456789"));
        assertNull(byTag(a, "btn_mark_9123456789"));

        // Remove from spam list
        ((Button) byTag(a, "btn_remove_8888877777")).performClick();
        assertFalse(s.isSpam("8888877777"));
        assertNull(byTag(a, "btn_remove_8888877777"));

        // Close and reopen the app: data is still there
        c.pause().stop().destroy();
        MainActivity b = Robolectric.buildActivity(MainActivity.class).setup().get();
        assertTrue(screenText(b).contains("9123456789"));
        assertNotNull(byTag(b, "btn_remove_9123456789"));
    }
}
