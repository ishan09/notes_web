# App SDKs, Open Source and Voice — Vercel, Hugging Face, ElevenLabs

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). Related pages: [AI platforms and build vs buy](../ai-engineering-architecture/03-ai-platforms-low-code-build-vs-buy.md), [voice and multimodal systems](../ai-engineering-architecture/14-voice-and-multimodal-systems.md), [choosing an open-weight model](../ai-engineering-architecture/15-inference-capacity-planning.md#choosing-an-open-weight-model).

**What you will be able to do after this page**

- Explain what the Vercel AI SDK gives a TypeScript app, and why a provider-neutral layer matters.
- Find your way around the Hugging Face ecosystem (Hub, libraries, smolagents) and say when open models are the right choice.
- Describe what a voice agent platform like ElevenLabs Agents handles for you, and show with numbers why every stage of a voice pipeline must stream.

**How to read this page**: three cards, a runnable voice latency budget, and a build exercise.

---

## Table of Contents

1. [Vercel: the AI SDK](#vercel-the-ai-sdk)
2. [Hugging Face: the open-source ecosystem](#hugging-face-the-open-source-ecosystem)
3. [ElevenLabs: voice agents](#elevenlabs-voice-agents)
4. [Worked example: a voice agent's latency budget](#worked-example-a-voice-agents-latency-budget)
5. [Build exercise](#build-exercise)
6. [Further reading](#further-reading)

---

## Vercel: the AI SDK

*In this section*: what the SDK is, its two halves, and the design lesson.

**What it is**: an open-source **TypeScript toolkit** for AI apps and agents, for React, Next.js, Vue, Svelte and Node.js. Its documentation describes two main parts:

| Part | What it gives you |
|---|---|
| **AI SDK Core** | "A unified API for generating text, structured objects, tool calls, and building agents with LLMs", the same calls whichever model provider you use |
| **AI SDK UI** | "Framework-agnostic hooks for quickly building chat and generative user interfaces": streaming chat state, tool results shown in the UI |

**The design lesson: a provider-neutral layer**. Integrating models is "heavily dependent on the specific model provider"; the SDK standardises it, so switching or mixing providers is a configuration change rather than a rewrite. The same idea, at the infrastructure level, is an [AI gateway](../ai-engineering-architecture/11-ai-system-design-walkthroughs/05-internal-ai-gateway.md).

**What to copy**: keep provider-specific code behind one interface; stream to the UI by default; return **structured objects** (validated against a schema) rather than parsing free text.

**Be careful**: a lowest-common-denominator layer can hide provider-specific features (prompt caching settings, extended thinking, citations). Check that the features you rely on are exposed, or call the provider SDK directly for those paths.

---

## Hugging Face: the open-source ecosystem

*In this section*: what the Hub is, the main libraries, and smolagents.

**The Hub**: the main platform for open AI. Its documentation says it hosts **over 3 million models, 1 million datasets and 2 million demo apps (Spaces)**, as Git-based repositories with version history. Each model has a **model card** (what it was trained on, intended use, limitations, licence).

| Piece | What it is for |
|---|---|
| **Hub** (models, datasets, Spaces) | Find, download, version and share models and data; demo apps in the browser |
| **Transformers** | The standard Python library for loading and running open models |
| **Datasets** | Loading and processing datasets, including for evals and fine-tuning |
| **smolagents** | A minimal agent library (the core logic is about a thousand lines) whose agents **write their actions as Python code** rather than JSON tool calls, which allows loops and nested calls; it also supports ordinary tool calling, and works with Hub models, API models (OpenAI, Anthropic and others) or local models |
| **LLM course** | A free course from basics to fine-tuning and reasoning models |

**When open models are the right choice**: data must stay in your own environment; you need to fine-tune; very high, steady volume makes self-hosting cheaper; or you need a small model at the edge. Otherwise a hosted API is usually faster to ship. The decision and its cost maths are on the [inference capacity planning](../ai-engineering-architecture/15-inference-capacity-planning.md) page.

**What to copy**: read model cards and licences before choosing; version models and datasets like code; evaluate open models on **your** eval set, not just leaderboards.

**Be careful**: agents that execute generated code need a sandbox; smolagents' documentation supports secure execution environments for this reason. Licences vary: some open-weight models restrict commercial use.

---

## ElevenLabs: voice agents

*In this section*: what a voice agent platform handles, and the hard parts it hides.

**What it is**: ElevenLabs Agents (shown as *ElevenAgents* in its docs) is a platform for building conversational voice agents. Its documentation covers:

| Capability | Why it is hard to build yourself |
|---|---|
| **Speech-to-text, LLM and text-to-speech** in one pipeline, with a choice of LLM | Each stage adds latency; they must stream into each other |
| **Turn-taking, interruptions and timeouts** (configurable) | Knowing when the caller has finished speaking, and stopping instantly when they interrupt ([barge-in](../ai-glossary.md#barge-in)) |
| **Knowledge base** (RAG) and **tools** | Grounding answers and taking actions mid-call |
| **Workflows** (visual builder) | Multi-step, branching conversations |
| **Telephony** (Twilio, SIP trunking), web and mobile SDKs, WebSocket API | Phone networks, audio formats and connection handling |
| **Tests, evals and analytics** | Checking behaviour across many calls |

**What to copy**: design the **latency budget** first; stream every stage; treat interruption handling as a state machine; evaluate on recorded real calls, not just text transcripts.

**Be careful**: a platform speeds you up but owns the call flow. Check data residency, recording consent and per-minute cost at your call volume (see the [voice assistant walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md)).

---

## Worked example: a voice agent's latency budget

*In this section*: why every stage must stream, and which fixes matter most.

```python
"""Voice agent latency: why every stage must stream. Illustrative timings (ms).
Run: python voice_budget.py"""
stages = {  # (time to FIRST output, time to FULL output)
    "end-of-turn detection": (300, 300),
    "speech-to-text":        (150, 400),
    "LLM response":          (350, 2500),
    "text-to-speech":        (120, 1800),
    "network and telephony": (100, 100),
}
batch = sum(full for _, full in stages.values())
stream = sum(first for first, _ in stages.values())
print(f"{'stage':<24}{'first':>7}{'full':>7}")
for name, (first, full) in stages.items():
    print(f"{name:<24}{first:>7}{full:>7}")
print(f"\nWait each stage out fully : {batch:>5} ms before the caller hears anything")
print(f"Stream every stage        : {stream:>5} ms to the first audible word")
print(f"Target for natural turns  : under ~1000 ms  ->  streaming "
      f"{'meets' if stream < 1000 else 'misses'} it, batch {'meets' if batch < 1000 else 'misses'} it")

# Two fixes that usually matter most: a faster first LLM token, quicker turn detection.
tuned = stream - (350 - 200) - (300 - 200)
print(f"Stream + small fast model (200 ms) + tuned turn detection (200 ms): {tuned} ms")
```

Output:

```text
stage                     first   full
end-of-turn detection       300    300
speech-to-text              150    400
LLM response                350   2500
text-to-speech              120   1800
network and telephony       100    100

Wait each stage out fully :  5100 ms before the caller hears anything
Stream every stage        :  1020 ms to the first audible word
Target for natural turns  : under ~1000 ms  ->  streaming misses it, batch misses it
Stream + small fast model (200 ms) + tuned turn detection (200 ms): 770 ms
```

**How to read it** (illustrative timings):

- If each stage waits for the previous one to **finish**, the caller waits about **5 seconds**: unusable.
- **Streaming** every stage (start speaking as soon as the first words exist) brings it to about **1 second**, which still just misses a natural turn gap.
- The two biggest remaining levers are a **faster first token** from the LLM (a smaller model, a shorter prompt, caching) and **better turn detection**. Together they bring it to about **0.8 seconds**. This is why voice platforms invest so heavily in turn-taking models and low-latency LLM options.

---

## Build exercise

*In this section*: one small app that touches all three.

1. Build a chat app with the AI SDK that streams answers and returns one **structured object** (for example a booking request) validated against a schema.
2. Swap the model provider with a configuration change, and once to an open model from the Hugging Face Hub served locally. Run the same 20 eval cases on each and compare quality and latency.
3. Add voice: measure your own pipeline's time to first audible word at each stage, as in the example, and find the biggest stage.

---

## Further reading

*In this section*: the primary sources for this page.

- [Vercel AI SDK documentation](https://ai-sdk.dev/docs/introduction)
- [Hugging Face Hub documentation](https://huggingface.co/docs/hub/index), [smolagents](https://huggingface.co/docs/smolagents/index) and the [Hugging Face LLM course](https://huggingface.co/learn/llm-course)
- [ElevenLabs Agents documentation](https://elevenlabs.io/docs/agents-platform/overview)
- On this site: [voice and multimodal systems](../ai-engineering-architecture/14-voice-and-multimodal-systems.md), [voice assistant walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/06-voice-assistant-contact-centre.md)
