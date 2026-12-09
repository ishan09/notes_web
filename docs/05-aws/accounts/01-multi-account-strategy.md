# AWS Multi-Account Strategy — Organizations, SCPs and Landing Zones

> **Before You Start**: Read [IAM](../iam/01-iam-policies.md) so roles, policies and policy evaluation are familiar.

**In 3 sentences**:
- An **AWS account is the strongest isolation boundary** (security, quota, billing, blast radius), so serious environments use many accounts grouped under **AWS Organizations**.
- **Service Control Policies (SCPs)** set the maximum permissions an account can ever have; **IAM Identity Center** gives people federated access; **Control Tower** automates a baseline landing zone.
- The goal is guardrails that are on by default so teams move fast without being able to break shared security or cost controls.

---

## Table of Contents

1. [Why Multiple Accounts](#why-multiple-accounts)
2. [AWS Organizations and OUs](#aws-organizations-and-ous)
3. [Typical Account Layout](#typical-account-layout)
4. [SCPs — Guardrails](#scps--guardrails)
5. [Identity and Access](#identity-and-access)
6. [Landing Zone and Control Tower](#landing-zone-and-control-tower)
7. [Networking Across Accounts](#networking-across-accounts)
8. [Logging, Security and Cost](#logging-security-and-cost)
9. [Anti-Patterns](#anti-patterns)
10. [Interview Questions](#interview-questions)

---

## Why Multiple Accounts

- **Blast radius**: a compromised or misconfigured account is contained.
- **Isolation of environments**: prod separate from dev/test with different permissions.
- **Quotas**: service limits are per account/region, so noisy workloads don't starve others.
- **Billing and ownership**: costs map cleanly to teams or products.
- **Compliance**: regulated workloads get their own tightly controlled account.

---

## AWS Organizations and OUs

- **Organization**: the root, with one management account.
- **Organizational Units (OUs)**: a hierarchy of groups of accounts; policies attach to the root, an OU or an account and are inherited.
- **Consolidated billing** plus shared discounts (Savings Plans, Reserved Instances) across accounts.
- Keep the **management account almost empty**: no workloads, minimal access. It is the highest-privilege account.

---

## Typical Account Layout

```mermaid
flowchart TD
    ROOT["Organization root<br/>(management account)"] --> SEC["Security OU"]
    ROOT --> INF["Infrastructure OU"]
    ROOT --> WL["Workloads OU"]
    ROOT --> SB["Sandbox OU"]
    SEC --> LOG["log-archive"]
    SEC --> ST["security-tooling"]
    INF --> NET["network"]
    INF --> SS["shared-services"]
    WL --> PROD["Prod OU<br/>one account per app"]
    WL --> NP["Non-prod OU<br/>dev / staging"]
```

Common split: one account per **workload per environment**, so a team's prod and dev are different accounts.

---

## SCPs — Guardrails

```mermaid
flowchart LR
    R["API request in an account"] --> S{"Allowed by every SCP<br/>(root, OU, account)?"}
    S -- no --> DENY["Denied"]
    S -- yes --> I{"Allowed by IAM identity<br/>/ resource policy?"}
    I -- no --> DENY
    I -- yes --> OK["Allowed"]
```


Service Control Policies limit what accounts in an OU can do. They **never grant** permissions; they only set the ceiling. An action needs an allow in IAM **and** to be permitted by every SCP above it.

Typical guardrails:
- Deny leaving the organization.
- Deny disabling CloudTrail, GuardDuty or Config.
- Restrict usage to approved **regions**.
- Deny creating IAM users with long-lived access keys.
- Require encryption or deny public S3 buckets (together with S3 Block Public Access).

SCPs do not apply to the management account, which is another reason to keep it empty. Test SCPs in a sandbox OU first, since a bad deny can lock out a whole OU.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "DenyOutsideApprovedRegions",
    "Effect": "Deny",
    "NotAction": ["iam:*", "organizations:*", "support:*", "sts:*"],
    "Resource": "*",
    "Condition": {
      "StringNotEquals": { "aws:RequestedRegion": ["eu-west-1", "us-east-1"] }
    }
  }]
}
```

---

## Identity and Access

```mermaid
sequenceDiagram
    participant U as Engineer
    participant SSO as IAM Identity Center
    participant STS as AWS STS
    participant A as Target account role
    U->>SSO: Sign in (IdP + MFA)
    SSO->>U: Permission set for account
    U->>STS: AssumeRole (trust policy checked)
    STS->>U: Short-lived credentials
    U->>A: API calls (logged to CloudTrail)
```


- Use **IAM Identity Center** (SSO) with your identity provider; people get short-lived credentials through **permission sets** per account.
- Avoid IAM users and long-lived keys. Workloads use **roles**.
- Cross-account access uses `sts:AssumeRole` with a trust policy naming the other account, scoped with conditions (for example an external ID for third parties).
- Break-glass access to the management account is rare, audited and MFA-protected.

---

## Landing Zone and Control Tower

A **landing zone** is the pre-configured multi-account baseline: accounts, OUs, logging, identity, guardrails.

- **AWS Control Tower** builds and governs one: creates the log archive and audit accounts, applies preventive (SCP-based) and detective (Config-based) controls, and offers **Account Factory** to vend new accounts.
- **Account vending** should be automated and self-service: a new team gets a baselined account in minutes, not a ticket queue.
- Manage the baseline as code (for example Terraform or Control Tower customizations); see [Terraform](../../06-devops/iac/01-terraform.md).

---

## Networking Across Accounts

- Central **network account** with **Transit Gateway** connecting VPCs and on-premises.
- Share subnets with **AWS RAM** where a shared VPC model fits, or give each account its own VPC and connect via Transit Gateway/PrivateLink.
- Plan non-overlapping CIDR ranges up front; fixing overlap later is painful. See [VPC networking](../networking/01-vpc-networking.md).

---

## Logging, Security and Cost

- **Organization-wide CloudTrail** delivering to a log-archive account with restricted write/delete.
- **AWS Config**, **GuardDuty**, **Security Hub** with a delegated administrator in the security account.
- **Budgets and cost allocation tags** per account; alerts for anomalies.
- Treat the log-archive and security accounts as the evidence chain: workload account admins must not be able to alter them.

---

## Anti-Patterns

- One giant account for everything.
- Running workloads in the management account.
- IAM users with long-lived keys shared across people.
- SCPs applied straight to production without testing.
- No account vending, so teams share accounts to avoid friction.
- Overlapping VPC CIDRs across accounts.
- Logs stored in the same account that can be compromised.

---

## Interview Questions

1. **Why multiple accounts?** Isolation of blast radius, quotas, billing, compliance and permissions.
2. **SCP vs IAM policy?** IAM policies grant; SCPs define the maximum allowed. Both must permit an action.
3. **How would you onboard a new team?** Vend an account from Account Factory into the right OU, with baseline logging, guardrails, SSO permission sets and network attachment, all as code.
4. **How do you let a CI pipeline deploy into prod?** The pipeline's role in a tooling account assumes a tightly scoped deploy role in the prod account, with short-lived credentials.
5. **What belongs in the management account?** Almost nothing: Organizations, billing and Control Tower administration.

---

## Further reading

- [AWS Organizations User Guide](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_introduction.html) (official docs)
- [Service control policies](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html) (official docs)
- [Organizing Your AWS Environment Using Multiple Accounts](https://docs.aws.amazon.com/whitepapers/latest/organizing-your-aws-environment/organizing-your-aws-environment.html) (whitepaper)
- [AWS Control Tower User Guide](https://docs.aws.amazon.com/controltower/latest/userguide/what-is-control-tower.html) (official docs)
- [IAM Identity Center User Guide](https://docs.aws.amazon.com/singlesignon/latest/userguide/what-is.html) (official docs)
- [AWS Security Reference Architecture](https://docs.aws.amazon.com/prescriptive-guidance/latest/security-reference-architecture/welcome.html) (official docs)
