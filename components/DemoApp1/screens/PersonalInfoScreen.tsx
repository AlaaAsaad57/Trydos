"use client";

import type { DemoKey } from "../../DemoApp/demoKeys";
import React, { useEffect, useState } from "react";
import { useAppStore } from "store";
import auth from "services/auth";
import {
  EmailVerificationRequiredError,
  normalizeEmail,
} from "services/customerEmail";
import { LogError, translateFunction } from "utils/functions";
import { parseFieldErrors } from "utils/fieldErrors";
import { useDemoNav } from "../screenNav";
import EmailCodeSheet from "./EmailCodeSheet";
import {
  GENDER_TO_BACKEND,
  useProfileData,
  type ProfileGender,
} from "../useProfileData";
import { C, fill, lineBox } from "../demo1Layout";
import {
  Field,
  FieldInput,
  InfoBanner,
  ScreenHeader,
  ScreenPage,
  WideButton,
} from "../ui";

/**
 * Personal Info — XD `Home Page – 88` to `– 92`.
 *
 *   92  reading — where the screen opens: `#FCFCFC` fields with no line, and
 *       "Edit" top right;
 *   88  after "Edit": white fields with a 0.5 `#D3D3D3` line;
 *   89  typing: "Cancel" top right; an email that is not verified yet stays
 *       grey (`#D3D3D3`);
 *   90  the email code sheet (below), opened by "Add & save" when the email
 *       is new;
 *   91  "Add & save"; a right code saves the form and goes back to reading.
 *
 * Fields: 406 x 55 at y 160 (name), 219 (email) and 278 (gender) — 12 under
 * the banner, then 4 apart; label 12
 * `#505050` on baseline +20, value 14 on +43. Gender is three words at x 68,
 * 186 and 326 — the picked one Medium `#1D1D1D`, the others Regular `#C3C3C3`.
 *
 * Real data (Stage 4): the fields start from the shopper's profile, and "Add
 * & save" sends the changed name, gender and e-mail with auth.UpdateProfile,
 * as the old form did (stories, chat and market, then the User-Data cookie).
 *
 * The e-mail code (customer-email-otp-frontend-guide.md, backend PR #699):
 * the core backend refuses a new e-mail that was not verified with a code,
 * and saves nothing of that request. That answer opens the code sheet
 * (EmailCodeSheet, `Home Page – 90`), which asks for the code. A right code
 * saves the e-mail (verify-otp), and the refused save goes again without it.
 *
 * On /demo the banner and the fields keep 12 px to both edges of the screen
 * (fluid, 406 on a 430 px phone). The gender words keep their x from the
 * left: they are words, not a block that stretches.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type FieldErrors = { name?: string; email?: string; gender?: string };

/**
 * The words start at x 68, 186 and 326. Each button is a slot as wide as the
 * step to the next word, with 12 px of padding round its word, so every word
 * lands on the file's x whatever width the browser gives it.
 */
const GENDERS: { id: ProfileGender; label: DemoKey; slot?: number }[] = [
  { id: "man", label: "Man", slot: 186 - 68 },
  { id: "women", label: "Women", slot: 326 - 186 },
  { id: "other", label: "Other" },
];

export default function PersonalInfoScreen() {
  const { t, back } = useDemoNav();
  const profile = useProfileData();
  // The screen opens to read (`Home Page – 92`); "Edit" makes the form editable.
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);
  // The e-mail on record, when the backend says it is verified. A profile
  // stored before the backend sent `is_email_verified` (PR #698) has no
  // answer: its e-mail counts as checked, as it did before.
  const verified = profile.emailVerified === false ? "" : profile.email;
  const [gender, setGender] = useState<ProfileGender | null>(profile.gender);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  /**
   * The e-mail a right code has already saved on the account, in the
   * backend's form (trimmed, lowercase). A later save (after another field
   * was refused) leaves it out and does not ask for a second code.
   */
  const [provedEmail, setProvedEmail] = useState<string | null>(null);
  /** The save that waits for the e-mail code; sent after a right code. */
  const [waitingSave, setWaitingSave] = useState<Record<string, unknown> | null>(
    null,
  );

  // The profile can arrive after the screen opens (the store fills from the
  // cookie and /customer/info). While the shopper is not editing, the fields
  // follow it.
  useEffect(() => {
    if (editing) return;
    setName(profile.name);
    setEmail(profile.email);
    setGender(profile.gender);
  }, [profile.name, profile.email, profile.gender, editing]);

  const emailChanged = email !== profile.email;
  const dirty =
    name !== profile.name || emailChanged || gender !== profile.gender;
  // The button is there for every change: a tap on it says what is wrong,
  // under the field it is about.
  const canSave = editing && dirty && !saving;
  const [errors, setErrors] = useState<FieldErrors>({});
  const clearError = (field: keyof FieldErrors) =>
    setErrors((old) => ({ ...old, [field]: undefined }));

  /**
   * The old form's rules, but not its shortest name of 8 letters: that one
   * refuses real names ("Sara A.").
   */
  const check = (): FieldErrors => {
    const found: FieldErrors = {};
    if (!name.trim()) found.name = translateFunction("Full name is required");
    if (emailChanged && email.trim() !== "" && !EMAIL.test(email.trim()))
      found.email = translateFunction("Please enter a valid email address");
    if (!gender) found.gender = translateFunction("Please select your gender");
    return found;
  };

  /** The fields the shopper changed, in the backend's form. */
  const changedFields = () => {
    const changed: Record<string, unknown> = {};
    if (name.trim() !== profile.name) changed.name = name.trim();
    if (gender && gender !== profile.gender)
      changed.gender = GENDER_TO_BACKEND[gender];
    // An emptied e-mail removes it. The backend asks for no code then.
    if (emailChanged) changed.email = normalizeEmail(email);
    return changed;
  };

  /**
   * The new e-mail `changed` carries, in the backend's form, or null. An
   * e-mail is new when it differs from the saved one after trimming and
   * lowercasing; the same address in other capitals is not.
   */
  const newEmailOf = (changed: Record<string, unknown>): string | null => {
    const typed = normalizeEmail(String(changed.email ?? ""));
    if (!typed || typed === normalizeEmail(profile.email ?? "")) return null;
    return typed;
  };

  /**
   * Sends `changed`. The core backend saves a new e-mail only through its
   * code check (send-otp, then verify-otp saves it), so the profile save
   * never carries one:
   *  1. A new e-mail opens the code sheet before any save (b48a3e999 on
   *     development). This does not need the backend to refuse first:
   *     backend PR #699 is not live, and without it a new e-mail was saved
   *     with no code.
   *  2. The backend's "verify the new email" answer still opens the sheet,
   *     as a second net.
   * `proved` is the e-mail a right code has just saved; the state is not
   * set yet in the same tap, so the sheet passes it here.
   */
  const save = async (changed: Record<string, unknown>, proved: string | null = provedEmail) => {
    const newEmail = newEmailOf(changed);
    if (newEmail && newEmail !== proved) {
      setWaitingSave(changed);
      setCodeFor(newEmail);
      return;
    }
    // The e-mail is the saved one (other capitals) or a proved one: the
    // profile save leaves it out.
    if (changed.email && (!newEmail || newEmail === proved)) {
      changed = { ...changed };
      delete changed.email;
    }
    if (!Object.keys(changed).length) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await auth.UpdateProfile(changed, useAppStore.getState().userProfile);
      setEditing(false);
    } catch (error) {
      if (error instanceof EmailVerificationRequiredError) {
        // The next step of the change, not an error: prove the e-mail with a
        // code, then send the rest again.
        setWaitingSave(changed);
        setCodeFor(normalizeEmail(String(changed.email ?? email)));
        return;
      }
      // The request layer already showed the refusal. Keep what the shopper
      // typed, so they can correct it (as the old form did).
      LogError({ error, scenario: "PersonalInfoScreen save" });
      // The core backend names the field it refused: its reason goes under it.
      const refused: FieldErrors = {};
      for (const { field, messages } of parseFieldErrors((error as Error)?.message) ?? [])
        if (field === "name" || field === "email" || field === "gender")
          refused[field] = messages.join(" ");
      setErrors(refused);
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setName(profile.name);
    setEmail(profile.email);
    setGender(profile.gender);
    setErrors({});
    setEditing(false);
  };

  const action = editing ? "Cancel" : "Edit";

  return (
    <ScreenPage
      testId="demo-personal-info"
      header={
        <ScreenHeader
          crumb={["Profile", "Personal Info"]}
          icon="titlePersonal"
          onBack={back}
          action={action}
          onAction={() => (editing ? reset() : setEditing(true))}
          t={t}
        />
      }
      footer={
        <>
          <WideButton
            testId="demo-personal-save"
            label={t("Add & save")}
            visible={canSave}
            // "Add & save" sends what changed. When the backend wants a
            // code for the new e-mail, the code sheet opens (`Home Page – 90`).
            onClick={() => {
              const found = check();
              setErrors(found);
              if (!Object.keys(found).length) void save(changedFields());
            }}
          />
          <EmailCodeSheet
            email={codeFor}
            t={t}
            send={(address) => auth.SendEmailOtp(address)}
            check={(address, code) => auth.VerifyEmailOtp(address, code)}
            // Closed without a right code: nothing was saved, and the form
            // keeps what the shopper typed.
            onClose={() => {
              setCodeFor(null);
              setWaitingSave(null);
            }}
            onVerified={(saved) => {
              // verify-otp saved the e-mail; send the rest of the change.
              // The address as the backend saved it; the sheet's own as a fallback.
              const proved = normalizeEmail(saved || codeFor || "");
              setProvedEmail(proved);
              const rest = { ...(waitingSave ?? {}) };
              delete rest.email;
              setCodeFor(null);
              setWaitingSave(null);
              void save(rest, proved);
            }}
          />
        </>
      }
    >
      <InfoBanner t={t} />

      <Field mt={12} label={t("full Name")} editing={editing}>
        <FieldInput
          testId="demo-personal-name"
          value={name}
          onChange={(value) => {
            setName(value);
            clearError("name");
          }}
          editing={editing}
          placeholder={t("Enter Full Name")}
        />
      </Field>
      <ErrorLine text={errors.name} testId="demo-personal-name-error" />

      <Field mt={4} label={t("Email")} editing={editing}>
        <FieldInput
          testId="demo-personal-email"
          type="email"
          inputMode="email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            clearError("email");
          }}
          editing={editing}
          placeholder={t("enter Email Address")}
          // Grey until the address is verified — `Home Page – 89`.
          color={verified === email ? C.ink : C.placeholder}
        />
      </Field>
      <ErrorLine text={errors.email} testId="demo-personal-email-error" />

      <Field mt={4} label={t("Gender")} editing={editing}>
        {/* The first word at x 68: the row starts 12 before it, under the label. */}
        <div
          className="flex shrink-0 min-w-0"
          style={{ marginInlineStart: 68 - 12 - 12 - 12 }}
        >
          {GENDERS.map((g) => {
            const on = g.id === gender;
            return (
              <button
                key={g.id}
                type="button"
                disabled={!editing}
                aria-pressed={on}
                data-pw={`demo-gender-${g.id}`}
                onClick={() => {
                  setGender(g.id);
                  clearError("gender");
                }}
                // The slot is the file's width, but it may shrink down to its
                // word: on a phone narrower than 430 px the field is narrower,
                // and the three words must still fit in it. On a 430 px phone
                // nothing shrinks, so every word is on the file's x.
                className={`text-start whitespace-nowrap ${editing ? "cursor-pointer" : ""} ${on ? "font-medium" : "font-normal"}`}
                style={{
                  width: g.slot,
                  padding: "6px 12px",
                  fontSize: 14,
                  lineHeight: `${lineBox(14)}px`,
                  color: on ? C.ink : C.hint,
                  transition: "color 0.2s",
                }}
              >
                {t(g.label)}
              </button>
            );
          })}
        </div>
      </Field>
      <ErrorLine text={errors.gender} testId="demo-personal-gender-error" />
    </ScreenPage>
  );
}

/** What is wrong with the field over it: a red line, only while there is something to say. */
function ErrorLine({ text, testId }: { text?: string; testId: string }) {
  if (!text) return null;
  return (
    <p
      role="alert"
      data-pw={testId}
      className="shrink-0 font-normal"
      style={{
        marginTop: 5,
        marginBottom: 5,
        marginInlineStart: 24,
        width: fill(24),
        fontSize: 11,
        lineHeight: `${lineBox(11)}px`,
        color: C.red,
      }}
    >
      {text}
    </p>
  );
}
