'use client';

import { useEffect, useRef, useState } from 'react';
import {
    createQrSession,
    getQrStatus,
    MAX_QR_CODES,
    QR_POLL_MS,
    type QrStatus,
} from 'services/qrLogin';

/**
 * What the QR sheet shows (item 8.10 of UI-MIGRATION-MISSING-FEATURES.md).
 * The same steps as the old QR login screen:
 *
 * - 'loading'     a code is being made
 * - 'pending'     the code is on show, nobody scanned it yet
 * - 'scanned'     the app scanned it, and the shopper must approve there
 * - 'completing'  the app approved, and this browser is signing in
 * - 'rejected'    the shopper said no in the app
 * - 'stopped'     MAX_QR_CODES codes ran out in a row: wait for "Show a new code"
 * - 'error'       a call failed
 */
export type QrCodeStep =
    | 'loading'
    | 'pending'
    | 'scanned'
    | 'completing'
    | 'rejected'
    | 'stopped'
    | 'error';

type Code = { requestId: string; qrPayload: string };

/**
 * The step after one status answer, or null when nothing changes.
 * `approved` is not here: the caller signs in first, and that can fail.
 */
export function stepForStatus(status: QrStatus, now: QrCodeStep): QrCodeStep | null {
    if (status === 'scanned' && now !== 'scanned') return 'scanned';
    if (status === 'denied') return 'rejected';
    return null;
}

/**
 * The words in the sheet's message box for a step, as an English key, or ''
 * for a step that has none.
 */
export function messageKeyFor(step: QrCodeStep): string {
    if (step === 'rejected') return 'Login was declined on your phone';
    if (step === 'error') return 'Something went wrong';
    if (step === 'scanned') return 'Scanned — confirm on your phone to continue';
    return '';
}

/** True for a step that ends with "Show a new code". */
export const needsNewCode = (step: QrCodeStep) =>
    step === 'rejected' || step === 'stopped' || step === 'error';

/**
 * QR login, Direction A: this signed-out browser shows a code, the signed-in
 * app scans it and approves, and this browser signs in.
 *
 * `active` is true while the sheet is open. `onApproved` gets the request ID
 * once the app approved; it signs this browser in. When it throws, the step
 * is 'error'.
 *
 * Calls (all to our own routes, the core backend is behind them):
 *   POST /api/qr-login/create        → the code
 *   GET  /api/qr-login/status?id=…   → every QR_POLL_MS, one call at a time
 */
export function useQrLoginCode(
    active: boolean,
    onApproved?: (requestId: string) => Promise<void> | void,
) {
    const [step, setStep] = useState<QrCodeStep>('loading');
    const [code, setCode] = useState<Code | null>(null);
    // Codes made in a row without a scan. "Show a new code" starts it again.
    const codes = useRef(0);
    // The sheet's opening that the running calls belong to. An answer for an
    // older opening is dropped.
    const run = useRef(0);
    const opened = useRef(false);
    const completed = useRef(false);
    const approved = useRef(onApproved);

    useEffect(() => {
        approved.current = onApproved;
    }, [onApproved]);

    const start = async () => {
        if (codes.current >= MAX_QR_CODES) {
            setStep('stopped');
            return;
        }
        codes.current += 1;
        completed.current = false;
        const mine = run.current;
        setStep('loading');
        try {
            const data = await createQrSession();
            if (mine !== run.current) return;
            if (!data?.requestId || !data?.qrPayload) throw new Error('malformed session response');
            setCode({ requestId: data.requestId, qrPayload: data.qrPayload });
            setStep('pending');
        } catch {
            if (mine !== run.current) return;
            setCode(null);
            setStep('error');
        }
    };

    const showNewCode = () => {
        codes.current = 0;
        void start();
    };

    // One code per opening. React StrictMode runs this twice on mount; the
    // second run finds `opened` set and makes no second code.
    useEffect(() => {
        if (!active) {
            opened.current = false;
            run.current += 1;
            return;
        }
        if (opened.current) return;
        opened.current = true;
        codes.current = 0;
        setCode(null);
        void start();
    }, [active]);

    useEffect(
        () => () => {
            // Gone: every answer still on its way is dropped.
            run.current += 1;
            opened.current = false;
        },
        [],
    );

    useEffect(() => {
        if (!active) return;
        if (step !== 'pending' && step !== 'scanned') return;
        if (!code) return;

        // The next call starts after the last one answered, so only one status
        // call ever waits. Two at once could each see "expired" and make two codes.
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        const poll = async () => {
            try {
                const res = await getQrStatus(code.requestId);
                if (stopped) return;
                if (res.status === 'expired') {
                    void start();
                    return;
                }
                if (res.status === 'approved') {
                    if (completed.current) return;
                    completed.current = true;
                    // The new step ends this effect (`stopped`), so the sheet's
                    // opening, not `stopped`, says if the answer still counts.
                    const mine = run.current;
                    setStep('completing');
                    try {
                        await approved.current?.(code.requestId);
                    } catch {
                        if (mine === run.current) setStep('error');
                    }
                    return;
                }
                const next = stepForStatus(res.status, step);
                if (next === 'scanned') {
                    // Someone scanned, so the code limit starts again.
                    codes.current = 0;
                    setStep('scanned');
                } else if (next === 'rejected') {
                    setStep('rejected');
                    return;
                }
            } catch (e) {
                if (stopped) return;
                // 403: this browser no longer holds the secret of this code (another
                // tab made a newer one). It can never sign in here, so make a new
                // code. MAX_QR_CODES still limits it.
                if ((e as { status?: number })?.status === 403) {
                    void start();
                    return;
                }
                // Anything else, such as a network cut: keep asking.
            }
            if (!stopped) timer = setTimeout(poll, QR_POLL_MS);
        };
        timer = setTimeout(poll, QR_POLL_MS);
        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [active, step, code]);

    return { step, qrPayload: code?.qrPayload ?? '', showNewCode };
}
