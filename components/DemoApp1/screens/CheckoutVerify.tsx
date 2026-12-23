"use client";

import dynamic from "next/dynamic";
import AuthOverlay from "components/Login/Enhanced/AuthOverlay";
import auth from "services/auth";
import { useAppStore } from "store";
import { isValidPhone } from "utils/phone";

// The phone screens open only when a phone must be verified: their own chunk.
// AuthOverlay is the white full screen they are drawn on, so it is on show
// while the chunk loads.
const VerifyPhoneFlow = dynamic(() => import("components/Login/Enhanced/VerifyPhoneFlow"), { ssr: false });

/**
 * The phone check of an order, over the bag or the checkout (A-27): the
 * sign-in's own screens, full screen, with the page kept under them. After it
 * the order goes on where it stopped.
 *
 * A shopper whose number is on file only gets the code for that number; a
 * guest says who they are first (`withIntro`).
 */
export default function CheckoutVerify({
  language,
  onClose,
  onVerified,
}: {
  language: string;
  onClose: () => void;
  onVerified: () => void;
}) {
  const phone = useAppStore((s) => s.userProfile?.phone);
  const known = isValidPhone(phone);
  return (
    <AuthOverlay>
      <VerifyPhoneFlow
        withIntro
        source="CheckoutVerify"
        initialPhone={known ? String(phone) : null}
        phoneLocked={known}
        verify={(code, verificationId) => auth.VerifyOtp(code, verificationId)}
        onClose={onClose}
        onSuccess={onVerified}
        lang={language}
      />
    </AuthOverlay>
  );
}
