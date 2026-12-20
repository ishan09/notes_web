# Voice and Multimodal Systems

> **Before You Start**: [Design 6, the voice assistant walkthrough](./11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md), shows a full voice system end to end: requirements, costs, architecture, failure modes. This page is the **reference** behind it:
> - the voice architectures and when to use each
> - the latency budget, with published benchmark numbers
> - turn-taking and interruptions in detail, with code
> - images, PDFs and video: when to use vision, when to parse, and what it costs in tokens
> - how to evaluate voice and multimodal systems
>
> Many latency numbers here come from vendors. Treat them as **directional** and measure your own pipeline.

**What you will be able to do after this page**

- Choose between a cascaded voice pipeline and a speech-to-speech model for a use case.
- Break a one-second turn gap into a latency budget by stage, and keep tool calls inside it.
- Design end-of-turn detection and interruption handling, and plan for phone-quality audio.
- Decide when to send images and PDFs to a vision model and when to parse them first, and estimate the cost.
- Evaluate voice and multimodal systems with the right metrics.

**How to read this page**: the voice sections come first (architecture, latency, turn-taking, telephony), then images and PDFs. Read only the half you need. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [Voice architectures](#voice-architectures)
2. [The latency budget](#the-latency-budget)
3. [Turn-taking and interruptions](#turn-taking-and-interruptions)
4. [Telephony, audio quality and frameworks](#telephony-audio-quality-and-frameworks)
5. [Images, PDFs and video](#images-pdfs-and-video)
6. [Worked example: what images and PDFs cost](#worked-example-what-images-and-pdfs-cost)
7. [Evaluating voice and multimodal systems](#evaluating-voice-and-multimodal-systems)
8. [Anti-patterns](#anti-patterns)
9. [Interview questions](#interview-questions)

---

## Voice architectures

*In this section*: the main ways to build a voice agent, with the strengths and weaknesses of each. Read it first if you are building for voice.

| Architecture | How it works | Strengths | Weaknesses | Use when |
|---|---|---|---|---|
| **Cascaded** | [Speech-to-text](../ai-glossary.md#stt--asr-speech-to-text--automatic-speech-recognition) → text model → [text-to-speech](../ai-glossary.md#tts-text-to-speech) | A **text checkpoint** you can log, test and filter before anything is spoken; any text model with strong tool use; each part replaceable | More stages, so more latency; tone of voice is lost in transcription | The agent takes actions, handles identity or money, or must meet compliance rules |
| **Speech-to-speech** (realtime audio models) | One model takes audio in and produces audio out | Lowest latency; natural prosody (rhythm and intonation); hears tone and emotion | Harder to check what will be said before it is said; tool use and evals are less mature; fewer model choices | Low-risk conversational products where naturalness matters most |
| **Hybrid** | Speech-to-speech for the conversation, with tool calls and safety checks running on a text transcript in parallel | Natural voice plus some text-level control | More complex; checks may run after the words are already spoken | Teams with strong engineering capacity and a mid-risk use case |

```mermaid
flowchart LR
    subgraph C["Cascaded"]
        A1["Audio in"] --> S1["Speech-to-text"] --> L1["Text model + tools"] --> G1["Text check"] --> T1["Text-to-speech"] --> O1["Audio out"]
    end
    subgraph S["Speech-to-speech"]
        A2["Audio in"] --> M2["Realtime audio model"] --> O2["Audio out"]
        M2 -.-> TR2["Transcript for logs and tools"]
    end
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Speech-to-text | Streaming recognition (STT, also called ASR: automatic speech recognition), returning words while the person speaks |
| Text model + tools | Any text model; tools for lookups and actions |
| Text check | The **text checkpoint**: rules or a fast classifier check the reply before it is spoken |
| Text-to-speech | Streaming synthesis (TTS), starting from the first phrase |
| Realtime audio model | A model that takes and produces audio directly; examples include provider "realtime" APIs |
| Transcript for logs and tools | Speech-to-speech systems still produce a transcript, but it is a side output, not a gate |

**Recommendation.** Default to **cascaded** for anything that changes data, spends money or handles identity. Pilot
speech-to-speech on a low-risk intent and compare containment, satisfaction and safety metrics before widening.

---

## The latency budget

*In this section*: what to measure for conversational latency and how to split a one-second budget across the stages.

**What to measure.** The **mouth-to-ear turn gap**: the time from when the user stops speaking to when the
agent's reply reaches their ear. People notice gaps above roughly a second. In normal human conversation the gap
is a few hundred milliseconds.

**Published starting benchmarks for a cascaded agent** (Twilio; directional):

| Component | Target | Upper limit |
|---|---|---|
| Speech-to-text (final result after end of speech) | 350 ms | 500 ms |
| Model time to first token ([TTFT](../ai-glossary.md#ttft-time-to-first-token)) | 375 ms | 750 ms |
| Text-to-speech time to first byte of audio | 100 ms | 250 ms |
| **Total mouth-to-ear, including network, encoding and buffering** | **≈ 1.1 s** | |

Source: [Twilio, core latency in AI voice agents](https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents).
Design 6 used a tighter budget of 800–1,050 ms, which needs streaming at every stage and a fast model.

**Where the time goes, and the levers, in rough order of impact:**

| Lever | Typical gain | Notes |
|---|---|---|
| **Keep tool calls out of the silent gap** | Seconds | A 1–2 s lookup ruins any budget: speak a short acknowledgement first, prefetch, or start the call on the partial transcript |
| **Stream every stage and overlap them** | Hundreds of ms | Never wait for a stage to finish before starting the next |
| **A faster model for conversational turns** | 100–500 ms | Small models have lower TTFT; route rare hard turns to a stronger model with a filler |
| **Short, cached prompts** | 50–300 ms | Prompt caching cuts time to first token for long system prompts ([caching](./10-caching-for-llm-systems.md)) |
| **Better endpointing** | 100–300 ms | A smarter end-of-turn decision lets you use shorter silence thresholds ([next section](#turn-taking-and-interruptions)) |
| **Co-locate services** | 50–200 ms | Media servers, speech services and the model in the same region as callers |
| **Start speaking at the first phrase** | 100–300 ms | Send text to TTS at clause boundaries, not after the full reply |

**Measure per stage, per call, as percentiles.** A good median with a bad
[p95](../ai-glossary.md#p50--p95--p99-percentiles) still means one call in twenty has awkward silences. Log
timestamps at every boundary: end of speech, final transcript, first token, first audio byte, audio playing.

---

## Turn-taking and interruptions

*In this section*: how the agent knows the user has finished speaking, and how it handles being interrupted.

### End-of-turn detection (endpointing)

| Approach | How | Pros | Cons |
|---|---|---|---|
| Silence threshold | [VAD](../ai-glossary.md#vad-voice-activity-detection) reports no speech for N ms (often 300–800 ms) | Simple, cheap | Too short cuts people off; too long adds dead air to every turn |
| Semantic end-of-turn | A small model judges whether the words so far sound complete ("my code is…" is not; "yes, that's right" is) | Allows short silence thresholds without cutting people off | Extra model and latency; needs tuning per language |
| Hybrid (common) | Short silence plus a completeness check; longer allowance when the user is spelling or reading numbers | Best balance | More moving parts |

Read [Picovoice's guide to voice UX, turn-taking and barge-in](https://picovoice.ai/guide/voice-agents/voice-ux-latency-turn-taking/)
for a fuller treatment. The glossary entry for [endpointing](../ai-glossary.md#endpointing) gives the short version.

### Interruptions (barge-in) as a state machine

```mermaid
stateDiagram-v2
    [*] --> Listening
    Listening --> Thinking: end of turn detected
    Thinking --> Speaking: first audio ready
    Thinking --> Listening: user keeps talking
    Speaking --> Listening: reply finished
    Speaking --> Interrupted: user speech longer than minimum
    Interrupted --> Listening: audio stopped, history truncated
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Listening | Streaming the user's audio into speech-to-text; VAD watching for speech |
| end of turn detected | The endpointing decision from the table above |
| Thinking | The model is generating; a speculative start may be cancelled if the user keeps talking |
| first audio ready | TTS has produced the first chunk of the reply |
| user speech longer than minimum | [Barge-in](../ai-glossary.md#barge-in): real speech, not a cough or an "mm-hm" (backchannel) |
| audio stopped, history truncated | Playback stops within ~200 ms, generation is cancelled, and the stored reply is cut to what was actually heard |

**Keep interrupted replies honest in the history.** TTS engines report timing for each word played. When the user
interrupts, store only the words that were played:

```python
def truncate_interrupted_reply(reply_text: str, word_timings: list[dict], interrupted_at_ms: int) -> str:
    """word_timings: [{"word": "Your", "start_ms": 0}, {"word": "new", "start_ms": 180}, ...] from the TTS engine.
    Returns the part of the reply the user actually heard, for the conversation history."""
    heard = [w["word"] for w in word_timings if w["start_ms"] < interrupted_at_ms]
    if len(heard) == len(word_timings):
        return reply_text                       # nothing was cut off
    return " ".join(heard) + " —"               # mark the cut so the model knows it was interrupted

history.append({"role": "assistant",
                "content": truncate_interrupted_reply(reply, timings, barge_in_ms)})
```

Without this, the model believes the user heard options or warnings they never heard.

**Acknowledgements during slow reasoning.** When a turn needs a tool or a stronger model, speak a short,
truthful acknowledgement immediately, such as "Let me check that flight". Vary the wording so it does not
sound robotic, and never promise a result before you have it.

---

## Telephony, audio quality and frameworks

*In this section*: what changes on real phone lines, and the frameworks that handle the audio plumbing.

- **Phone calls arrive narrowband.** Classic phone audio is sampled at 8 kHz, which loses detail that speech
  recognition uses. Test recognition on **real phone audio**, not studio recordings. Callers also use
  speakerphones in cars and airports, so test with noise.
- **SIP vs WebRTC.** [SIP](../ai-glossary.md#sip-session-initiation-protocol) (Session Initiation Protocol) connects phone networks to your media servers. WebRTC (Web
  Real-Time Communication) carries audio from browsers and apps, usually at better quality and lower latency.
- **Echo and noise.** Echo cancellation stops the agent from hearing its own voice and "interrupting" itself.
  Noise suppression reduces false barge-ins.
- **Frameworks** handle the streaming plumbing (VAD, endpointing, interruption, transport):
  - open-source orchestration frameworks such as [Pipecat](https://github.com/pipecat-ai/pipecat) and
    [LiveKit Agents](https://docs.livekit.io/agents/);
  - providers' realtime speech APIs, for example [OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime).

  They save months, but you still own the latency budget, the evals and the safety checks.

---

## Images, PDFs and video

*In this section*: when to send visual input to a vision-capable model and when to parse or run OCR first.

### Vision model or parsing and OCR?

| Input | Use a vision-capable model when… | Use parsing or OCR first when… |
|---|---|---|
| Digital PDFs (with a text layer) | Charts, diagrams and layout carry meaning | The text layer is clean and you need large volumes cheaply: extract text, send text only |
| Scanned documents and photos | Layout is messy, handwriting is light, or tables are irregular | Very high volume of clean, printed scans: OCR (optical character recognition) is cheaper, with vision as a fallback for low-confidence pages |
| Charts and diagrams | Almost always: the information is visual | Rarely; OCR only gets the labels |
| Screenshots of apps | To understand state and layout (also used by computer-use agents) | — |
| Video | Sampled frames plus the audio transcript | Long videos: detect scene changes and send only key frames |

See [document parsing and ingestion](./02-document-parsing-and-ingestion-architecture.md#parsing--turning-files-into-structured-text)
for the parsing side, and [Design 4](./11-ai-system-design-walkthroughs/04-document-extraction-pipeline.md)
for an extraction pipeline that mixes both.

### Sending images and PDFs to Claude

```python
import anthropic, base64

client = anthropic.Anthropic()

with open("invoice_page.png", "rb") as f:
    page_png = base64.standard_b64encode(f.read()).decode()
with open("contract.pdf", "rb") as f:
    contract_pdf = base64.standard_b64encode(f.read()).decode()

r = client.messages.create(
    model="claude-sonnet-5-5",
    max_tokens=1024,
    messages=[{"role": "user", "content": [
        {"type": "text", "text": "Image 1:"},
        {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": page_png}},
        {"type": "text", "text": "Document 1:"},
        {"type": "document", "source": {"type": "base64", "media_type": "application/pdf", "data": contract_pdf}},
        {"type": "text", "text": "Does the total on Image 1 match the payment terms in Document 1? Quote both."},
    ]}],
)
print(r.content[0].text)
```

For large or repeated files, upload once with the Files API and refer to the file by ID instead of resending
base64 data. Use [prompt caching](./10-caching-for-llm-systems.md) when you ask several questions about the same
document. Limits (request size, pages per request, images per request) are in the
[vision](https://platform.claude.com/docs/en/build-with-claude/vision) and
[PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support) docs.

---

## Worked example: what images and PDFs cost

*In this section*: how image and PDF pages are counted in tokens, with worked numbers. Use it before you estimate a document workload.

**How Claude counts image tokens (at the time of writing).**
- The model reads images in 28 × 28-pixel patches, so an image costs about
  **⌈width ÷ 28⌉ × ⌈height ÷ 28⌉ visual tokens**.
- Images larger than the model's resolution limits are scaled down first, which caps the cost.
- Some models offer a higher-resolution tier that allows more tokens per image.

Examples from the documentation, for the standard tier:

| Image | Visual tokens |
|---|---|
| 200 × 200 px | 64 |
| 1000 × 1000 px | 1,296 |
| 1920 × 1080 px (scaled to 1456 × 819) | ≈ 1,560 |
| 3840 × 2160 px (scaled to 1456 × 819) | ≈ 1,560 (≈ 4,784 on the high-resolution tier) |

```python
from math import ceil

def visual_tokens(width: int, height: int) -> int:
    """Before any downscaling; larger images are resized first, which caps the cost."""
    return ceil(width / 28) * ceil(height / 28)

print(visual_tokens(1000, 1000))   # 1296
print(visual_tokens(1092, 1092))   # 1521
```

**PDFs.** Each page costs its extracted text (typically **1,500–3,000 tokens**) **plus** a page image of at most
**~1,568 visual tokens**. A typical page is therefore ~3,000–4,500 input tokens.

**Example: 10,000 contract pages**, assuming ~4,000 tokens per page and ~200 output tokens per page
(illustrative prices per million tokens):

| Model | Input | Output | Total | Via Batch API (~50% off) |
|---|---|---|---|---|
| Sonnet 5.5 ($2 in, $10 out) | 40M tokens ≈ $80 | 2M ≈ $20 | ≈ $100 | ≈ $50 |
| Haiku 5.5 ($0.10 in, $0.50 out) | ≈ $4 | ≈ $1 | ≈ $5 | ≈ $2.50 |

**Example: one minute of video** sampled at 1 frame per second at 1920 × 1080: 60 frames × ~1,560 tokens ≈
**94K tokens**, about $0.19 on Sonnet, before the transcript. Ways to cut it:
- **sample fewer frames**, for example 1 frame every 5 seconds, or only at scene changes;
- **downscale** frames to 1000 × 1000 or smaller when fine detail does not matter;
- send the **audio transcript** as text instead of relying on frames for what was said.

**Reading the numbers.** Images are cheap per item but add up quickly in agents that take a screenshot at every
step, and in video. **Resize before sending** to the smallest size that keeps the detail you need.

---

## Evaluating voice and multimodal systems

*In this section*: the metrics for speech recognition, latency, conversation quality and visual extraction.

| What | Metric | Notes |
|---|---|---|
| Speech recognition | [WER](../ai-glossary.md#wer-word-error-rate) overall **and on the words that matter** (names, codes, numbers) | Slice by accent, noise level and channel (phone vs app) |
| Task success | % of calls or simulated calls where the goal was met, checked in the back-end system | The primary metric; see [Design 6 eval plan](./11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md#step-5--eval-plan) |
| Latency | Mouth-to-ear gap p50 / p95, plus every stage | Track per region and per hour; providers are slower at peak |
| Turn-taking | Users cut off; agent talking over users; time to stop after barge-in | From timestamps and transcripts |
| Voice quality | Naturalness rated by listeners (a mean opinion score, MOS, on a 1–5 scale) | Small panels are enough to compare voices |
| Image and document understanding | Field accuracy on a labelled set; character error rate for OCR | Include photos, scans and low-quality inputs |

**Computing WER** (word error rate): the edit distance between the reference words and the transcript words,
divided by the number of reference words:

```python
def wer(reference: str, hypothesis: str) -> float:
    r, h = reference.lower().split(), hypothesis.lower().split()
    d = [[0] * (len(h) + 1) for _ in range(len(r) + 1)]
    for i in range(len(r) + 1):
        d[i][0] = i
    for j in range(len(h) + 1):
        d[0][j] = j
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            cost = 0 if r[i - 1] == h[j - 1] else 1
            d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)  # delete, insert, substitute
    return d[len(r)][len(h)] / max(len(r), 1)

print(wer("my booking code is k seven x q", "my booking code is a seven x q"))   # 0.125 (1 error in 8 words)
```

**Simulated callers** are the scalable offline eval for voice:
1. A model plays a caller with a goal and hidden facts, speaking through TTS with added noise.
2. The agent handles the call.
3. Score task success from the back-end state, and timings from the logs.

The setup is described in [Design 6](./11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md).
Always also **listen to real calls**: transcripts hide tone, long pauses and people talking over each other.

---

## Anti-patterns

*In this section*: common voice and multimodal mistakes. Use it to review a design.

- **Measuring latency only as an average**, or only for the model.
- **Tool calls inside the silent gap** with no acknowledgement.
- **Not truncating interrupted replies** in the history.
- **Testing speech recognition on clean audio** when users call from airports.
- **Sending full-resolution screenshots and video frames** when a smaller image carries the same information.
- **Vision for everything** when a clean text layer exists, or **OCR for everything** when charts carry the meaning.
- **Speech-to-speech for high-risk actions** without a way to check what will be said.

---

## Interview questions

*In this section*: questions interviewers ask on this topic. Try to answer each using the sections above before you look anything up.

1. Cascaded vs speech-to-speech: which would you choose for a bank's phone agent, and why?
2. Break down a one-second mouth-to-ear budget by stage. Where does a tool call fit?
3. How does endpointing work, and what goes wrong if the silence threshold is too short or too long?
4. A user interrupts the agent. What exactly happens to audio, generation and conversation history?
5. When would you send a PDF page to a vision model instead of extracting its text?
6. Estimate the token cost of processing a 30-minute video. How would you reduce it?
7. How do you evaluate a voice agent before real users talk to it?

<details><summary>Short answers</summary>

1. Cascaded: a text checkpoint before speaking, stronger tool use and easier evals matter more than a few hundred
   milliseconds for an agent handling money and identity.
2. Roughly 250 ms endpointing, 100–350 ms final transcript, 300–400 ms time to first token, 100–150 ms first
   audio, ~100 ms network. A tool call does not fit: acknowledge, prefetch or start it early.
3. Voice activity detection plus a pause threshold, ideally with a completeness check. Too short cuts users off;
   too long adds dead air to every turn.
4. Detect real speech above a minimum length; stop playback within ~200 ms; cancel generation; cut the stored
   reply to the words played; process the new utterance as a normal turn.
5. When charts, layout or irregular tables carry the meaning, or the page is a scan or photo; otherwise
   extracted text is cheaper and often more accurate.
6. At 1 frame per second and ~1,560 tokens per frame, 1,800 frames ≈ 2.8M tokens. Reduce by sampling at scene
   changes, lowering resolution and using the audio transcript.
7. Simulated callers with noise and accents, scored on task success from back-end state, latency per stage,
   turn-taking errors and safety violations; then a small pilot with daily listening sessions.
</details>

---

## Navigation

**Previous:** [Fine-tuning, distillation and synthetic data](./13-fine-tuning-distillation-and-synthetic-data.md)

**Related:** [Design 6: voice assistant](./11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md) · [Document parsing and ingestion](./02-document-parsing-and-ingestion-architecture.md) · [Model topology: latency](./01-model-topology-and-inference-economics.md#latency--what-drives-it) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: write-ups and documentation on voice agents and vision.

**Papers, guides and documentation**

- [Twilio: Core latency in AI voice agents](https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents): mouth-to-ear budget and per-stage benchmarks
- [Picovoice: Voice UX, latency, turn-taking and barge-in](https://picovoice.ai/guide/voice-agents/voice-ux-latency-turn-taking/)
- [Deepgram: Voice agent architecture (STT, LLM, TTS pipeline design)](https://deepgram.com/learn/voice-agent-architecture-stt-llm-tts-pipeline-design)
- [AWS Builder Center: Five rules that keep a voice agent inside its latency budget](https://builder.aws.com/content/3JDEQi9AVukeX7JbxagjF0eROCf/five-rules-that-keep-a-voice-agent-inside-its-latency-budget)
- [Pipecat (open-source voice agent framework)](https://github.com/pipecat-ai/pipecat)
- [LiveKit Agents documentation](https://docs.livekit.io/agents/)

### More from Anthropic, OpenAI and independent writers

**Anthropic (Claude docs)**

- [Vision](https://platform.claude.com/docs/en/build-with-claude/vision): image formats, limits, resizing and visual-token cost
- [PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support): how PDFs are processed, page limits and per-page token cost

**OpenAI: useful to compare approaches**

- [Realtime API guide](https://developers.openai.com/api/docs/guides/realtime): a speech-to-speech API, for comparison with cascaded pipelines

**Practice**

- Run the WER (word error rate) function on a transcript you make with any speech-to-text tool, and check names and numbers separately.
- Fill in the latency budget for a voice agent you design: speech-to-text, model, text-to-speech and network, and see which part to cut first.
