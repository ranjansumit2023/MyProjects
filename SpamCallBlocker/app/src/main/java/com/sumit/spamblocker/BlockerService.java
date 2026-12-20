package com.sumit.spamblocker;

import android.net.Uri;
import android.telecom.Call;
import android.telecom.CallScreeningService;
import android.telecom.TelecomManager;

/** Android calls this for every incoming call once the app is set as the phone's spam app. */
public class BlockerService extends CallScreeningService {
    @Override
    public void onScreenCall(Call.Details d) {
        boolean block = false, silence = false;
        try {
            if (d.getCallDirection() == Call.Details.DIRECTION_INCOMING) {
                Uri h = d.getHandle();
                String raw = h == null ? null : h.getSchemeSpecificPart();
                boolean hidden = d.getHandlePresentation() != TelecomManager.PRESENTATION_ALLOWED;
                Rules.Verdict v = Screener.screen(this, raw, hidden, System.currentTimeMillis());
                block = v.block;
                silence = v.silence;
            }
        } catch (Exception e) {
            block = false; silence = false; // on any fault, let the call ring rather than lose a genuine call
        }
        CallResponse.Builder b = new CallResponse.Builder();
        if (block) {
            b.setDisallowCall(true).setRejectCall(true).setSkipCallLog(false).setSkipNotification(true);
        } else if (silence) {
            b.setSilenceCall(true); // call comes through without ringing; you can still see and answer it
        }
        respondToCall(d, b.build());
    }
}
