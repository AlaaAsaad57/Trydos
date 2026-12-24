"use client";

import dynamic from "next/dynamic";
import AuthOverlay from "components/Login/Enhanced/AuthOverlay";
import auth from "services/auth";
import { translateFunction } from "utils/functions";
import { isSamePhone } from "../changePhone";

// The phone screens open only when the shopper changes the number: their own
// chunk. AuthOverlay is the white full screen they are drawn on, so it is on
// show while the chunk loads.
const VerifyPhoneFlow = dynamic(() => import("components/Login/Enhanced/VerifyPhoneFlow"), { ssr: false });

/**
 * The phone change of the client Information screen (item 8.7): the sign-in's
 * own screens, full screen, with the page kept under them (A-19).
 *
 * The steps and the requests are the old personal info form's:
 *  1. the shopper types the NEW number (the old form had a field for it; the
 *     new design has none, so the flow's own phone step takes it);
 *  2. SMS or WhatsApp sends a code to that number (the `sendOtp` Server
 *     Action, with its limits);
 *  3. the code is checked on the core backend's phone-update path
 *     (`VerifyOtpForUpdatePhone`), which answers with the `id_token` the
 *     profile save must carry.
 * `onVerified` gets that token and the number, and saves the profile.
 */
export default function ChangePhoneFlow({
  language,
  currentPhone,
  onClose,
  onVerified,
}: {
  language: string;
  /** The number the account has now: the flow refuses it as the new one. */
  currentPhone: string;
  onClose: () => void;
  onVerified: (idToken: string, phone: string) => void;
}) {
  return (
    <AuthOverlay>
      <VerifyPhoneFlow
        source="ChangePhoneFlow"
        // A NEW number: the screens say "Change Your Number !".
        authType="changePhone"
        initialPhone={null}
        refusePhone={(typed) =>
          isSamePhone(typed, currentPhone)
            ? translateFunction("This is already your phone number.", language)
            : ""
        }
        verify={(code, verificationId) => auth.VerifyOtpForUpdatePhone(code, verificationId)}
        onSuccess={(idToken, phone) => onVerified(String(idToken), phone)}
        onClose={onClose}
        lang={language}
      />
    </AuthOverlay>
  );
}
