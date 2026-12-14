# AWS IAM Advanced — Cross-Account Access, SCPs, ABAC, Federation and Data Perimeters

> **Before You Start**: Read [IAM basics](./01-iam-policies.md) (users, roles, policy types, evaluation) and the [multi-account strategy](../accounts/01-multi-account-strategy.md). This page is what a staff-level interview probes: how access works *across* accounts and how you stop mistakes at organization scale.

**In 3 sentences**:
- In a multi-account organization, **humans** sign in once through **IAM Identity Center** and **workloads** get short-lived credentials by assuming roles (instance profiles, ECS task roles, EKS Pod Identity, OIDC federation from CI), so there are no long-lived access keys.
- **Organization policies** (SCPs on principals, RCPs on resources) set the *maximum* permissions; they never grant anything, but they are the guardrails individual account admins cannot remove.
- A **data perimeter** combines SCPs, RCPs, resource policies and VPC endpoint policies so that only *your* identities can access *your* resources from *your* networks.

---

## Table of Contents

1. [The Full Evaluation Picture](#the-full-evaluation-picture)
2. [Cross-Account Access](#cross-account-access)
3. [The Confused Deputy Problem](#the-confused-deputy-problem)
4. [SCPs and RCPs](#scps-and-rcps)
5. [ABAC — Attribute-Based Access Control](#abac--attribute-based-access-control)
6. [Human Access — IAM Identity Center](#human-access--iam-identity-center)
7. [Workload Identity and OIDC Federation](#workload-identity-and-oidc-federation)
8. [Data Perimeters](#data-perimeters)
9. [Tooling — IAM Access Analyzer](#tooling--iam-access-analyzer)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## The Full Evaluation Picture

Every request is evaluated against all applicable policy types. An **explicit deny anywhere wins**; otherwise every "ceiling" (SCP, RCP, boundary, session policy) must allow it, and some policy must actually grant it.

```mermaid
flowchart TD
    R["Request"] --> D{"Explicit Deny in<br/>any policy?"}
    D -- yes --> DENY["DENY"]
    D -- no --> S{"SCPs allow<br/>(principal's account)?"}
    S -- no --> DENY
    S -- yes --> RC{"RCPs allow<br/>(resource's account)?"}
    RC -- no --> DENY
    RC -- yes --> RB{"Resource-based policy<br/>grants it?"}
    RB -- "yes (same account)" --> ALLOW["ALLOW"]
    RB -- no --> B{"Permission boundary<br/>allows (if set)?"}
    B -- no --> DENY
    B -- yes --> SP{"Session policy<br/>allows (if set)?"}
    SP -- no --> DENY
    SP -- yes --> ID{"Identity-based policy<br/>grants it?"}
    ID -- yes --> ALLOW
    ID -- no --> IMPL["Implicit DENY"]
```

Simplified: the exact interplay between resource policies, boundaries and session policies has edge cases (see the official evaluation logic page). For **cross-account** requests, *both* sides must allow: the caller's identity policy **and** the resource policy (or the role's trust policy).

---

## Cross-Account Access

Two ways to let account A's workload use something in account B:

```mermaid
sequenceDiagram
    participant App as App in Account A<br/>(role: app-role)
    participant STS as AWS STS
    participant RoleB as Role in Account B<br/>(trust: A's app-role)
    participant S3 as S3 bucket in Account B
    Note over App,S3: Option 1 - assume a role in B
    App->>STS: AssumeRole(arn:...:B:role/reader)
    STS->>RoleB: Check trust policy (+ A's identity policy allows sts:AssumeRole)
    STS-->>App: Temporary credentials (as B's role)
    App->>S3: GetObject (as B's role)
    Note over App,S3: Option 2 - resource-based policy
    App->>S3: GetObject (as A's app-role)
    S3->>S3: Bucket policy allows A's role AND A's identity policy allows s3:GetObject
```

| | Assume role in target account | Resource-based policy |
|---|---|---|
| Caller identity at the resource | Target account's role | Caller's own role |
| Works for | Any service | Only services that support resource policies (S3, SQS, SNS, KMS, Lambda, Secrets Manager...) |
| Caller keeps its own permissions? | No (gives them up for the session) | Yes |
| Auditing | CloudTrail shows the assumed role session | CloudTrail shows the external principal |

Notes:
- **Role chaining** (assuming a role from an assumed role) caps the session at 1 hour.
- Prefer granting to a **specific role ARN** rather than `arn:aws:iam::ACCOUNT:root` (which delegates to every principal in that account that the account admin allows).
- Use `aws:PrincipalOrgID` in resource policies to allow "any principal in my organization" without listing account IDs.

---

## The Confused Deputy Problem

A third party (or AWS service) with access to many customers could be tricked into using its access to *your* role on behalf of someone else.

```mermaid
sequenceDiagram
    participant Attacker as Attacker (also a customer)
    participant Vendor as SaaS vendor (deputy)
    participant YourRole as Your IAM role
    Attacker->>Vendor: "Please use role arn:...:YOUR_ACCT:role/vendor"
    Vendor->>YourRole: AssumeRole (without ExternalId)
    YourRole-->>Vendor: Credentials - attacker now reads your data
    Note over Vendor,YourRole: Fix: trust policy requires sts:ExternalId<br/>that the vendor generates uniquely per customer
```

Mitigations:
- **Third parties**: require `sts:ExternalId` in the trust policy (unique per customer, generated by the vendor).
- **AWS services** acting on your behalf (for example SNS writing to your SQS queue): use `aws:SourceArn` / `aws:SourceAccount` conditions in resource policies.

---

## SCPs and RCPs

| | Service Control Policy (SCP) | Resource Control Policy (RCP) |
|---|---|---|
| Applies to | **Principals** (IAM users and roles) in member accounts | **Resources** in member accounts (supported services such as S3, STS, KMS, SQS, Secrets Manager) |
| Question it answers | "What can my identities do, at most?" | "Who can access my resources, at most?" |
| Typical guardrail | Deny leaving the organization, disabling CloudTrail, using unapproved regions | Deny access to resources from principals outside the organization |
| Grants permissions? | **Never** | **Never** |
| Management account | Not affected | Not affected |

```mermaid
flowchart TB
    ROOT["Org root<br/>SCP: deny leave-org, deny disable CloudTrail/GuardDuty"]
    ROOT --> SEC["Security OU"]
    ROOT --> WL["Workloads OU<br/>SCP: region allow-list<br/>RCP: deny non-org principals"]
    WL --> PROD["Prod OU<br/>SCP: deny IAM user creation,<br/>deny delete of backups"]
    WL --> DEV["Dev OU<br/>SCP: deny expensive instance types"]
    PROD --> A1["Account: payments-prod"]
    DEV --> A2["Account: payments-dev"]
```

Example SCP — deny use of regions outside an allow-list (with exceptions for global services):

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyOutsideApprovedRegions",
    "Effect": "Deny",
    "NotAction": ["iam:*", "organizations:*", "sts:*", "cloudfront:*", "route53:*", "support:*"],
    "Resource": "*",
    "Condition": {
      "StringNotEquals": { "aws:RequestedRegion": ["eu-west-1", "us-east-1"] }
    }
  }]
}
```

Best practices: test SCPs in a sandbox OU first, keep a break-glass path, use deny-list style (keep `FullAWSAccess` attached and add targeted denies), and manage them as code.

---

## ABAC — Attribute-Based Access Control

Instead of writing a policy per team or project (RBAC explosion), grant access when **tags match**.

```json
{
  "Effect": "Allow",
  "Action": ["ec2:StartInstances", "ec2:StopInstances"],
  "Resource": "*",
  "Condition": {
    "StringEquals": { "aws:ResourceTag/project": "${aws:PrincipalTag/project}" }
  }
}
```

```mermaid
flowchart LR
    U1["Alice<br/>tag project=apollo"] -->|allowed| R1["EC2<br/>tag project=apollo"]
    U1 -.->|denied| R2["EC2<br/>tag project=gemini"]
    U2["Bob<br/>tag project=gemini"] -->|allowed| R2
```

- Tags come from the principal (role tags, **session tags** passed from your IdP via Identity Center or SAML).
- Protect the tags: deny `ec2:CreateTags`/`DeleteTags` on the `project` key unless it matches the principal, and require tags at creation with `aws:RequestTag`.
- New projects need no new policies, only new tags. ABAC complements RBAC; most orgs use both.

---

## Human Access — IAM Identity Center

```mermaid
flowchart LR
    IDP["Corporate IdP<br/>(Okta, Entra ID, Google)"] -->|"SCIM sync users/groups<br/>+ SAML/OIDC sign-in"| IC["IAM Identity Center<br/>(management or delegated admin)"]
    IC -->|"Permission set: ReadOnly"| A1["Prod accounts"]
    IC -->|"Permission set: Developer"| A2["Dev accounts"]
    IC -->|"Permission set: BreakGlassAdmin<br/>(alerted, rarely used)"| A1
    DEVL["Engineer"] -->|"aws sso login / portal"| IC
```

- **Permission sets** become IAM roles in each assigned account; users get short-lived credentials.
- No IAM users for humans. Keep only a couple of break-glass mechanisms, monitored and alerted.
- Grant by **group**, not individual, and review assignments regularly.
- For just-in-time elevated access, add a temporary elevated-access workflow (approval + time-boxed assignment).

---

## Workload Identity and OIDC Federation

| Workload | Credential mechanism |
|---|---|
| EC2 | Instance profile (role via instance metadata, use IMDSv2) |
| ECS / Fargate | Task role (separate from the execution role used to pull images and read secrets) |
| EKS pods | **EKS Pod Identity** or IRSA (IAM roles for service accounts) |
| Lambda | Execution role |
| GitHub Actions, GitLab CI | **OIDC federation**: `AssumeRoleWithWebIdentity`, no stored keys |
| On-prem servers | IAM Roles Anywhere (X.509 certificates) |

GitHub Actions OIDC flow:

```mermaid
sequenceDiagram
    participant GH as GitHub Actions job
    participant OIDC as GitHub OIDC provider
    participant STS as AWS STS
    participant AWS as AWS APIs
    GH->>OIDC: Request ID token (aud=sts.amazonaws.com)
    OIDC-->>GH: JWT with sub=repo:org/app:ref:refs/heads/main
    GH->>STS: AssumeRoleWithWebIdentity(role, JWT)
    STS->>STS: Verify signature + trust policy conditions on aud and sub
    STS-->>GH: Temporary credentials (~1h)
    GH->>AWS: Deploy
```

The critical part is the trust policy condition. Pin `sub` to a specific repo and branch or environment; a wildcard like `repo:org/*` lets any repo in the org deploy to production.

```json
"Condition": {
  "StringEquals": {
    "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
    "token.actions.githubusercontent.com:sub": "repo:my-org/payments:environment:production"
  }
}
```

---

## Data Perimeters

Goal: **only trusted identities**, accessing **trusted resources**, from **expected networks**.

```mermaid
flowchart TB
    subgraph Perimeter["Data perimeter"]
        direction LR
        ID["Identity perimeter<br/>RCP + resource policies:<br/>aws:PrincipalOrgID = my org"]
        RES["Resource perimeter<br/>SCP + VPC endpoint policies:<br/>aws:ResourceOrgID = my org"]
        NET["Network perimeter<br/>SCP/RCP: aws:SourceVpce,<br/>aws:SourceIp (expected networks)"]
    end
    T1["Stolen credentials used<br/>from attacker laptop"] -.->|"blocked by network perimeter"| Perimeter
    T2["Insider copies data to<br/>personal S3 bucket"] -.->|"blocked by resource perimeter"| Perimeter
    T3["Public / external principal<br/>reads your bucket"] -.->|"blocked by identity perimeter"| Perimeter
```

| Perimeter | Control | Condition keys |
|---|---|---|
| Identity | RCPs, resource policies | `aws:PrincipalOrgID`, `aws:PrincipalIsAWSService` |
| Resource | SCPs, VPC endpoint policies | `aws:ResourceOrgID` |
| Network | SCPs, RCPs, resource policies | `aws:SourceVpc`, `aws:SourceVpce`, `aws:SourceIp`, `aws:ViaAWSService` |

Roll out carefully: AWS services acting on your behalf and legitimate third-party integrations need exceptions, so start in audit mode with CloudTrail analysis.

---

## Tooling — IAM Access Analyzer

- **External access findings**: resources (buckets, roles, KMS keys, queues...) shared outside your organization or account.
- **Unused access findings**: unused roles, access keys and permissions, to shrink toward least privilege.
- **Policy validation**: lint policies for errors and security warnings in CI.
- **Policy generation**: build a least-privilege policy from CloudTrail activity.
- **Custom policy checks**: fail a pull request if a policy grants new access or a sensitive action.

---

## Anti-Patterns

- IAM users with access keys for humans or CI.
- Trust policies that trust `arn:aws:iam::OTHER:root` when a specific role would do, or OIDC `sub` wildcards.
- Third-party roles without `ExternalId`.
- SCPs written as allow-lists without testing, locking teams out.
- Relying on SCPs to protect the management account (they don't apply to it); keep workloads out of it.
- ABAC with tags that the principal can change freely.
- Data perimeter rolled out in enforce mode on day one, breaking AWS service integrations.

---

## Interview Questions

1. **How does cross-account S3 access work?** Either the caller assumes a role in the bucket's account, or the bucket policy grants the caller's role and the caller's identity policy also allows it. Both sides must allow.
2. **SCP vs permission boundary vs RCP?** SCP: org-level ceiling for principals in an account/OU. Boundary: ceiling on one user or role (for delegated admin). RCP: org-level ceiling on resources. None grant access.
3. **What is the confused deputy problem?** A trusted intermediary is tricked into using its access for an attacker. Fix with `sts:ExternalId` for third parties, `aws:SourceArn`/`SourceAccount` for AWS services.
4. **How do you give CI access to AWS without secrets?** OIDC federation with a role whose trust policy pins `aud` and `sub` to the exact repo and environment.
5. **RBAC vs ABAC?** RBAC grants per role/team and grows with every project; ABAC matches principal and resource tags so new projects need only tags. Tags must be protected.
6. **How would you prevent data exfiltration to buckets outside your org?** SCP and VPC endpoint policies with `aws:ResourceOrgID`, plus network perimeter conditions.
7. **How do you move a large org to least privilege?** Identity Center permission sets, Access Analyzer unused-access findings, policy generation from CloudTrail, CI policy checks, and guardrails via SCPs.

---

## Navigation

**Related:**
- [IAM basics](./01-iam-policies.md)
- [Multi-account strategy](../accounts/01-multi-account-strategy.md)
- [KMS and Secrets Manager](../security/01-kms-and-secrets-manager.md)
- [VPC connectivity and hybrid](../networking/02-vpc-connectivity-and-hybrid.md)
- [Zero trust and threat modeling](../../03-architecture/system-design/18-zero-trust-and-threat-modeling.md)

## Further reading

- [Policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html) (official docs)
- [Cross-account policy evaluation logic](https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic-cross-account.html) (official docs)
- [The confused deputy problem](https://docs.aws.amazon.com/IAM/latest/UserGuide/confused-deputy.html) (official docs)
- [Service control policies (SCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) (official docs)
- [Resource control policies (RCPs)](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_rcps.html) (official docs)
- [What is ABAC for AWS?](https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction_attribute-based-access-control.html) (official docs)
- [What is IAM Identity Center?](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html) (official docs)
- [Configuring OpenID Connect in Amazon Web Services](https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/configuring-openid-connect-in-amazon-web-services) (GitHub docs)
- [Building a data perimeter on AWS](https://docs.aws.amazon.com/whitepapers/latest/building-a-data-perimeter-on-aws/building-a-data-perimeter-on-aws.html) (AWS whitepaper)
- [Using IAM Access Analyzer](https://docs.aws.amazon.com/IAM/latest/UserGuide/what-is-access-analyzer.html) (official docs)
