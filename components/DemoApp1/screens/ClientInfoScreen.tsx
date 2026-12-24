"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import auth from "services/auth";
import { useAppStore } from "store";
import { LogError, translateFunction } from "utils/functions";
import { parseFieldErrors } from "utils/fieldErrors";
import XdIcon from "../../DemoApp/XdIcon";
import { useDemoNav } from "../screenNav";
import { useProfileData } from "../useProfileData";
import { phoneForSave } from "../changePhone";
// Not lazy, as CheckoutVerify in the bag: its white full screen (AuthOverlay)
// must be there at the tap, while the phone screens' own chunk loads.
import ChangePhoneFlow from "./ChangePhoneFlow";
import Toast, { useToast } from "../chat/Toast";
import { C, SAFE_BOTTOM, fill, lineBox } from "../demo1Layout";
import { Box, ScreenHeader, ScreenPage, Stroke, Txt } from "../ui";

/** The names the core backend gives the phone when it refuses a save. */
const PHONE_FIELDS = new Set(["phone", "mobile_phone"]);

/** One card of a pair: half the row, less half the 4 px gap (201 of 406). */
const HALF = "calc((100% - 4px) / 2)";

/**
 * client Information — XD `Home Page – 87`.
 *
 * Six read-only cards, 55 tall, radius 15, `#FCFCFC`, from y 112 (12 under the
 * header), 4 px apart down and across: the id
 * (406 wide, with the QR on its right, which opens the client ID screen),
 * status and "client since", type and verified (201 wide, in pairs), and the
 * phone (406, with a 0.5 `#D3D3D3` line). Label 12 Regular `#C3C3C3` on
 * baseline +20, value 14 Medium on +43 — except "23 days", where the file
 * draws only the number Medium and the word Regular.
 *
 * At the bottom, two 406 x 56 request buttons (0.5 `#C3C3C3` line, text 14
 * Medium, centred), pinned to the bottom of the page like the login's buttons.
 *
 * "Change my Phone Number Request" changes the number at once, the way the old
 * personal info form did (item 8.7; the owner, 2026-12-24: "as development,
 * keep this UI"). It needs no new backend:
 *  1. ChangePhoneFlow: the new number, then a code by SMS or WhatsApp, checked
 *     on the core backend's phone-update path. A right code gives an `id_token`.
 *  2. `auth.UpdateProfile({ phone, id_token })` saves the number on the stories,
 *     chat and core backends, then in the store and the profile cookie. The
 *     phone card reads the store, so it shows the new number with no reload.
 * A refused save (a number another account has) is shown by the request
 * layer; the backend's reason for the phone also goes under the phone card.
 *
 * "Delete my account Request" has no service yet: it says "Soon available"
 * (A-8, backend C-4).
 *
 * Real values (D-31, A-8): the id, the phone, and "Verified" for a shopper
 * whose phone is on record. Status, type and "client since" have no source in
 * the profile yet, so those cards stay empty.
 *
 * On /demo the widths are fluid: every card and button keeps 12 px to both
 * edges of the screen, and the two cards of a pair share the width with the
 * file's 4 px gap. On a 430 px phone they are the file's 406 and 201.
 */
export default function ClientInfoScreen() {
  const { t, back, navigate, locale } = useDemoNav();
  const language = locale.split("-")[1];
  const profile = useProfileData();
  const [toast, showToast] = useToast();

  /** The phone change is open (the sign-in's screens, over this page). */
  const [changing, setChanging] = useState(false);
  /** The profile save with the new number is out. */
  const [saving, setSaving] = useState(false);
  /** Why the core backend refused the new number, or "". */
  const [refusal, setRefusal] = useState("");

  // The global auth surfaces win (session expired, phone re-verify): they use
  // the same scaled canvas, which can be on the page only once. Closed here,
  // and not only hidden, so the flow does not come back when they close.
  const loginOpen = useAppStore((s) => s.loginOpen);
  const shouldAuthinticated = useAppStore((s) => s.shouldAuthinticated);
  useEffect(() => {
    if (loginOpen || shouldAuthinticated) setChanging(false);
  }, [loginOpen, shouldAuthinticated]);

  const openChange = () => {
    if (saving) return;
    // The real app shows this screen to a signed-in shopper only (S4-4). The
    // /demo preview also draws it for a guest, who has no number to change.
    if (!profile.signedIn) return showToast(t("Soon available"));
    setRefusal("");
    setChanging(true);
  };

  /** A right code: save the number it proved, with the code's `id_token`. */
  const savePhone = async (idToken: string, phone: string) => {
    setChanging(false);
    setSaving(true);
    try {
      await auth.UpdateProfile(
        { phone: phoneForSave(phone), id_token: idToken },
        useAppStore.getState().userProfile,
      );
      showToast(translateFunction("Changes were saved", language));
    } catch (error) {
      // The request layer already showed the refusal, and UpdateProfile put
      // the old number back on the backends that had taken the new one.
      LogError({ error, scenario: "ClientInfoScreen: the new phone number was not saved" });
      const reasons = (parseFieldErrors((error as Error)?.message) ?? [])
        .filter(({ field }) => PHONE_FIELDS.has(field))
        .flatMap(({ messages }) => messages);
      setRefusal(reasons.join(" "));
    } finally {
      setSaving(false);
    }
  };

  const since =
    profile.clientSince === null ? (
      ""
    ) : (
      <>
        <bdi dir="ltr" className="font-medium">
          {profile.clientSince}
        </bdi>{" "}
        {t("days")}
      </>
    );

  return (
    <ScreenPage
      testId="demo-client-info"
      header={
        <ScreenHeader
          title="client Information"
          nudge={-2}
          onBack={back}
          t={t}
        />
      }
      footer={
        // 56 tall, 8 apart, the lower one 36 above the bottom, 12 px from
        // both edges.
        <div
          className="absolute flex flex-col"
          style={{
            left: 12,
            right: 12,
            bottom: `calc(36px + ${SAFE_BOTTOM})`,
          }}
        >
          {(
            [
              "Change my Phone Number Request",
              "Delete my account Request",
            ] as const
          ).map((label, i) => (
            <motion.button
              key={label}
              type="button"
              data-pw={i === 0 ? "demo-client-info-change-phone" : "demo-client-info-delete"}
              whileTap={{ scale: 0.98 }}
              // The save takes a few seconds (three backends): the button
              // waits, dimmed, as the save buttons of the other profile screens.
              disabled={i === 0 && saving}
              aria-busy={i === 0 && saving ? true : undefined}
              onClick={i === 0 ? openChange : () => showToast(t("Soon available"))}
              className="relative shrink-0 cursor-pointer font-medium"
              style={{
                opacity: i === 0 && saving ? 0.5 : 1,
                marginTop: i === 0 ? 0 : 8,
                width: "100%",
                height: 56,
                borderRadius: 15,
                background: C.card,
                fontSize: 14,
                lineHeight: `${lineBox(14)}px`,
                color: C.ink,
                // The file puts both words 1 px (and 1.33 px) past the centre.
                paddingInlineStart: i === 0 ? 2.67 : 2,
              }}
            >
              {t(label)}
              <Stroke color={C.hint} radius={15} />
            </motion.button>
          ))}
        </div>
      }
    >
      <Box
        mt={12}
        ml={12}
        w={fill(12)}
        h={55}
        radius={15}
        fill={C.card}
        className="flex items-start"
        style={{ padding: "8px 12px 0" }}
      >
        <div className="flex flex-col">
          <Txt size={12} color={C.hint}>
            {t("client ID")}
          </Txt>
          <Txt size={14} weight="medium" mt={6}>
            <bdi dir="ltr">{profile.clientId}</bdi>
          </Txt>
        </div>
        <button
          type="button"
          aria-label={t("client ID")}
          data-pw="demo-client-info-qr"
          onClick={() => navigate("settings/client-id")}
          // 39 x 39 at (367, 120): 8 down, 12 in from the end edge.
          className="shrink-0 ms-auto cursor-pointer active:opacity-70"
          style={{ width: 39, height: 39 }}
        >
          <XdIcon name="qrBig" size={39} />
        </button>
      </Box>

      {/* Two cards in a row share the row's width, 4 px apart. */}
      <div
        className="flex shrink-0"
        style={{ marginTop: 4, marginInlineStart: 12, width: fill(12) }}
      >
        <InfoCard w={HALF} label={t("client Status")} value="" />
        <InfoCard
          ml={4}
          w={HALF}
          label={t("client since")}
          value={since}
          weight="regular"
        />
      </div>
      <div
        className="flex shrink-0"
        style={{ marginTop: 4, marginInlineStart: 12, width: fill(12) }}
      >
        <InfoCard w={HALF} label={t("client type")} value="" />
        <InfoCard
          ml={4}
          w={HALF}
          label={t("client Verified")}
          value={profile.phoneVerified ? t("Verified") : ""}
          testId="demo-client-info-verified"
        />
      </div>
      <InfoCard
        mt={4}
        ml={12}
        w={fill(12)}
        label={t("client Phone Number")}
        value={<bdi dir="ltr">{profile.phone}</bdi>}
        line
        testId="demo-client-info-phone"
      />
      {/* The backend's reason for a refused number: the red line of the
          Personal Info fields (11 px, 5 under the card, 24 in). */}
      {refusal && (
        <p
          role="alert"
          data-pw="demo-client-info-phone-error"
          className="shrink-0 font-normal"
          style={{
            marginTop: 5,
            marginInlineStart: 24,
            width: fill(24),
            fontSize: 11,
            lineHeight: `${lineBox(11)}px`,
            color: C.red,
          }}
        >
          {refusal}
        </p>
      )}
      {changing && (
        <ChangePhoneFlow
          language={language}
          currentPhone={profile.phoneRaw}
          onClose={() => setChanging(false)}
          onVerified={savePhone}
        />
      )}
      {/* Over the two request buttons. */}
      <Toast text={toast} bottom={36 + 56 * 2 + 8 + 24} fixed />
    </ScreenPage>
  );
}

/** A read-only card: the 12 px label on baseline +20, the 14 px value on +43. */
function InfoCard({
  mt,
  ml,
  w,
  label,
  value,
  weight = "medium",
  line = false,
  testId,
}: {
  mt?: number;
  ml?: number;
  w: number | string;
  label: string;
  value: React.ReactNode;
  /** The file draws every value Medium except "23 days": the number Medium, the word Regular. */
  weight?: "regular" | "medium";
  line?: boolean;
  testId?: string;
}) {
  return (
    <Box
      mt={mt}
      ml={ml}
      w={w}
      h={55}
      radius={15}
      fill={C.card}
      stroke={line ? C.line : undefined}
      className="flex flex-col"
      style={{ padding: "8px 12px 0" }}
    >
      <Txt size={12} color={C.hint}>
        {label}
      </Txt>
      <Txt size={14} weight={weight} mt={6} data-pw={testId}>
        {value}
      </Txt>
    </Box>
  );
}
