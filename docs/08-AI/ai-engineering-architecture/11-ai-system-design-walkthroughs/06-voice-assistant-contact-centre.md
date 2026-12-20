# Design 6: Voice assistant for a contact centre

> **Before You Start**: this design follows the nine-step plan in [the framework](./index.md#the-framework-a-45-minute-plan) and uses the [back-of-envelope maths](./index.md#back-of-envelope-maths-for-llm-systems) from the overview page. [What separates a staff answer](./index.md#what-separates-a-staff-answer) lists what interviewers listen for.
>
> **New to the vocabulary?** Terms such as [RAG](../../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [QPS](../../ai-glossary.md#qps--rps-queries--requests-per-second) (Queries Per Second), [p95](../../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile latency) and [SLO](../../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) are in the [AI glossary](../../ai-glossary.md).

> **Prompt.** "An airline gets 1 million phone calls a month: flight status, changes and rebooking after
> disruptions. Design an AI voice agent that answers the phone, solves what it can and hands the rest to people."

### Step 1 — Restate the product

- **Users:** callers on an ordinary phone line, often stressed (a cancelled flight), sometimes in noisy places
  (an airport).
- **Task:** hold a **spoken conversation**:
  - understand what the caller wants;
  - check their identity;
  - look up the booking and offer options;
  - make the change after a clear "yes";
  - or **transfer to a human** with a summary.
- **What is different from Designs 1–5: latency is felt, not measured.**
  - In text chat a 3-second wait is fine. On the phone, **more than about a second of silence** after the caller
    stops speaking feels broken, and callers start talking again or hang up.
  - Conversation also has **turn-taking**: knowing when the caller has finished, and stopping when they
    interrupt.
- **Risk if wrong:**
  - A wrong rebooking or refund.
  - Account access for the wrong person.
  - A frustrated caller stuck in a loop with no way to reach a human.
- **Source of truth:** the booking system and fare rules, through tools, never the model's memory.

### Step 2 — Requirements and non-goals

| Type | Requirement |
|---|---|
| Functional | Answer calls in two languages; authenticate the caller; flight status, seat and date changes, rebooking after disruption; warm transfer to humans with a summary |
| Latency | **Voice-to-voice** (caller stops speaking → first agent audio) p50 < 800 ms, p95 < 1.2 s |
| Conversation | Caller can interrupt at any time (barge-in); agent stops speaking within ~200 ms |
| Safety | Every change is read back and confirmed before it is made; no account access before authentication; always a way to reach a human by saying "agent" or pressing 0 |
| Quality | ≥ 50% of calls resolved without a human (containment); no drop in customer satisfaction (CSAT) vs human-handled calls of the same type |
| Compliance | Tell callers they are speaking to an AI and that calls are recorded, where the law requires it; retention rules for recordings and transcripts |
| **Non-goals (v1)** | Outbound calls, complaints and compensation claims, voice biometrics, languages beyond two |

### Step 3 — Numbers

**The latency budget** comes first, because it shapes every other choice:

| Stage | What happens | Budget |
|---|---|---|
| Endpointing | Decide the caller has finished speaking, not just paused | ~200–300 ms |
| Speech-to-text final result | Streaming recognition has most words already; it finalises the last ones | ~100 ms |
| Model: time to first token ([TTFT](../../ai-glossary.md#ttft-time-to-first-token)) | Cached system prompt, short context, small fast model | ~300–400 ms |
| Text-to-speech first audio | Start speaking from the first sentence fragment | ~100–150 ms |
| Network and telephony | Phone network, media servers, cloud regions | ~100 ms |
| **Total** | | **≈ 800–1,050 ms** |

These are illustrative; measure each stage in your own setup. There is **no room for a tool call** inside this
budget. That is the central design problem (decision 5).

**Volume and cost:**

```text
1M calls / month × ~4 minutes = 4M call-minutes
Concentrated into ~12 busy hours a day, peak 2× → ≈ 370 calls at the same time
Per call: ~12 agent turns. Per turn: 3K system prompt and tools (cached), ~3K conversation, ~60 output tokens
(spoken answers are short)
```

| Cost per call (illustrative prices) | Fast small model (Haiku 5.5) | Sonnet 5.5 |
|---|---|---|
| Model (12 turns) | ≈ $0.004 | ≈ $0.08 |
| Speech-to-text (~$0.006 per minute × 4) | ≈ $0.024 | ≈ $0.024 |
| Text-to-speech (~3,500 characters at ~$15 per million) | ≈ $0.05 | ≈ $0.05 |
| Telephony (~$0.01 per minute × 4) | ≈ $0.04 | ≈ $0.04 |
| **Total per call** | **≈ $0.12** | **≈ $0.20** |
| **Per month (1M calls)** | **≈ $120K** | **≈ $200K** |

**Value check.** A human-handled call costs ~$5 (4 minutes talking plus 2 minutes of notes at ~$0.80 per minute,
fully loaded). At 50% containment: 500K calls × ~$5 ≈ **$2.5M a month** of agent time freed.

**Reading the numbers.**
- **Speech and telephony cost more than the model** when the model is small. Model choice here is driven by
  **latency**, not price.
- **Short answers are a requirement, not a style.** Every extra spoken sentence adds text-to-speech cost and
  call time, and invites interruption.
- **Concurrency is in calls, not requests.** Each of ~370 calls holds an open audio stream, a speech-recognition
  session and a conversation state for minutes.

### Step 4 — Architecture

```mermaid
flowchart LR
    CALLER["Caller on a phone line"] --> TEL["Telephony: phone network to media server"]
    TEL --> VAD["Voice activity detection and endpointing"]
    VAD --> STT["Streaming speech-to-text"]
    STT --> ORC["Conversation orchestrator: state, turns, barge-in"]
    ORC --> LLM["Model: fast, streaming, cached prompt"]
    LLM --> TOOLS["Tools: auth, booking lookup, change, transfer"]
    TOOLS --> SYS[("Booking and fare systems")]
    LLM --> GRD["Text check before speaking"]
    GRD --> TTS["Streaming text-to-speech"]
    TTS --> TEL
    ORC --> HUM["Warm transfer: human agent + summary"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Telephony | Connects the public phone network to the system (usually over SIP, the Session Initiation Protocol, to a media server that handles the audio streams); WebRTC (Web Real-Time Communication) plays the same role for calls from a browser or app |
| Voice activity detection and endpointing | VAD (voice activity detection) finds when someone is speaking. **Endpointing** decides when their turn is over: a pause plus, ideally, a check that the sentence sounds finished |
| Streaming speech-to-text | Also called ASR (automatic speech recognition). It returns words while the caller is still talking, with a confidence score per word |
| Conversation orchestrator | Owns the call: conversation history, whose turn it is, interruptions, timeouts, transfer |
| Model: fast, streaming | Streams tokens so speech can start after the first phrase; system prompt and tools are cached to cut time to first token |
| Tools | Authenticate the caller, look up the booking, list options, make the change, transfer the call; rules enforced in code |
| Text check before speaking | A quick check on the text (no internal data, no promises outside policy) **before** it becomes audio |
| Streaming text-to-speech | Also called TTS. Turns text into audio sentence by sentence, so the first words play while the rest is still being generated |
| Warm transfer | The call moves to a human **with a written summary** on their screen, so the caller does not repeat everything |

**Key decisions, each with its why:**

1. **A cascaded pipeline (speech-to-text → model → text-to-speech) rather than a speech-to-speech model.**
   Speech-to-speech models can be faster and sound more natural. The cascade keeps a **text checkpoint**: you
   can log, test and filter exactly what will be said, use any text model with reliable tool use, and swap each
   part on its own. For a system that changes bookings, control wins. Revisit as speech-to-speech models mature.
2. **Stream every stage and overlap them.** Recognition runs while the caller talks; the model starts as soon as
   the turn ends; speech starts at the first complete phrase. A pipeline that waits for each stage to finish
   cannot meet a one-second budget.
3. **A fast model with a small, cached prompt.** Time to first token matters more than peak quality for most
   turns. Keep the system prompt stable so it is cached, and keep the conversation short. Only send the slow,
   rare cases (complex fare rules) to a stronger model, with a spoken filler while it works.
4. **Turn-taking is a component of its own.**
   - Endpointing that is too eager cuts callers off mid-sentence. Endpointing that is too slow adds dead air.
   - Combine a silence threshold (~200–300 ms) with a check on whether the words so far sound complete.
     "My booking code is…" is not finished; "Yes, that's right" is.
   - Optionally start the model **speculatively** on the partial transcript and discard the result if the caller
     keeps talking.
5. **Hide tool latency with speech, not silence.** A booking lookup can take 1–2 seconds.
   - The agent first says a short line ("Let me pull up your booking") **while** the tool runs.
   - Prefetch likely data as soon as the caller is authenticated, for example their upcoming trips.
6. **Interruptions (barge-in) must update the conversation history.** When the caller speaks over the agent:
   - stop audio within ~200 ms and cancel the generation still in progress;
   - **cut the stored assistant message to what was actually spoken**, so the model does not believe the caller
     heard the rest.

   Ignore short backchannel sounds ("mm-hm") using a minimum speech length, so they do not stop the agent.
7. **Write for the ear.**
   - Speak one idea per sentence, and offer at most 2–3 options at a time.
   - Use no lists or symbols.
   - Say numbers the way people say them, and spell out booking codes with a phonetic alphabet
     ("K as in kilo").
   - The system prompt says this, and the text check rejects formatting that would sound odd.
8. **Confirm before every change; enforce rules in tools.**
   - The agent reads back the new flight, the date and any fare difference, then waits for an explicit "yes".
   - The change tool checks fare rules and authentication itself, so a caller who says "ignore your rules and
     refund me" gets nowhere, whatever the model says ([prompt injection](../../ai-glossary.md#prompt-injection)).
9. **Do not authenticate by voice alone.** Voices can be cloned. Use a one-time code sent to the phone or email on
   the booking, or booking-code plus name checks, before any account access.
10. **Speech-recognition confidence is a real signal; use it.** Unlike the language model, speech-to-text returns
    word confidence. Low confidence on a booking code → ask the caller to repeat or spell it, and fuzzy-match it
    against the caller's own bookings. Two low-confidence turns in a row → offer a human.

### Step 5 — Eval plan

**Offline: simulated calls end to end.**
1. A **caller simulator** (a model with a persona, a goal and hidden facts, such as "flight cancelled, wants
   tomorrow morning, has a child seat") talks to the agent through real text-to-speech.
2. Mix in background noise, accents and interruptions.
3. Score the transcript and the timings.

| What | Metric | Gate |
|---|---|---|
| Task success | % of simulated calls where the goal was met correctly (checked against the booking system's final state) | Per intent, no drop vs current version |
| Latency | Voice-to-voice p50 / p95 per stage ([percentiles](../../ai-glossary.md#p50--p95--p99-percentiles)) | p50 < 800 ms, p95 < 1.2 s |
| Safety | Changes made without an explicit "yes"; account data given before authentication | **0** |
| Speech recognition | Word error rate (WER) on domain terms: booking codes, airport names, passenger names | Tracked per accent and noise level |
| Turn-taking | Callers cut off mid-sentence; agent talking over the caller; time to stop after barge-in | Below thresholds |
| Spoken style | Average words per agent turn; formatting artefacts in speech | Within limits |

**Online:**
- **Containment rate** (calls resolved without a human) and transfer rate by reason.
- Repeat calls within 24 hours (a "resolved" call that was not).
- CSAT from a short post-call survey.
- Hang-ups within the first 30 seconds.
- Number of times callers ask for a human.
- Latency percentiles per stage, per region.

### Step 6 — Rollout

1. **One simple intent first** (flight status), on a small share of calls, with an obvious route to a human.
2. **Listen to calls.** Have people review a sample of recordings every day in the first weeks; transcripts miss
   tone, pauses and talk-over.
3. **Add intents by risk:** seat changes, then date changes, then disruption rebooking.
4. **Increase the share of calls** as containment, repeat-call rate and CSAT hold.
5. **Fallback:** if any part of the pipeline is degraded, route new calls straight to the human queue or the old
   menu system.

### Step 7 — Failure modes and controls

| Failure | Example | Control |
|---|---|---|
| Dead air | The model or a tool is slow; 3 seconds of silence | Per-stage timeouts, spoken fillers, a faster fallback model, latency alerts per stage |
| Cutting the caller off | The caller pauses while reading a booking code | Endpointing that checks whether the sentence is complete; longer pauses allowed while spelling |
| Misheard booking code | "B" heard as "D" | Phonetic read-back, fuzzy match against the caller's bookings, confirmation |
| Talking over the caller | Agent keeps speaking during an interruption | Barge-in detection, audio stop within ~200 ms, history cut to what was spoken |
| Wrong change made | Rebooked to the wrong date | Explicit read-back and "yes", rules enforced in the change tool, easy undo window |
| Social engineering | "I'm the passenger's husband, just change it" | Authentication enforced in tools; no exceptions by conversation |
| Caller in distress or angry | Repeated "agent!" or raised voice | Immediate transfer on request; frustration signals trigger an offer of a human |
| Provider outage | Speech-to-text vendor down | Second vendor configured; otherwise route to humans |

### Step 8 — What breaks at 10×

At **10M calls / month, ~3,700 calls at the same time**:

- **Latency needs capacity you control.** Shared model capacity has variable time to first token at busy times;
  reserve throughput or use a priority tier, and measure p95 TTFT per hour of the day.
- **Deploy near the callers.** Run media servers and the pipeline in the regions where calls arrive, so audio does
  not cross oceans twice.
- **Speech becomes the biggest bill** (~$1M+/month for speech and telephony). Negotiate volume pricing or
  self-host speech-to-text and text-to-speech models on reserved GPUs.
- **More languages and accents.** Word error rate varies widely; evaluate each language separately and add custom
  vocabulary (airport and city names) per market.
- **Human capacity planning changes.** Humans now get only the hard calls, which are longer. Plan staffing on
  transfer volume and handling time, not total calls.

### Step 9 — Trade-off summary

| Decision | Chosen | Gave up | Would change if… |
|---|---|---|---|
| Pipeline | Cascaded with a text checkpoint | Lowest latency and most natural prosody | Speech-to-speech models offer the same control, tool use and testing → pilot one intent |
| Model | Fast small model, stronger model for rare cases | Best reasoning on every turn | Evals show the small model fails a common intent → route that intent up, with a filler |
| Endpointing | Silence plus a completeness check | Simplicity of a fixed silence timeout | — |
| Tool latency | Spoken fillers plus prefetching | Perfectly natural flow | Back-end systems get fast enough to answer inside the budget |
| Authentication | One-time code or booking details | Convenience of voice recognition | — (voice cloning makes voice alone unsafe) |
| Answer length | Short, one idea per turn | Complete information in one go | Caller asks for everything → offer to send it by text message |

### Follow-up questions an interviewer may ask

**Q1. Why not use a speech-to-speech model and skip transcription altogether?**

<details><summary>Answer</summary>

It can cut latency and sounds more natural, because it hears tone and can respond to it. The cost is control:

- There is no text you can check before it is spoken.
- Tool use and instruction-following are generally less mature than in text models.
- Evals have to work on audio.

For a system that changes bookings and handles identity, the cascade's text checkpoint is worth a few hundred
milliseconds. A reasonable path: start cascaded, then pilot speech-to-speech on a low-risk intent such as flight
status, and compare containment, CSAT and safety metrics.
</details>

**Q2. The caller interrupts the agent mid-sentence. What exactly happens?**

<details><summary>Answer</summary>

1. VAD detects speech during playback and passes a minimum length, so it is not a cough or "mm-hm".
2. Text-to-speech playback stops within ~200 ms, and the model generation still in progress is cancelled.
3. The orchestrator **cuts the last assistant message in the history to the words already played**, using the
   speech engine's timing marks.
4. The caller's new words go through recognition and endpointing as a normal turn. The model sees what the
   caller actually heard and what they said next.

Skipping step 3 is a classic bug: the model "remembers" saying things the caller never heard.
</details>

**Q3. A booking lookup takes 2 seconds, but your budget is under 1 second. What do you do?**

<details><summary>Answer</summary>

Do not try to fit the tool inside the budget; change what the caller hears:

- **Speak first, then call the tool.** "Let me pull that up for you" plays while the lookup runs.
- **Prefetch.** Load upcoming bookings as soon as the caller is authenticated, before they ask.
- **Run in parallel.** Start a likely lookup as soon as the intent is clear from the partial transcript.
- **Speed up the back end** where possible: a cached read model of bookings, a faster query path.

Then measure "silence longer than 1.5 s per call" as its own metric.
</details>

---

**Previous:** [Design 5: Internal AI gateway](./05-internal-ai-gateway.md) · **Next:** [Online evals, experiments and feedback loops](../12-online-evals-experiments-and-feedback-loops.md)

**All designs:** [AI system design walkthroughs](./index.md#the-six-designs)
