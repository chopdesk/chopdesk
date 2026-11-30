# Voice assistant

Staff can speak to the app instead of typing. This page explains how it works and what is finished.

## Status

| Piece | State |
|---|---|
| Practice and teaching page (`/dashboard/voice`) | Working |
| Orders mic (`components/VoiceOrderMic.tsx`) | Working, mounted on the Orders page |
| Count mic for opening stock and closing count (`components/VoiceCountMic.tsx`) | Written, NOT mounted on `shift/page.tsx` or `shift/close/page.tsx` yet |
| Wake word "Hey Chopdesk" (`lib/voice/wake.ts`, `useWakeRecognizer.ts`) | Written, not used anywhere |
| Replaying saved sentences to measure accuracy | Not built (the data is being collected) |

## How a spoken order becomes a cart

1. `lib/voice/useRecognizer.ts` starts the browser speech recogniser and collects up to 3 alternative transcripts.
2. `lib/voice/best.ts` (`parseBest`) runs every alternative through the parser and keeps the one the menu understands best.
3. `lib/voice/parse.ts` (`parseVoiceLines`) turns text such as "jollof rice 300, beans fifty" into item and quantity lines. It handles spoken numbers, look-alike words ("for" heard instead of "four"), several items in one sentence, and the business's taught phrases.
4. Words that match no item are ranked by sound (`lib/voice/sound.ts`) and shown as "did you mean" choices. They are never added on their own.
5. The Orders page adds the lines to the cart (it never replaces the cart) and respects stock. The assistant reads back what it added and asks "Proceed to payment?".

The files `parse`, `sound`, `best`, `wake`, `rank` and `learned` are pure functions with no browser or database code, so they are easy to unit test.

## How it learns, per business

- **Taught phrases** (`voice_phrases`): staff tap an item to say "these words mean this item". Written only through `teach_voice_phrase()`. Limit 500 per business. Only the owner can delete.
- **Evidence** (`voice_learning`): when an order is PAID, each voice-added item is recorded as `confirmed` (left alone) or `corrected` (staff chose the item themselves) through `record_voice_feedback()`. Limit 2000 rows per business. If the cart is cleared instead, the marks are thrown away.
- **Promotion** (`lib/voice/learned.ts`): a phrase becomes a normal taught phrase after at least 2 backings, at least one of them a correction, and clearly ahead of any other item for the same words (at least twice as many). Hand-taught phrases always win.
- **Ranking** (`lib/voice/rank.ts`): close calls are settled by what the business sells most (last 200 orders) and by past corrections. The boosts are small.
- **Sentence log** (`voice_utterances`): text only, never audio. Owner-readable. Meant for replay testing later.

Between speaking and payment, the marks live in `localStorage` under `voice_marks` (`lib/voice/feedback.ts`).

## Settings stored on the phone

| Key | Meaning |
|---|---|
| `voice_reply` | `0` means spoken replies are off (default is on) |
| `voice_meter` | Loudness meter. Turn on with `?meter=1` in the URL, off with `?meter=0` |
| `voice_marks` | Pending learning evidence for the current cart |

## Limits to know

- Needs Chrome on Android. The browser speech API is not reliable elsewhere.
- In Chrome the audio is processed by Google's speech service. The privacy policy must say so. Chopdesk itself stores text only.
- Voice never starts or closes a shift and never confirms payment by itself.
- The count mic keeps counts blind: it only receives what staff say or type, never the expected stock.

## Known issues

- `VoiceOrderMic.tsx` (lines 83 and 302) and `VoiceCountMic.tsx` (lines 108 and 110) have 4 ESLint errors (`react-hooks/refs` and `react-hooks/purity`).
- The count mic and wake word are unmounted (see Status).
