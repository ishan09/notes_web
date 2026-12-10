# Secure Coding Standards at Scale

> **Before You Start**: Know the basics of authentication vs authorization and common web attacks. See [zero trust and threat modeling](../03-architecture/system-design/18-zero-trust-and-threat-modeling.md) for design-level security; this page is about **writing code securely and making that repeatable across many teams**.

**In 3 sentences**:
- Security at scale comes from **standards teams can adopt by default** (paved roads, libraries, templates, CI checks), not from every developer memorizing a checklist.
- Anchor the standard in recognized references (OWASP ASVS, OWASP Top 10, CWE Top 25, NIST SSDF) so it is defensible and measurable.
- A principal engineer's job is to make the **secure way the easy way**, then measure adoption and outcomes.

---

## Table of Contents

1. [The Scaling Problem](#the-scaling-problem)
2. [Choosing a Baseline](#choosing-a-baseline)
3. [Paved Roads and Secure Defaults](#paved-roads-and-secure-defaults)
4. [Core Secure Coding Rules](#core-secure-coding-rules)
5. [Code Examples](#code-examples)
6. [Secure Code Review](#secure-code-review)
7. [Security Champions and Training](#security-champions-and-training)
8. [Rolling Out a Standard](#rolling-out-a-standard)
9. [Anti-Patterns](#anti-patterns)
10. [Interview Questions](#interview-questions)

---

## The Scaling Problem

With 5 teams, a security expert can review everything. With 50, they cannot. Three things scale:

```mermaid
flowchart LR
    A["Paved road<br/>secure libraries, templates,<br/>platform defaults"] --> D["Fewer decisions<br/>for developers"]
    B["Automated checks<br/>SAST, SCA, secrets scan,<br/>policy as code"] --> D
    C["Shared ownership<br/>champions, training,<br/>clear standards"] --> D
    D --> E["Consistent security<br/>with less central review"]
```

---

## Choosing a Baseline

| Reference | Use it for |
|---|---|
| **OWASP ASVS** | A testable list of security requirements in three levels (L1 baseline, L2 most apps, L3 high assurance). Best basis for an internal standard |
| **OWASP Top 10** | Awareness of the most common web risk categories (access control, cryptography failures, injection, insecure design, misconfiguration, vulnerable components, authentication failures, integrity failures, logging failures, SSRF in the 2021 edition) |
| **CWE Top 25** | Most dangerous weakness types, useful for tuning static analysis |
| **OWASP Cheat Sheet Series** | Concise, practical guidance per topic (authentication, XSS, SQL injection, secrets, etc.) |
| **NIST SSDF (SP 800-218)** | Process framework for a secure software development lifecycle |
| **OWASP SAMM** | Maturity model to assess and plan the program |

Practical approach: pick **ASVS level by risk tier** (for example L1 for internal tools, L2 for customer-facing, L3 for payments or health data), then derive a short internal standard of 20 to 40 rules mapped to ASVS IDs.

---

## Paved Roads and Secure Defaults

A paved road is the supported, pre-secured way to build common things. Developers choose it because it is faster.

| Area | Paved road example |
|---|---|
| AuthN/AuthZ | Shared auth library or gateway; central policy engine; no hand-rolled session or JWT code |
| Data access | ORM / query builder with parameterized queries by default |
| Secrets | [Secrets Manager](../05-aws/security/01-kms-and-secrets-manager.md) integration baked into service templates |
| Crypto | Wrapper around vetted libraries and KMS; no custom algorithms |
| HTTP | Framework defaults for CSRF, security headers, CORS allowlist, TLS only |
| Logging | Structured logger that redacts tokens and PII |
| Service template | Repo scaffold with CI scans, lint rules, dependency bots and a Dockerfile that runs as non-root |
| Infra | Terraform modules with encryption and private networking on by default (see [Terraform](../06-devops/iac/01-terraform.md)) |

Rules for paved roads:
- **Secure by default**, with an explicit, reviewed opt-out.
- Treat the template as a product: version it, document it, accept contributions, and offer migration help.
- Measure adoption (percentage of services on the template) rather than mandating without support.

---

## Core Secure Coding Rules

1. **Validate input at trust boundaries** using allowlists (type, length, format), and encode output for its context (HTML, SQL, shell, URL).
2. **Use parameterized queries**; never build SQL, shell commands, LDAP or NoSQL queries by string concatenation.
3. **Enforce authorization on every request on the server**, per object (prevent IDOR / broken object-level authorization); never trust client-side checks.
4. **Authenticate with proven mechanisms**: OIDC/OAuth 2.0, MFA, short-lived tokens, strong password hashing (Argon2id, scrypt or bcrypt) with unique salts.
5. **Protect secrets**: none in code, logs, images or client bundles; rotate and scope them.
6. **Use vetted cryptography**: TLS 1.2+, AES-GCM or ChaCha20-Poly1305, no ECB, no MD5/SHA-1 for security, no home-grown schemes; keys in KMS.
7. **Handle errors safely**: generic messages to users, detail in logs, fail closed.
8. **Avoid unsafe deserialization** of untrusted data; prefer data-only formats (JSON) with schema validation.
9. **Mitigate SSRF**: allowlist outbound destinations, block link-local and internal ranges, and don't follow redirects blindly.
10. **Least privilege everywhere**: DB users, IAM roles, tokens, container users.
11. **Log security events** (authentication, access denials, admin actions) without sensitive data, and alert on anomalies.
12. **Keep dependencies and base images current** (see [supply chain](03-supply-chain-security.md)).

---

## Code Examples

### SQL injection

```java
// Vulnerable: attacker controls the query structure
String q = "SELECT * FROM users WHERE email = '" + email + "'";
stmt.executeQuery(q);

// Safe: parameters are data, never SQL
PreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE email = ?");
ps.setString(1, email);
ResultSet rs = ps.executeQuery();
```

```python
# Safe with a DB-API driver: placeholders, not string formatting
cur.execute("SELECT * FROM users WHERE email = %s", (email,))
```

### Broken object-level authorization (IDOR)

```python
# Vulnerable: any logged-in user can read any invoice by id
invoice = db.get(Invoice, invoice_id)

# Safe: scope every lookup to the caller's tenant/owner
invoice = db.query(Invoice).filter_by(id=invoice_id, owner_id=current_user.id).one_or_404()
```

### Path traversal

```python
from pathlib import Path
BASE = Path("/srv/uploads").resolve()

def safe_path(name: str) -> Path:
    p = (BASE / name).resolve()
    if BASE not in p.parents:          # blocks ../../etc/passwd
        raise PermissionError("invalid path")
    return p
```

### SSRF guard (outline)

```python
# Resolve the hostname, then reject private, loopback and link-local addresses
import ipaddress, socket
def is_public(host: str) -> bool:
    ip = ipaddress.ip_address(socket.gethostbyname(host))
    return not (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved)
# Also: allowlist hosts, pin the resolved IP for the request, disable redirects
```

Related deep dives: [FastAPI authentication and security](../02-python/08-fastapi/06-authentication-security.md).

---

## Secure Code Review

```mermaid
flowchart TD
    PR["Pull request"] --> AUTO["Automated: SAST, secrets scan,<br/>dependency and IaC checks"]
    AUTO --> Q{"Touches a<br/>sensitive area?"}
    Q -- "no" --> PEER["Normal peer review<br/>with security checklist"]
    Q -- "yes: auth, crypto,<br/>payments, PII, infra" --> SEC["Security champion or<br/>AppSec review required"]
    PEER --> M["Merge"]
    SEC --> M
```

Reviewer checklist (keep it short enough to use):
- Who can call this, and is authorization checked server-side per object?
- Where does untrusted input flow, and how is it validated and encoded?
- Are secrets, tokens or PII logged or returned?
- New dependency or outbound call? Is it vetted and constrained?
- What happens on failure: does it fail closed?
- Are there tests for the negative cases (denied access, bad input)?

Use `CODEOWNERS` to require security review on sensitive paths.

---

## Security Champions and Training

- **Champions**: one engineer per team with extra training and a small time allocation. They triage findings, run threat modeling for their team and are the link to AppSec.
- **Training** works best when it is role-specific and hands-on (secure code labs on your own stack) and tied to the incidents and findings you actually see.
- Publish short, searchable internal guidance with approved snippets, not a 100-page PDF.
- Run **blameless** reviews of vulnerabilities to improve the paved road.

---

## Rolling Out a Standard

```mermaid
flowchart LR
    A["Assess<br/>current findings,<br/>risk tiers"] --> B["Define<br/>ASVS-based standard<br/>+ paved road"]
    B --> C["Pilot<br/>2-3 teams,<br/>gather friction"]
    C --> D["Automate<br/>CI checks,<br/>templates"]
    D --> E["Enforce gradually<br/>warn, then block<br/>on high severity"]
    E --> F["Measure<br/>adoption, MTTR,<br/>escaped defects"]
    F -. "iterate" .-> B
```

Metrics worth tracking: percentage of repos with scanning enabled, time to remediate by severity, number of repeat vulnerability classes, adoption of the paved road, and findings found in production vs in CI.

---

## Anti-Patterns

- A standard with no tooling or templates behind it.
- Blocking all builds on day one, causing teams to bypass the checks.
- Relying on penetration tests at the end instead of building security in.
- Rolling your own crypto, session handling or auth.
- Security as a separate team's problem, with no champions.
- Measuring only the number of vulnerabilities found rather than time to fix and recurrence.
- Hard-coded exceptions that never expire.

---

## Interview Questions

1. **How do you improve secure coding across 40 teams?** Make the secure way the easy way: paved road libraries and templates, automated checks in CI, champions, and metrics, rolled out gradually.
2. **How do you choose what to require?** Map risk tiers to ASVS levels, derive a small enforceable standard, and prioritize by the vulnerability classes you actually see.
3. **A team says security slows them down. What do you do?** Find the friction (slow scans, noisy findings, unclear rules) and fix the tooling; offer templates and exceptions with expiry.
4. **How do you prevent IDOR at scale?** Centralize authorization checks in a library or policy engine, scope data access by tenant/owner by default, and add negative tests.
5. **How do you review for security without becoming a bottleneck?** Automate the common checks, route only sensitive changes (CODEOWNERS) to security reviewers, and train champions.

---

## Further reading

- [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/) (standard)
- [OWASP Top 10](https://owasp.org/www-project-top-ten/) (reference)
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) (reference)
- [CWE Top 25 Most Dangerous Software Weaknesses](https://cwe.mitre.org/top25/) (reference)
- [NIST SP 800-218: Secure Software Development Framework](https://csrc.nist.gov/pubs/sp/800/218/final) (standard)
- [OWASP SAMM](https://owaspsamm.org/) (maturity model)
- [OWASP Security Champions Guide](https://owasp.org/www-project-security-champions-guidebook/) (guide)
