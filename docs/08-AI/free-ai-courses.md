---
sidebar_position: 4
title: Free AI Learning Resources
---

# Free AI Learning Resources — Agents, LLMs and Robotics

> **Before You Start**: This page is a curated list of courses outside this site. For exam-focused notes on Claude, see the [CCA-F master guide](./cca-f-master-guide/README.md).

**In 3 sentences**:
- NVIDIA's Deep Learning Institute (DLI) offers self-paced courses on agents, [RAG](./ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), LLMs and robotics, but **not all of them are free**: when this list was checked (December 2026), most robotics and Omniverse courses were free while most LLM/agent courses cost $30–$90.
- For agents and LLMs, the best free options are Hugging Face's courses, Anthropic's courses, DeepLearning.AI short courses and Microsoft's open GitHub curricula.
- Use the learning path below: foundations first, then [LLM](./ai-glossary.md#llm-large-language-model) (Large Language Model) application building, then agents, then production concerns (evaluation, security, deployment).

> Prices and availability change. Prices below were read from NVIDIA's US course catalog; check the course page before enrolling.

---

## Table of Contents

1. [Suggested Learning Path](#suggested-learning-path)
2. [NVIDIA DLI — Generative AI and Agents](#nvidia-dli--generative-ai-and-agents)
3. [NVIDIA DLI — Robotics and Simulation (mostly free)](#nvidia-dli--robotics-and-simulation-mostly-free)
4. [Free Courses on Agents and LLM Apps](#free-courses-on-agents-and-llm-apps)
5. [Free Foundations — ML and Deep Learning](#free-foundations--ml-and-deep-learning)
6. [How to Get the Most From These](#how-to-get-the-most-from-these)

---

## Suggested Learning Path

```mermaid
flowchart LR
    subgraph F["1. Foundations"]
        F1["Google ML Crash Course"]
        F2["fast.ai / MIT 6.S191"]
        F3["Karpathy: Zero to Hero"]
    end
    subgraph L["2. LLM apps"]
        L1["Hugging Face LLM course"]
        L2["Anthropic courses<br/>(API, prompting, tool use)"]
        L3["Microsoft Generative AI<br/>for Beginners"]
    end
    subgraph A["3. Agents"]
        A1["NVIDIA: Agentic AI Explained"]
        A2["Hugging Face Agents course"]
        A3["Microsoft AI Agents<br/>for Beginners"]
        A4["MCP course"]
    end
    subgraph P["4. Production"]
        P1["NVIDIA: Securing Agents"]
        P2["Evaluation, RAG retrieval,<br/>deployment (paid NVIDIA or notes)"]
    end
    F --> L --> A --> P
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| 1. Foundations | Machine learning and deep learning basics |
| 2. LLM apps | Building with large language models: APIs, prompting, tool use |
| 3. Agents | Models that plan and use tools; MCP (Model Context Protocol) |
| 4. Production | Security, evaluation and deployment |
| Arrows | Suggested order |

If you already build software professionally, you can start at step 2 and dip back into foundations when needed.

---

## NVIDIA DLI — Generative AI and Agents

Catalog: [NVIDIA self-paced courses](https://www.nvidia.com/en-us/training/self-paced-courses/)

| Course | Length | Price (checked Dec 2026) |
|---|---|---|
| [Agentic AI Explained](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-39+V1) | 1 hour | **Free** |
| [Securing Agents with NemoClaw and OpenShell](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-43+V1) | 4 hours | **Free** |
| [Evaluating RAG and Semantic Search Systems](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-32+V1) | 3 hours | $30 |
| [Build a Deep Research Agent](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-40+V1) | 4 hours | $30 |
| [Building and Evaluating Retrieval for Agentic Applications with NVIDIA Nemotron](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-45+V1) | 4 hours | $30 |
| [Building RAG Agents with LLMs](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-15+V1) | 8 hours | $90 |
| [Introduction to Deploying RAG Pipelines for Production at Scale](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-19+V1) | 4 hours | $90 |
| [Rapid Application Development with LLMs](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-26+V1) | 8 hours | $90 |
| [Building Agentic AI Applications with LLMs](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-41+V1) | 8 hours | $90 |
| [Adding New Knowledge to LLMs](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-44+V1) | 8 hours | $90 |
| [The Art of Compressing LLMs: Pruning, Distillation, and Quantization](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-FX-24+V1) | 8 hours | $90 |

Paid NVIDIA courses include a GPU-backed lab environment and a certificate, which is what you pay for. Some free courses, such as Agentic AI Explained, are short video-and-quiz introductions and may not issue a certificate. The concepts are also covered for free by the courses in the next sections and by this site's [RAG](./cca-f-master-guide/10-rag-and-knowledge.md), [agent architecture](./cca-f-master-guide/09-agent-architecture.md) and [evaluation](./cca-f-master-guide/11-evaluation.md) notes.

---

## NVIDIA DLI — Robotics and Simulation (mostly free)

| Course | Length | Price (checked Dec 2026) |
|---|---|---|
| [A Beginner's Guide to Autonomous Robots](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-37+V1) | 1 hour | **Free** |
| [Generating High-Quality Motion Data for Robotics With MobilityGen](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-39+V1) | 1.5 hours | **Free** |
| [Software-in-the-Loop Testing for Robots With OpenUSD, Isaac Sim, and ROS](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-41+V1) | 2 hours | **Free** |
| [An Introduction to Developing With NVIDIA Omniverse](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-11+V1) | 2 hours | **Free** |
| [Fundamentals of Working With OpenUSD](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-15+V1) | 2 hours | **Free** |
| [Creating an Omniverse Extension With Python](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-16+V1) | 2 hours | **Free** |
| [Extend Omniverse Kit Applications for Building Digital Twins](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-13+V1) | 2 hours | **Free** |
| [Building AI-Powered Material Generation for Omniverse With DGX Cloud](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-53+V1) | 2 hours | **Free** |
| [Accelerating ROS 2 Workloads With NVIDIA GPU-Powered Libraries and AI Models](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-35+V1) | 3 hours | $30 |
| [From Perception to Prediction - Developing Physical AI with Cosmos](https://learn.nvidia.com/courses/course-detail?course_id=course-v1:DLI+S-OV-57+V1) | 2 hours | $30 |

---

## Free Courses on Agents and LLM Apps

| Resource | What you get | Best for |
|---|---|---|
| [Hugging Face Agents Course](https://huggingface.co/learn/agents-course) | Agent fundamentals, frameworks (smolagents, LangGraph, LlamaIndex), hands-on units, certificate | First structured agents course |
| [Hugging Face MCP Course](https://huggingface.co/learn/mcp-course) | Model Context Protocol from concepts to building servers and clients | Tool integration |
| [Hugging Face LLM Course](https://huggingface.co/learn/llm-course) | Transformers, fine-tuning, datasets, the Hugging Face ecosystem | Understanding models, not just APIs |
| [Anthropic Academy](https://anthropic.skilljar.com/) | Free self-paced courses with certificates of completion. When checked (December 2026) the catalog included Building with the Claude [API](./ai-glossary.md#api-application-programming-interface) (Application Programming Interface), Introduction to [MCP](./ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) and MCP: Advanced Topics, Claude Code in Action, Introduction to agent [skills](./ai-glossary.md#skills-agent-skills), AI Fluency, and Claude on Amazon Bedrock / Google Cloud | Building with Claude; the closest official material to the Claude certification topics |
| [Anthropic courses on GitHub](https://github.com/anthropics/courses) | Jupyter notebooks: API fundamentals, prompt engineering, real-world prompting, prompt evaluations, [tool use](./ai-glossary.md#tool-use--function-calling). Running them calls the API, so you pay normal token costs | Hands-on prompting and tool use |
| [Building effective agents](https://www.anthropic.com/research/building-effective-agents) | Anthropic article (not a course) on workflow vs agent patterns: prompt chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser | Design thinking, interviews |
| [Microsoft AI Agents for Beginners](https://github.com/microsoft/ai-agents-for-beginners) | Open GitHub lessons with code on agent patterns, tool use, multi-agent, planning | Structured free curriculum |
| [Microsoft Generative AI for Beginners](https://github.com/microsoft/generative-ai-for-beginners) | Open GitHub lessons on prompting, RAG, function calling, security | Broad LLM-app foundation |
| [DeepLearning.AI short courses](https://www.deeplearning.ai/courses/) | 1–2 hour courses made with vendors on agents, RAG, evals, MCP. **Videos are free to watch**; at the time of checking, graded labs, quizzes and certificates need a paid "Pro" membership | Quick focused topics |
| [Model Context Protocol docs](https://modelcontextprotocol.io/) | Official spec, guides and SDKs (documentation, not a course) | Reference while building |

---

## Free Foundations — ML and Deep Learning

| Resource | What you get |
|---|---|
| [Google Machine Learning Crash Course](https://developers.google.com/machine-learning/crash-course) | Practical intro to [ML](./ai-glossary.md#ml-machine-learning) concepts with exercises |
| [fast.ai Practical Deep Learning](https://course.fast.ai/) | Top-down, code-first deep learning |
| [MIT 6.S191 Introduction to Deep Learning](http://introtodeeplearning.com/) | Lecture series with labs |
| [Andrej Karpathy — Neural Networks: Zero to Hero](https://karpathy.ai/zero-to-hero.html) | Build backprop, language models and a GPT from scratch |
| [Stanford CS336 — Language Modeling from Scratch](https://stanford-cs336.github.io/) | Deep, research-level course on building LLMs |

This site's [Python deep learning notes](../02-python/06-deep-learning/01-deep-learning-end-to-end.md) complement these.

---

## How to Get the Most From These

- **Build something per stage.** After the agents courses, build a small agent with two tools, an evaluation set and a guardrail. That project is worth more in interviews than certificates.

  **Example project (a weekend of work)**: an "order help" agent.
  - *Two [tools](./ai-glossary.md#tool-use--function-calling)*: `get_order_status(order_id)` reading from a small SQLite table, and `request_refund(order_id, reason)` that only writes a pending request.
  - *A [guardrail](./ai-glossary.md#guardrail)*: `request_refund` rejects orders that don't belong to the logged-in customer and refunds above $100, whatever the model asks for.
  - *An evaluation set*: 30 test conversations (normal questions, an unknown order ID, a refund for someone else's order, a [prompt injection](./ai-glossary.md#prompt-injection) attempt) with a pass/fail check for each, run with one command.
  - *What to say in an interview*: which tests failed first, what you changed, and how the pass rate moved. That story shows the skills employers screen for.
  - *Next step*: three larger projects that show staff-level judgement (an eval harness with CI gates, a RAG system with a feedback loop, an agent with a red-team suite) are on [Portfolio projects and staying current](./ai-engineering-architecture/19-portfolio-projects-and-staying-current.md).
- **Prefer depth over count.** Two finished courses with a project beat twenty started ones.
- **Map courses to interview topics.** Agents → [agent architecture](./cca-f-master-guide/09-agent-architecture.md); RAG → [RAG and knowledge](./cca-f-master-guide/10-rag-and-knowledge.md); production → [reliability](./cca-f-master-guide/12-reliability-and-production.md) and [security](./cca-f-master-guide/13-security.md).
- **Re-check prices** on NVIDIA courses; their free and paid lists change.

---

## Further reading

Curated outside reading for this page — official docs first, then independent write-ups.

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Prompting best practices (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) — clear instructions, examples, XML tags, chaining and long-context tips in one place

**OpenAI — useful to compare approaches**

- [Prompt engineering (OpenAI docs)](https://developers.openai.com/api/docs/guides/prompt-engineering) — message roles, instructions, few-shot examples and prompting reasoning models

**Independent practitioners, papers and standards**

- [Prompt Engineering Guide by DAIR.AI](https://www.promptingguide.ai/) (DAIR.AI is an open AI-education community) — free reference of techniques with examples
- [Jay Alammar — The illustrated transformer](https://jalammar.github.io/illustrated-transformer/) — visual walk-through of attention — the architecture behind LLMs
