# AppSec Pipeline — SAST, SCA, Secrets, IaC, Container and DAST Scanning

> **Before You Start**: Read [secure coding standards](01-secure-coding-standards-at-scale.md) for what the pipeline enforces, and know basic CI/CD concepts. Related: [Terraform in CI](../06-devops/iac/01-terraform.md) and [Docker fundamentals](../06-devops/containers/01-docker-fundamentals.md).

**In 3 sentences**:
- An AppSec pipeline layers **different scanners at different stages** (pre-commit, pull request, build, deploy, runtime), because each finds different classes of problems.
- SAST reads source, SCA checks dependencies, secrets scanning finds credentials, IaC and container scanners check configuration, and DAST attacks the running app.
- The hard part is not running tools but **tuning, triage and fix workflows** so developers trust and act on the results.

---

## Table of Contents

1. [The Pipeline at a Glance](#the-pipeline-at-a-glance)
2. [What Each Technique Finds](#what-each-technique-finds)
3. [SAST](#sast)
4. [SCA and Dependency Management](#sca-and-dependency-management)
5. [Secrets Scanning](#secrets-scanning)
6. [IaC and Container Scanning](#iac-and-container-scanning)
7. [DAST and IAST](#dast-and-iast)
8. [Example CI Workflow](#example-ci-workflow)
9. [Gates, Triage and False Positives](#gates-triage-and-false-positives)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## The Pipeline at a Glance

```mermaid
flowchart LR
    DEV["Developer machine<br/>IDE plugin,<br/>pre-commit secrets scan"] --> PR["Pull request<br/>SAST, SCA,<br/>secrets, IaC scan"]
    PR --> BUILD["Build<br/>container scan,<br/>SBOM, signing"]
    BUILD --> STG["Staging<br/>DAST, API fuzzing,<br/>integration security tests"]
    STG --> PROD["Production<br/>runtime monitoring,<br/>WAF, continuous SCA"]
    PROD -. "new CVEs, findings" .-> DEV
```

Principle: **shift left** (cheap, fast feedback early) **and** keep scanning later (new vulnerabilities appear after release).

---

## What Each Technique Finds

| Technique | Analyzes | Finds | Limits |
|---|---|---|---|
| **SAST** (static) | Source / bytecode | Injection patterns, unsafe APIs, hard-coded secrets, insecure crypto use | False positives; weak on runtime config and business logic |
| **SCA** | Dependency manifests, lockfiles, images | Known vulnerable libraries (CVEs), license issues | Only known issues; reachability is often unclear |
| **Secrets scanning** | Code, history, config | API keys, tokens, private keys | Needs rotation after exposure; entropy rules give noise |
| **IaC scanning** | Terraform, CloudFormation, Kubernetes manifests | Public buckets, open security groups, missing encryption | Only what is declared in code |
| **Container scanning** | Images and base layers | OS package CVEs, root user, misconfig | Noise from unused packages |
| **DAST** (dynamic) | Running app over HTTP | Misconfiguration, injection and auth flaws visible externally | Needs a deployed, authenticated target; slow |
| **IAST** | Instrumented app during tests | Precise, in-context findings | Needs agents and good test coverage |
| **Pen test / bug bounty** | Humans | Logic flaws, chained attacks | Periodic and costly |

No single tool is enough; use them together, and use threat modeling ([page](../03-architecture/system-design/18-zero-trust-and-threat-modeling.md)) for design-level flaws scanners cannot see.

---

## SAST

- Examples: **CodeQL**, **Semgrep**, SonarQube, Checkmarx, Fortify. Semgrep and CodeQL let you write **custom rules** for your own frameworks, which is how you turn the secure coding standard into code.
- Run **incrementally on pull requests** (changed files) for speed and full scans on a schedule.
- Start with a **small high-confidence ruleset** (injection, secrets, crypto misuse). Expand as the team trusts the output.
- Tune per language and framework; suppress with a documented reason and an expiry.

Example custom rule idea (Semgrep-style): flag any use of the raw SQL execute function with string formatting, and point to the approved data access layer.

---

## SCA and Dependency Management

- Tools: **Dependabot**, **Renovate**, OWASP Dependency-Check, Snyk, Trivy, `npm audit`, `pip-audit`, OSV-Scanner.
- Scan **lockfiles** (they define what actually ships), including transitive dependencies.
- Automate update pull requests, grouped by risk, with tests to merge safely.
- **Prioritize** by exploitability, not just CVSS: use EPSS and the CISA Known Exploited Vulnerabilities list, and check whether the vulnerable function is reachable and the service internet facing. See [vulnerability management](04-vulnerability-management-and-security-program.md).
- Generate an **SBOM** per build so you can answer "are we affected?" quickly when the next Log4Shell appears ([supply chain](03-supply-chain-security.md)).

---

## Secrets Scanning

- Layers: IDE or **pre-commit** hook (gitleaks, detect-secrets), **push protection** on the server, and periodic scans of history.
- **Assume a pushed secret is compromised**: rotate it, then remove it. Deleting the commit is not enough.
- Prevent the problem: inject secrets at runtime from a manager ([Secrets Manager](../05-aws/security/01-kms-and-secrets-manager.md)) and use short-lived credentials and OIDC instead of long-lived keys.

---

## IaC and Container Scanning

- **IaC**: Checkov, tfsec/Trivy, KICS, or policy as code with OPA/Conftest and Sentinel. Fail the plan on public storage, unencrypted data, wildcard IAM, and open ingress.
- **Containers**: Trivy, Grype or cloud-native scanners. Use minimal or distroless base images, run as non-root, pin base images by digest, rebuild regularly to pick up fixes, and scan in the registry too.
- **Kubernetes**: admission policies (Pod Security Standards, Kyverno, OPA Gatekeeper) to block privileged pods and unsigned images.

---

## DAST and IAST

- **DAST**: OWASP ZAP, Burp Suite, Nuclei. Run against a **staging** environment with test credentials; configure authentication so it reaches protected pages and APIs.
- Feed it your **OpenAPI** spec for API testing; add **fuzzing** for parsers and endpoints.
- Run a fast baseline scan per release and deeper scheduled scans, since full scans are slow.
- Never point active scanning at production without approval and safeguards.

---

## Example CI Workflow

```yaml
# .github/workflows/security.yml (outline)
name: security
on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "0 3 * * 1"       # weekly full scan

permissions:                   # least privilege for the workflow token
  contents: read
  security-events: write       # upload SARIF results

jobs:
  sast:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4          # pin to a full commit SHA in real use
      - uses: github/codeql-action/init@v3
        with: { languages: java }
      - uses: github/codeql-action/analyze@v3

  deps-and-secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }           # full history for secrets scan
      - name: Dependency scan
        run: trivy fs --severity HIGH,CRITICAL --exit-code 1 .
      - name: Secrets scan
        run: gitleaks detect --redact

  image:
    runs-on: ubuntu-latest
    needs: [sast, deps-and-secrets]
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t app:${{ github.sha }} .
      - run: trivy image --severity HIGH,CRITICAL --exit-code 1 app:${{ github.sha }}
```

Notes: pin third-party actions to commit SHAs, keep the token permissions minimal, and publish results as **SARIF** so findings appear in the code scanning UI.

---

## Gates, Triage and False Positives

```mermaid
flowchart TD
    F["New finding"] --> S{"Severity and<br/>exploitability?"}
    S -- "critical / known exploited" --> B["Block merge or release,<br/>fix now"]
    S -- "high" --> T["Ticket with SLA,<br/>owner assigned"]
    S -- "medium / low" --> BK["Backlog, batch fixes"]
    B --> FP{"False positive?"}
    T --> FP
    FP -- "yes" --> SUP["Suppress with reason,<br/>owner and expiry;<br/>tune the rule"]
    FP -- "no" --> FIX["Fix, add regression test"]
```

How to keep developers on your side:
- **Introduce in report-only mode**, then block only on new high or critical findings (don't fail builds on historical debt).
- Keep scans **fast** (minutes), and show findings in the pull request with remediation guidance.
- Track **false positive rate** and tune rules; a noisy tool gets ignored.
- Route findings to the owning team automatically; measure time to remediate by severity.
- Allow **time-boxed exceptions** with an owner and review date.

---

## Anti-Patterns

- Turning on every rule and blocking all builds immediately.
- Scanning only at release time, not on every pull request.
- Treating SCA CVSS scores as the priority without exploitability context.
- Findings dumped into a separate portal that developers never open.
- Suppressions with no reason or expiry.
- DAST against production without safeguards, or unauthenticated DAST that only tests the login page.
- Scanning code but never the infrastructure and container images.

---

## Interview Questions

1. **SAST vs DAST?** SAST analyzes source without running it (early, finds patterns, noisy); DAST attacks a running app (finds runtime and configuration issues, later and slower). They complement each other.
2. **How would you introduce SAST to 50 teams?** Pilot with a small high-confidence ruleset in report-only mode, tune it, then block on new high-severity findings; provide custom rules and fast feedback.
3. **How do you handle false positives?** Triage workflow, suppression with reason and expiry, rule tuning, and tracking false positive rate as a tool-quality metric.
4. **A new critical CVE drops. How do you find affected services?** SBOMs and lockfile scanning across repos and images, prioritized by exposure and exploitability, with owners notified automatically.
5. **How do you secure the pipeline itself?** Least-privilege tokens, pinned actions, OIDC instead of stored cloud keys, protected branches and required reviews, isolated runners.

---

## Further reading

- [GitHub CodeQL documentation](https://codeql.github.com/docs/) (official docs)
- [Semgrep documentation](https://semgrep.dev/docs/) (official docs)
- [OWASP ZAP documentation](https://www.zaproxy.org/docs/) (official docs)
- [Trivy documentation](https://trivy.dev/latest/docs/) (official docs)
- [Dependabot documentation](https://docs.github.com/en/code-security/dependabot) (official docs)
- [OSV: Open Source Vulnerabilities](https://osv.dev/) (database)
- [OWASP DevSecOps Guideline](https://owasp.org/www-project-devsecops-guideline/) (guide)
