# Software Supply Chain Security

> **Before You Start**: Read the [AppSec pipeline](02-appsec-pipeline-sast-dast-sca.md) page; supply-chain controls extend it from "is our code safe?" to "can we trust everything that ends up in production?".

**In 3 sentences**:
- Most of what you ship is **code you didn't write** (open source libraries, base images, build tools, CI actions), so attackers target those links and your build system instead of your application.
- The defenses are: **know what you ship (SBOM)**, **control what you pull (pinning, trusted registries)**, **prove how it was built (provenance, signing)** and **harden the build pipeline**.
- Use frameworks like **SLSA** to set a measurable maturity target instead of an all-or-nothing goal.

---

## Table of Contents

1. [Threat Landscape](#threat-landscape)
2. [Where Attacks Happen](#where-attacks-happen)
3. [Know What You Ship: SBOM](#know-what-you-ship-sbom)
4. [Control What You Pull](#control-what-you-pull)
5. [Prove How It Was Built: Provenance and Signing](#prove-how-it-was-built-provenance-and-signing)
6. [Harden the Build Pipeline](#harden-the-build-pipeline)
7. [SLSA Levels](#slsa-levels)
8. [Verify at Deploy Time](#verify-at-deploy-time)
9. [Incident Response](#incident-response)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## Threat Landscape

Well-known examples to cite:

| Incident | Lesson |
|---|---|
| **SolarWinds (2020)** | Attackers compromised the vendor's build system and shipped a signed, malicious update. Trusting a vendor's signature isn't enough; build integrity matters |
| **Log4Shell (Dec 2021, CVE-2021-44228)** | A vulnerability in a ubiquitous transitive dependency. Teams without an inventory couldn't tell where they were exposed |
| **Dependency confusion (2021)** | Public packages with the same name as private ones were preferred by package managers. Namespace and registry controls matter |
| **xz-utils backdoor (2024, CVE-2024-3094)** | A maintainer-trust attack on a widely used compression library, caught before wide deployment. Open source maintainer health is a security issue |
| **Compromised CI actions and packages** | Malicious updates or hijacked tokens in popular tooling. Pin and verify |

---

## Where Attacks Happen

```mermaid
flowchart LR
    SRC["Source<br/>stolen credentials,<br/>malicious commits"] --> BLD["Build system<br/>compromised runner,<br/>poisoned cache"]
    DEP["Dependencies<br/>typosquatting,<br/>dependency confusion,<br/>malicious updates"] --> BLD
    BLD --> ART["Artifact / registry<br/>tampering, overwritten tags"]
    ART --> DEPLOY["Deploy<br/>unverified image,<br/>drifted config"]
    DEPLOY --> RUN["Runtime"]
```

Each arrow is a control point: protect source, vet dependencies, harden build, protect artifacts, verify at deploy.

---

## Know What You Ship: SBOM

A **Software Bill of Materials** lists every component and version in an artifact.

- Formats: **CycloneDX** and **SPDX**. Generate with tools such as Syft, Trivy, or build-plugin generators (Maven/Gradle CycloneDX plugins), per build and per image.
- Store SBOMs alongside artifacts and index them so you can query "which services use library X at version Y?" within minutes.
- Pair with vulnerability data (OSV, NVD) and **VEX** statements to record "affected / not affected" and cut noise.
- An SBOM lists components; it doesn't prove they are safe or authentic.

---

## Control What You Pull

- **Lockfiles and pinning**: commit lockfiles, install with the strict command (`npm ci`, `pip install --require-hashes`, Gradle dependency locking / Maven enforcer), and pin base images by **digest**, not mutable tags.
- **Private registry/proxy** (Artifactory, Nexus, CodeArtifact) as the only source; configure **namespace/scope rules** so internal package names can't be resolved from the public registry (prevents dependency confusion).
- **Vet new dependencies**: maintenance activity, ownership, OpenSSF Scorecard results, license, and whether you need it at all. Fewer dependencies mean a smaller attack surface.
- **Delay and review updates** for critical paths; automate with Dependabot/Renovate but require tests, and consider a short cooldown for brand-new releases.
- Disable or restrict **install scripts** where possible (`npm install --ignore-scripts` for untrusted packages).
- Verify **checksums and signatures** (Maven and Gradle support dependency verification).

---

## Prove How It Was Built: Provenance and Signing

```mermaid
sequenceDiagram
    participant CI as CI (hardened, ephemeral runner)
    participant ID as OIDC identity provider
    participant SG as Sigstore (Fulcio + Rekor)
    participant REG as Artifact registry
    CI->>CI: Build from a specific commit
    CI->>CI: Generate SBOM + provenance (what, where, how)
    CI->>ID: Request workload identity token
    ID-->>CI: Short-lived OIDC token
    CI->>SG: Sign artifact (keyless, certificate from token)
    SG-->>CI: Signature + transparency log entry
    CI->>REG: Push artifact, signature, SBOM, provenance
```

- **Signing** proves the artifact came from your pipeline and wasn't altered. **Sigstore/cosign** supports **keyless signing** using the CI's OIDC identity, avoiding long-lived signing keys to protect and rotate.
- **Provenance** (in-toto / SLSA attestations) records source repo, commit, builder and build steps, so consumers can verify *how* it was built.
- Signatures are only useful if something **verifies** them (next sections).

---

## Harden the Build Pipeline

- **Least privilege** for CI tokens (read-only by default; grant write per job).
- **OIDC federation** to cloud providers instead of storing cloud keys as secrets.
- **Pin third-party actions/plugins to full commit SHAs** and review updates; prefer a small allowlist of approved actions.
- **Ephemeral, isolated runners**; don't reuse runners between untrusted and trusted builds, and be careful with caches shared across branches.
- **Protect the default branch**: required reviews, signed commits where useful, no direct pushes, CODEOWNERS on workflow files.
- Beware pipelines that run untrusted code (pull requests from forks) with access to secrets; separate untrusted builds from privileged ones.
- Treat the CI system as **production-grade infrastructure**: patch, monitor and audit it.
- Reproducible builds, where feasible, let a second party confirm the output matches the source.

---

## SLSA Levels

**SLSA** (Supply-chain Levels for Software Artifacts) defines incremental build-integrity levels (Build track):

| Level | Meaning in practice |
|---|---|
| Build L1 | Provenance exists (documents how the artifact was built) |
| Build L2 | Provenance is generated by a hosted build service and signed, so it can't be trivially forged |
| Build L3 | Hardened build platform: isolated builds, provenance that build steps cannot tamper with |

Use it as a roadmap: reach L1 everywhere, then L2/L3 for critical services. Check the current specification for exact requirements.

---

## Verify at Deploy Time

- **Admission control** in Kubernetes (Kyverno, OPA Gatekeeper, Sigstore policy-controller) rejects images that are unsigned, from unapproved registries, or lack provenance.
- **Deploy by digest**, so what you verified is exactly what runs.
- Continuous SCA on running workloads, driven by SBOMs, so a newly published CVE maps to deployed services (see [AppSec pipeline](02-appsec-pipeline-sast-dast-sca.md)).
- Record deployed artifact versions to answer "where is this running?" during an incident.

---

## Incident Response

When a dependency compromise is announced:

```mermaid
flowchart TD
    A["Advisory or alert"] --> B["Query SBOM inventory:<br/>which services include it?"]
    B --> C{"Affected and<br/>exposed?"}
    C -- "no" --> D["Record VEX: not affected"]
    C -- "yes" --> E["Contain: pin or block version,<br/>rotate exposed secrets"]
    E --> F["Patch or replace, rebuild,<br/>redeploy by digest"]
    F --> G["Hunt for indicators of compromise"]
    G --> H["Postmortem: improve inventory,<br/>pinning, detection"]
```

---

## Anti-Patterns

- Floating versions (`latest`, version ranges) in production builds.
- Resolving internal package names from public registries.
- CI tokens with broad write access, or long-lived cloud keys stored as secrets.
- Third-party CI actions referenced by mutable tags.
- Generating SBOMs that nobody can query.
- Signing artifacts but never verifying signatures.
- Letting any developer push directly to release branches.
- Adding dependencies casually for trivial functionality.

---

## Interview Questions

1. **What is a software supply chain attack?** Compromising something your software depends on or is built with (a library, build system, registry or update channel) instead of attacking the application directly.
2. **How would you defend against dependency confusion?** Route all resolution through a private proxy with scoped/namespaced internal packages and explicit rules that block public lookups for internal names.
3. **What does an SBOM give you?** An inventory to answer "are we affected?" quickly; combined with VEX and vulnerability feeds it supports triage. It doesn't by itself prove safety.
4. **Explain SLSA.** A framework of build-integrity levels (provenance, hosted and signed builds, hardened isolated builds) giving a measurable path to trustworthy artifacts.
5. **How do you secure CI/CD?** Least-privilege and short-lived credentials via OIDC, pinned actions, ephemeral runners, branch protection, separation of untrusted and privileged builds, signed artifacts verified at deploy.
6. **Log4Shell happens again. First hour?** Query SBOM/lockfile inventory for the affected component, prioritize internet-facing services, apply mitigations or version pins, rotate secrets if exposure is possible, and communicate status.

---

## Further reading

- [SLSA specification](https://slsa.dev/) (specification)
- [Sigstore documentation](https://docs.sigstore.dev/) (official docs)
- [CycloneDX](https://cyclonedx.org/) (standard)
- [SPDX](https://spdx.dev/) (standard)
- [OpenSSF Scorecard](https://scorecard.dev/) (tool)
- [NIST SP 800-218: Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final) (standard)
- [GitHub: Security hardening for GitHub Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) (official docs)
- [Dependency Confusion (Alex Birsan)](https://medium.com/@alex.birsan/dependency-confusion-4a5d60fec610) (article)
