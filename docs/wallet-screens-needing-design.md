# Wallet screens that need a design

For the designer. Date: 2026-12-10.

The real wallet (`/sy-en/settings/wallet`) follows the XD file wherever the file has a
board. The screens below have **no board**. We built them from the parts of the
wallet sheets:
- the sheet from y 90 with 50 px corners;
- the title row and the "try**dos** | **rdb**" brand;
- the grey fields, the 60 px buttons and the code boxes.

They live in their own files, away from the design screens:
- `components/DemoApp1/screens/WalletLiveSheets.tsx`
- `components/DemoApp1/screens/WalletLiveTools.tsx`

When a board comes, only these files change.

A picture of every screen: `C:\Users\DELL\wallet-shots\wallet-xd-and-backend-gaps.png`.

## First use (before the first link, cash-out or PIN change)

| Screen | What it shows | `data-pw` |
|---|---|---|
| Your legal name | the name exactly as on the ID; it locks at once | `wallet-flow-setup` (step `name`) |
| Trust this device | why, and "Send code" (WhatsApp) | `wallet-flow-setup` (step `device`) |
| WhatsApp code | 6 code boxes | `wallet-flow-setup` (step `code`) |
| Your devices | the 2 trusted devices, with Remove, when the limit is reached | `wallet-flow-setup` (step `devices`) |
| This device is trusted | the date cash-out opens (72 h later) | `wallet-flow-setup` (step `trusted`) |

## PIN approval (before each link and cash-out)

| Screen | What it shows | `data-pw` |
|---|---|---|
| Enter your PIN | 6 boxes, "Forgot your PIN?" | `wallet-flow-approve` |
| WhatsApp code | above 200 USD | `wallet-flow-approve` |
| Create your PIN | 6 boxes, twice | `wallet-flow-approve` |
| Change PIN | the current PIN, then the new one twice | `wallet-tool-pin` |

## Top-up from rdb (after "Connect & Request From Your rdb", board – 32)

| Screen | What it shows | `data-pw` |
|---|---|---|
| Top-up code | amount, state, 10-digit code, QR, "Open the rdb app", time left, Cancel | `wallet-flow-topup` |
| Top-up end | added / expired / cancelled / not added | `wallet-flow-topup` |

## The rdb link

| Screen | What it shows | `data-pw` |
|---|---|---|
| Link: why and how | the first step | `wallet-flow-link` |
| Link: waiting | QR, link code, 10-minute countdown, open the app (and the website when `web_url` is set) | `wallet-flow-link` |
| Link: linked | masked name, the first cash-out date, Remove link | `wallet-flow-link` |

## Cash-out to rdb (after "Withdrawal To rdb", board – 35)

| Screen | What it shows | `data-pw` |
|---|---|---|
| Sending / processing / waiting for approval | the state while it is not final | `wallet-flow-cash-out` |
| Refused | "Not sent, the money is back in your wallet" | `wallet-flow-cash-out` |
| Cash-out history | every cash-out, more load on scroll | `wallet-tool-history` |

A **paid** cash-out uses the design's receipt (board – 18). It needs no new board.

## Wallet settings and page states

| Screen | What it shows | `data-pw` |
|---|---|---|
| Statement | loads on scroll; a skeleton line shows while the next lines load; the old wallet's lines come last | `wallet-statement-next` |
| Wallet settings | 6 rows under the statement, as the rows of board – 16, with no title | `wallet-menu` |
| Hidden balance | the eye beside the total puts stars on every card | `wallet-eye` |
| Skeletons | the cards, the statement, the ways to pay, the cash-out history, the devices, the PIN page, the top-up code | `…-loading` |
| Ways to pay | every channel's limits, fee and state | `wallet-tool-methods` |
| My devices | the trusted devices, the 72 h wait, Remove | `wallet-tool-devices` |
| My legal name | the masked name, its state, "Show full name" | `wallet-tool-name` |
| Message | the backend's own words for every refusal, and Close | `wallet-flow-message` |
| Wallet not available | a line under "Your Total Balance" | `wallet-notice` |
| Frozen wallet | a grey card, the balance that is kept, why under the cards in a dashed box; a tap on Cash Out shows the reason | `wallet-frozen-note` |
| Empty, error | no board for any of them | — |

## Cards for currencies the design does not draw

The design draws a USD and an SYP card. The backend may return other currencies
(for example EUR). The app then shows the USD card's layout, with the currency's
symbol (`€`) in place of the picture. A board for this card is welcome.
