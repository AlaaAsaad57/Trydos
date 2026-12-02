/**
 * The words of the real wallet's flows (components/DemoApp1/walletLive.tsx,
 * screens/WalletLiveSheets.tsx): the setup, the PIN, the RDB link, the top-up
 * from RDB and the cash-out to RDB. The XD file draws none of these steps.
 *
 * `{bank}` is the bank's name, drawn Bold (`WithBank`); `{date}` a date.
 * Every key is in public/translations/translations.{ar,tr,ku}.js.
 */

/** Labels, titles and states: English shows them with a capital on every word. */
export const WALLET_LIVE_LABELS = [
  "Linked",
  "Not linked",
  "Waiting for approval",
  "{bank} account",
  "Your legal name",
  "Full name (Exact ID)",
  "Save",
  "Trust this device",
  "Send code",
  "Your devices",
  "This device is trusted",
  "Continue",
  "Forgot your PIN?",
  "Try again",
  "Code expires in",
  "Open the {bank} app",
  "Link your {bank} account",
  "Link my {bank} account",
  "Approve in the {bank} app",
  "Your {bank} account is linked",
  "Account name",
  "Remove link",
  "Receipt",
  "Reference",
  "Enter your PIN",
  "Create your PIN",
  "Enter your PIN again",
  "Enter a new PIN",
  "Waiting for payment…",
  "Added to your wallet",
  "Expired, not paid",
  "Not added",
  "Reversed",
  "Sending…",
  "Processing…",
  "Sent to your {bank} account",
  "Adjustment",
  "Cash In Fee",
  "Cash Out Fee",
  "Opening Balance",
  "Reversal",
] as const;

/** Sentences: English shows them as written (KEEP_CASE). */
export const WALLET_LIVE_SENTENCES = [
  "Write your full name exactly as it is on your ID. You cannot change it later.",
  "To keep your money safe, we send a code to your WhatsApp to trust this device.",
  "For your safety, cash out opens on {date}.",
  "The two PINs are not the same",
  "Please wait…",
  "6 digits that are not easy to guess.",
  "Available for cash out on {date}",
  "Type this code in the {bank} app, or scan it.",
  "You approve the link in the {bank} app with your {bank} passcode. Use the same phone number in Trydos and {bank}.",
  "The request ended. Please try again.",
  "Open the {bank} app on this phone, or scan the code with it.",
  "Cash out to {bank} opens on {date}",
  "Not sent, the money is back in your wallet",
  "The wallet is not available right now",
] as const;
