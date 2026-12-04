# Voice assistant

Last reviewed: 4 December 2026.

Chopdesk includes voice input for orders and stock counts, plus business-specific phrase teaching and learning. Voice is an assistant to staff, not an authority for completing financial or shift actions.

## Current status

| Feature | Code | Current integration |
|---|---|---|
| Voice practice and phrase teaching | `app/dashboard/voice/page.tsx` and `lib/voice/*` | Available at `/dashboard/voice` |
| Voice order input | `components/VoiceOrderMic.tsx` | Mounted on `/dashboard/orders` |
| Voice stock count | `components/VoiceCountMic.tsx` | Mounted on start-shift and close-shift screens |
| Wake phrase detection | `lib/voice/wake.ts`, `lib/voice/useWakeRecognizer.ts` | Implemented as library code; not currently mounted in the dashboard flow |
| Saved sentence replay/benchmarking | Voice utterance records exist | Replay/accuracy evaluation workflow is not implemented |

## How voice ordering works

1. `lib/voice/useRecognizer.ts` starts the browser speech recognizer and collects recognition alternatives.
2. `lib/voice/best.ts` (`parseBest`) evaluates alternatives and prefers the transcript that best matches the menu.
3. `lib/voice/parse.ts` (`parseVoiceLines`) converts speech into menu item and quantity candidates. It handles spoken numbers, common recognition substitutions and multiple items in one utterance.
4. Business-taught phrases are considered during parsing.
5. `lib/voice/sound.ts` and `lib/voice/rank.ts` help rank uncertain matches. Unmatched terms are shown as suggestions; they should not silently become order lines.
6. The Orders screen adds accepted lines to the existing cart, checks stock and reads back the result. Staff still review the cart and explicitly proceed to payment.
7. Payment and stock deduction happen through the normal `place_order()` database function. Voice does not confirm that money has been received.

## Voice count

`VoiceCountMic` is used on both the opening stock and closing count screens. It helps enter values staff speak or type. The blind-count design must be preserved: the count interface must not reveal expected stock values while staff are entering a closing count.

## Business-specific learning

- `voice_phrases` stores phrases explicitly taught by a staff member for a menu item.
- `voice_learning` stores confirmation/correction evidence for voice-added lines.
- `voice_utterances` stores text-only utterance records for later evaluation. It does not store audio.
- Pending feedback is held in browser localStorage under `voice_marks` until the order is paid.
- The learning/promotion and ranking logic is implemented in `lib/voice/learned.ts` and `lib/voice/rank.ts`. Preserve the rule that explicit teaching takes priority over inferred learning.

## Browser and privacy limitations

- Speech recognition depends on browser support and is most reliable in Chrome on Android. Do not promise identical support across browsers or devices.
- Browser speech recognition may send audio to the browser vendor's speech service. The product privacy notice must explain this before wider customer rollout.
- Chopdesk's voice database tables store text/feedback records, not raw audio recordings.
- Voice must never independently open or close a shift, mark a payment as received, or bypass the order confirmation process.

## Maintenance notes

The parsing, sound matching, ranking and learned-phrase modules are good candidates for isolated unit tests because much of this logic can be tested without a browser or database. Add tests for Nigerian menu names, spoken numbers, ambiguous item names, repeated items, empty recognition, and correction/confirmation behavior before changing the parser or learning thresholds.

Run `npm run lint` and `npx tsc --noEmit` before shipping voice changes. The previous handover's claim about exact ESLint error counts and line numbers is stale and must not be treated as current without running the tools.
