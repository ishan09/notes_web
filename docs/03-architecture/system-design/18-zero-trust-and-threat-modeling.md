# Zero-Trust Architecture and Threat Modeling

## Zero trust in one sentence

```mermaid
flowchart LR
    C["Client / service"] --> PEP["Policy enforcement point<br/>(proxy, gateway, mesh)"]
    PEP -- "identity, device, context" --> PDP["Policy decision point"]
    PDP -- "allow / deny" --> PEP
    PEP -- "short-lived, least-privilege access" --> R["Resource"]
    PEP -. "every request logged" .-> L["Audit and detection"]
```


**Never trust, always verify**: no request is trusted because of where it comes from (network location); every request is authenticated, authorized, and evaluated in context.

## Core principles

1. **Verify explicitly**: authenticate and authorize using all available signals (identity, device posture, location, service identity, behavior).
2. **Least privilege**: just-in-time, just-enough access; short-lived credentials.
3. **Assume breach**: design for containment, segment, monitor, and make lateral movement hard.

## Building blocks

| Area | Practices |
|---|---|
| Identity | SSO, MFA/phishing-resistant factors (passkeys, FIDO2), central IdP, short-lived tokens |
| Workload identity | Service identities (e.g. SPIFFE/SPIRE, cloud IAM roles) instead of shared static secrets |
| Service-to-service | Mutual TLS, authorization policies per service, service mesh or sidecars |
| Network | Micro-segmentation, default-deny, private endpoints; the network is not a security boundary on its own |
| Data | Encryption in transit and at rest, key management (KMS/HSM), classification, field-level encryption for sensitive data |
| Devices | Device posture checks, managed endpoints |
| Secrets | Central vault, rotation, dynamic secrets, no secrets in code or images |
| Visibility | Centralized audit logs, anomaly detection, request tracing across services |

## Applying zero trust to microservices

- Every service validates the caller's identity (mTLS) **and** the end-user context (a signed JWT propagated downstream, validated at each hop or at a trusted boundary).
- Authorization at the service: check scopes/roles and resource ownership, not only at the gateway.
- API gateway handles coarse authentication, rate limiting and input validation; it does not replace per-service checks.
- Rotate certificates automatically; keep lifetimes short.
- Treat internal APIs as hostile: validate input, enforce schemas, limit payload sizes.

## Threat modeling

```mermaid
flowchart LR
    A["1. Model the system<br/>(data flow diagram)"] --> B["2. Identify threats<br/>(STRIDE)"]
    B --> C["3. Rate and prioritize"]
    C --> D["4. Mitigate or accept"]
    D --> E["5. Verify<br/>(tests, review)"]
    E -. "system changes" .-> A
```


Threat modeling finds design-level security flaws early, when they are cheap to fix.

### Four questions (Shostack)

1. What are we building? (diagram: components, data flows, trust boundaries)
2. What can go wrong?
3. What are we going to do about it?
4. Did we do a good enough job?

### STRIDE

| Threat | Violates | Example | Typical mitigations |
|---|---|---|---|
| **S**poofing | Authentication | Stolen token impersonates a service | MFA, mTLS, signed tokens, short expiry |
| **T**ampering | Integrity | Modified message on a queue | Signatures, checksums, TLS, immutable logs |
| **R**epudiation | Non-repudiation | User denies an action | Audit logs, signed events, tamper-evident storage |
| **I**nformation disclosure | Confidentiality | PII exposed in logs or error messages | Encryption, access control, redaction, data minimization |
| **D**enial of service | Availability | Unbounded requests exhaust the service | Rate limits, quotas, autoscaling, backpressure |
| **E**levation of privilege | Authorization | IDOR lets a user read others' data | Least privilege, object-level checks, input validation |

### Process

1. Draw a data flow diagram and mark **trust boundaries** (internet to gateway, service to database, tenant to tenant, vendor).
2. For each element and each data flow crossing a boundary, apply STRIDE.
3. Rate risk (likelihood x impact; DREAD or a simple High/Medium/Low).
4. Decide: mitigate, transfer, accept, or avoid.
5. Track mitigations as work items; re-run when the design changes.

### Example: payment webhook receiver

- Spoofing: attacker posts fake webhooks. Mitigation: verify HMAC signature, allowlist source, check timestamp.
- Tampering: payload altered. Mitigation: signature over the raw body.
- Repudiation: provider denies sending. Mitigation: store raw payload and signature.
- Info disclosure: card data in logs. Mitigation: never log payloads; tokenization.
- DoS: flood of requests. Mitigation: rate limiting, queue ingestion, idempotency keys.
- Elevation: webhook triggers privileged action without validation. Mitigation: validate state transitions server-side.

### For AI/agent systems

Add: prompt injection (including indirect via retrieved content), excessive agent permissions, data exfiltration through tool outputs, and untrusted tool responses. Mitigate with least-privilege tools, human approval for sensitive actions, output filtering, and sandboxing.

## Scaling secure practices across an organization

- **Reusable frameworks**: secure-by-default libraries and templates (authentication middleware, input validation, secrets handling).
- **Guardrails in CI**: SAST, dependency and container scanning, secret scanning, IaC policy checks.
- **Security champions** in each team and a lightweight threat-model review for risky changes.
- **Standards**: OWASP ASVS as the requirements baseline, OWASP Top 10 for awareness training.
- **Supply chain**: pinned dependencies, SBOMs, signed artifacts, provenance (e.g. SLSA levels).

## Pitfalls

- "Zero trust" as a product purchase instead of an architecture and process change.
- A perimeter-only mindset with a soft internal network.
- Long-lived static credentials shared by services.
- Threat models done once and never updated.

## Interview talking points

- How you would secure service-to-service communication in a Kubernetes cluster.
- Walk through a STRIDE analysis of a system you built.
- How you embed security into the delivery process without slowing teams down.

## Further reading

- [NIST SP 800-207: Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final) (standard)
- [Threat Modeling (OWASP)](https://owasp.org/www-community/Threat_Modeling) (guide)
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x00-header/) (reference)
