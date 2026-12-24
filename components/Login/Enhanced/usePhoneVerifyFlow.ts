'use client';

import { useRef, useState } from 'react';
import { useAppStore } from 'store';
import AuthService from 'services/auth';
import { LogError, translateFunction } from 'utils/functions';
import { getNumberLockRemaining, isSessionCapReached } from 'utils/otpLocks';
import { GA_BUTTONS_NAMES, GA_EVENT_NAMES } from 'utils/GAEvents';
import { GAevent } from 'utils/gtag';
import { normalizeDialInput } from './ui/RdbPhoneInput';

export type PhoneVerifyStep = 'enter-phone' | 'select-method' | 'enter-pin';

/**
 * Wrong codes allowed per code sent, after which the boxes go dead until a new
 * code arrives. Fixed in the build on purpose — no env var, no remote setting.
 * The login page (`NewLoginWidget`) imports this rather than keeping its own
 * 3, so the two copies of the counter can never disagree about the number.
 */
export const MAX_VERIFY_ATTEMPTS = 3;

type Method = 'sms' | 'whatsapp' | '';

// 'send-phone' is never set (the phone step has nothing to await) but stays in
// the union so hosts that compare against it — VerifyPhoneFlow passes
// `loading === 'send-phone'` straight through to NewEnterPhoneScreen — keep
// type-checking against a literal that is actually part of this type.
type LoadingState = '' | 'send-phone' | 'send-pin' | 'resend-pin' | 'verify-pin';

export interface UsePhoneVerifyFlowOptions {
    /** Pre-filled number. When `phoneLocked` is true the flow starts at the method step. */
    initialPhone?: string | null;
    /** The account already owns this number — do not let the user swap it. */
    phoneLocked?: boolean;
    /** Injected so a caller can verify against a different endpoint (e.g. the
     *  settings flow's VerifyOtpForUpdatePhone instead of VerifyOtp). */
    verify: (code: string, verificationId: string) => Promise<unknown>;
    /**
     * `phone`: the number the code was sent to, digits only. A host that let
     * the shopper type the number (the phone change) reads it here.
     */
    onSuccess: (result: unknown, phone: string) => void;
    lang?: string;
    /**
     * Builds the message to show as `error` when a send is blocked by the
     * client-side cooldown/cap guard. Omit when the host already renders its
     * own cooldown/cap message (VerifyPhoneFlow's select-method screen reads
     * the phone value itself) — the block then stays silent, matching that
     * screen's existing behaviour. A host with no such screen supplies this to
     * surface a visible error instead.
     */
    blockedMessage?: (secondsRemaining: number) => string;
    /**
     * Runs right after a send moves the step to 'enter-pin', for a host that
     * tracks its own layout-only state alongside the step (VerifyPhoneFlow's
     * slide-transition direction).
     */
    onAdvance?: () => void;
    /** Distinguishes LogError scenarios per host component. */
    source: string;
}

export interface UsePhoneVerifyFlowResult {
    step: PhoneVerifyStep;
    setStep: (step: PhoneVerifyStep) => void;
    phone: string;
    setPhone: (phone: string) => void;
    method: Method;
    pin: string;
    setPin: (pin: string) => void;
    isValidPin: 'valid' | 'notvalid' | '';
    error: string;
    setError: (error: string) => void;
    loading: LoadingState;
    /**
     * The boxes are spent: `MAX_VERIFY_ATTEMPTS` wrong codes have been entered
     * since the last code arrived. A host feeds this to its pin inputs as both
     * `disabled` and `isExpired` — the second one is what closes the on-screen
     * keypad, which `disabled` alone does not do. Cleared by a code that arrives.
     */
    attemptsLocked: boolean;
    /**
     * Sends the OTP for the first time (or after a method switch) and, on
     * success, advances to 'enter-pin'.
     *
     * Resolves to `false` when the send was refused — by the client guard
     * before the request, or by the limiter / backend after it. A host needs
     * that to tell the two cooldowns apart: `services/auth.ts` arms the same
     * per-number lock on a *successful* send too (so the resend is throttled),
     * so "a cooldown is running" on its own does not mean a send failed.
     */
    sendMethod: (selected: 'sms' | 'whatsapp') => Promise<boolean>;
    /** Resends on the already-selected method without changing step. */
    resend: () => Promise<void>;
    verifyPin: (inputPin: string) => Promise<void>;
}

/**
 * Layout-independent phone verify flow: state plus the send/verify/resend
 * calls against `AuthService` and the client-side OTP guard
 * (`utils/otpLocks`). Used by `VerifyPhoneFlow` (the new login screens, full
 * screen); the JSX, the layout, the animation and how a blocked send is
 * surfaced stay with the caller.
 */
export function usePhoneVerifyFlow({
    initialPhone,
    phoneLocked = false,
    verify,
    onSuccess,
    lang = 'en',
    blockedMessage,
    onAdvance,
    source,
}: UsePhoneVerifyFlowOptions): UsePhoneVerifyFlowResult {
    const translate = (key: string) => translateFunction(key, lang);
    // Per-field selector: a whole-store destructure would re-render every host
    // of this hook (cart, re-auth widget, session-expired prompt, settings) on
    // any unrelated store write.
    const verficationID = useAppStore((s) => s.verficationID);

    const startsAtMethod = Boolean(phoneLocked && initialPhone);
    const [step, setStep] = useState<PhoneVerifyStep>(startsAtMethod ? 'select-method' : 'enter-phone');
    // `phone` is digits only, everywhere. The screens render it as `+{phone}`
    // and `AuthService.SendOtp` is given it raw, so a seed value carrying its
    // own prefix — `userProfile.phone` is stored as "+963…", and the settings
    // form hands over whatever the shopper typed — would otherwise show "++963…"
    // and send a differently-shaped number than the login flow does.
    // `normalizeDialInput` is the same helper RdbPhoneInput applies to typed
    // input, so a seeded number and a typed one end up identical.
    const [phone, setPhone] = useState(normalizeDialInput(initialPhone || ''));
    const [method, setMethod] = useState<Method>('');
    const [pin, setPin] = useState('');
    const [isValidPin, setIsValidPin] = useState<'valid' | 'notvalid' | ''>('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState<LoadingState>('');
    // Wrong codes since the last code arrived. STATE, not a ref like
    // `attemptsRef` below, because the boxes and the "tries left" line are drawn
    // from it — a ref change draws nothing. The two counters are deliberately
    // separate and count different things; see `attemptsRef`.
    const [wrongCodes, setWrongCodes] = useState(0);

    // The pin inputs can fire onComplete twice inside one tick, before `loading`
    // has re-rendered, and each extra submit burns a server-side attempt.
    const verifyingRef = useRef(false);
    // Verify attempts made since the last successful send — read inside the
    // resend's GA payload the way the login page (`NewLoginWidget`) does with its own
    // `attemptsRef`. A ref (not state) because it's read inside an async
    // callback and must reflect the count as of the request, not of render.
    //
    // This is NOT the cap's counter. It counts EVERY verify, the successful one
    // included, and it exists for the analytics payload. `wrongCodes` above
    // counts only the failed ones. Pointing one at the other would silently
    // change what the `attempts` field on VERIFY_OTP / RESEND_OTP reports.
    const attemptsRef = useRef(0);

    const attemptsLocked = wrongCodes >= MAX_VERIFY_ATTEMPTS;

    /**
     * What the shopper reads after a failed check. Built from the count passed
     * in, never from `wrongCodes` — inside the catch the state value is still
     * the pre-failure one, which would say "Tries left: 3" on the first failure
     * and make the cap four checks instead of three.
     */
    const attemptMessage = (wrong: number) =>
        wrong >= MAX_VERIFY_ATTEMPTS
            ? translate('Too many wrong codes. Ask for a new code.')
            : `${translate('Please Enter The Correct Code Sent To Your Phone')} — ${translate('Tries left')}: ${MAX_VERIFY_ATTEMPTS - wrong}`;

    /**
     * A failed request carries either a backend message (already localised by
     * the API) or nothing useful — fall back to a translated generic line rather
     * than showing "undefined" or an internal string.
     */
    const errorText = (e: unknown) => {
        const message = e instanceof Error ? e.message : '';
        const useful = message && message !== 'Wrong Code' && message !== 'user not found';
        return useful ? message : translate('Something went wrong');
    };

    /**
     * Error text for a failed send/resend. A send the limiter blocked has
     * already armed the client cooldown (`utils/otpLocks`) from the same
     * response, and the screens render a live countdown off that lock — so the
     * server's static "Please wait N seconds before trying again" is dropped.
     * Keeping it would park it in the very slot the countdown occupies, hidden
     * behind it and then revealed the instant the countdown reaches 0: a second
     * timer, frozen on the number it was issued with, that never ticks down.
     */
    const sendErrorText = (e: unknown) => (getNumberLockRemaining(phone) > 0 ? '' : errorText(e));

    const sendMethod = async (selected: 'sms' | 'whatsapp') => {
        if (loading) return false;
        const remaining = getNumberLockRemaining(phone);
        // The screen renders its own cooldown / cap message when `blockedMessage`
        // is omitted, so returning silently still leaves the user with an
        // explanation on screen.
        if (remaining > 0 || isSessionCapReached(phone)) {
            if (blockedMessage) setError(blockedMessage(remaining));
            return false;
        }
        setMethod(selected);
        setError('');
        setLoading('send-pin');
        // Mirrors NewLoginWidget's handleSelectMethod: fired on send
        // intent (before the server result), attributed to this hook's host
        // via `source` since this flow has no login/signup mission of its own.
        GAevent({
            action: GA_EVENT_NAMES.SEND_OTP,
            params: {
                method: selected,
                source,
                button_name:
                    selected === 'whatsapp'
                        ? GA_BUTTONS_NAMES.CHOOSE_WHATSAPP_BUTTON
                        : GA_BUTTONS_NAMES.CHOOSE_SMS_BUTTON,
            },
        });
        try {
            await AuthService.SendOtp(phone, selected === 'whatsapp' ? 1 : 0, () => {});
            attemptsRef.current = 0;
            setWrongCodes(0);
            setPin('');
            setIsValidPin('');
            setLoading('');
            setStep('enter-pin');
            onAdvance?.();
            return true;
        } catch (e) {
            setLoading('');
            setError(sendErrorText(e));
            LogError({ error: e, scenario: `Error sending OTP in ${source}` });
            return false;
        }
    };

    const resend = async () => {
        if (!phone || !method || loading) return;
        if (getNumberLockRemaining(phone) > 0) return;

        setError('');
        setLoading('resend-pin');
        // Mirrors NewLoginWidget's handleResendOtp.
        GAevent({
            action: GA_EVENT_NAMES.RESEND_OTP,
            params: {
                method,
                attempts: attemptsRef.current,
                source,
                button_name: GA_BUTTONS_NAMES.RESEND_OTP_BUTTON,
            },
        });
        try {
            await AuthService.SendOtp(phone, method === 'whatsapp' ? 1 : 0, () => {});
            attemptsRef.current = 0;
            setWrongCodes(0);
            setPin('');
            setIsValidPin('');
            setLoading('');
        } catch (e) {
            setLoading('');
            setError(sendErrorText(e));
            LogError({ error: e, scenario: `Error resending OTP in ${source}` });
        }
    };

    const verifyPin = async (inputPin: string) => {
        if (loading || verifyingRef.current) return;
        verifyingRef.current = true;
        attemptsRef.current += 1;
        setError('');
        setLoading('verify-pin');
        try {
            const result = await verify(inputPin, verficationID as string);
            setIsValidPin('valid');
            setLoading('');
            // Let the green "valid" state land before the host tears us down.
            //
            // Do NOT add a `clearTimeout` cleanup here. `AuthService.VerifyOtp`
            // (services/auth.ts) calls `setShouldAuthinticated(false)` BEFORE it
            // resolves. `NavbarClient.tsx` gates `ConfirmMobilePhoneWidget` /
            // `SessionExpiredWidget` on that marker (and the settings overlays
            // gate `VerifyPhoneFlow` on it too), so by the time this timer fires
            // the whole subtree — widget, VerifyPhoneFlow, this hook — has
            // already unmounted. `handleSuccess`/`onSuccess` in the host only
            // runs because this detached timer survives the unmount, carrying
            // the pre-clear state in its closure. Clearing it on unmount would
            // silently drop `verify_completed_returned_to_checkout`,
            // `setAddStory(true)` for "open Story", `ChatConroller(true)` for
            // "open chat", and the `expiredSessionPhone` cleanup — with no error
            // anywhere to flag it.
            setTimeout(() => onSuccess(result, phone), 600);
        } catch (e) {
            setLoading('');
            const isUserNotFound = e instanceof Error && e.message === 'user not found';
            const isWrongCode =
                !((e as any)?.isServerError) &&
                (e instanceof Error &&
                    (e.message === 'Wrong Code' || e.message.toLowerCase().includes('wrong code')));

            if (isUserNotFound) {
                // Not a wrong code, so no try is spent. Say why the check
                // failed: these hosts have no "not registered" screen of their
                // own, so without this line the boxes just empty.
                setIsValidPin('');
                setPin('');
                setError(translate('Sorry, This Number Is Not Registered With Us !'));
            } else if (isWrongCode) {
                const next = wrongCodes + 1;
                setWrongCodes(next);
                setIsValidPin('notvalid');
                setError(attemptMessage(next));
                setTimeout(() => {
                    setIsValidPin('');
                    setPin('');
                }, 1500);
            } else {
                // Server / network / timeout error:
                // Clear the OTP immediately, do not burn attempts, and show the failure message.
                setIsValidPin('');
                setPin('');
                setError(errorText(e));
            }
            LogError({ error: e, scenario: `Error verifying OTP in ${source}` });
        } finally {
            // Released once the request settled: a retry, or a resend that brings
            // the user back here, must not stay blocked.
            verifyingRef.current = false;
        }
    };

    return {
        step,
        setStep,
        phone,
        setPhone,
        method,
        pin,
        setPin,
        isValidPin,
        error,
        setError,
        loading,
        attemptsLocked,
        sendMethod,
        resend,
        verifyPin,
    };
}
