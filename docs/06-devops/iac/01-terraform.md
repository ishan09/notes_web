# Infrastructure as Code with Terraform

Infrastructure as Code (IaC) defines infrastructure in versioned, reviewable files so environments are reproducible, auditable, and recoverable (a key piece of disaster recovery and cloud-native practice).

## Why IaC

- Repeatable environments (dev, staging, production, DR region).
- Peer review, history, and rollback through version control.
- Drift detection: compare declared vs actual state.
- Faster, safer provisioning and recovery.

## Terraform core concepts

```mermaid
flowchart LR
    CODE["Configuration (.tf)<br/>desired state"] --> PLAN["terraform plan<br/>diff vs state"]
    STATE[("State<br/>remote backend + lock")] --> PLAN
    PLAN --> APPLY["terraform apply"]
    APPLY --> CLOUD["Cloud resources<br/>(via providers)"]
    APPLY --> STATE
```


| Concept | Meaning |
|---|---|
| Provider | Plugin that talks to an API (aws, azurerm, google, kubernetes) |
| Resource | An infrastructure object managed by Terraform |
| Data source | Read-only lookup of existing information |
| Variable / Output | Inputs and exported values of a module |
| Module | Reusable, parameterized group of resources |
| State | Mapping between configuration and real resources |
| Plan / Apply | Preview changes, then execute them |

## Example

```hcl
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  backend "s3" {
    bucket         = "acme-tf-state"
    key            = "prod/network/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "tf-locks"
    encrypt        = true
  }
}

variable "env" { type = string }

resource "aws_s3_bucket" "logs" {
  bucket = "acme-${var.env}-logs"
}

resource "aws_s3_bucket_versioning" "logs" {
  bucket = aws_s3_bucket.logs.id
  versioning_configuration { status = "Enabled" }
}

output "logs_bucket" { value = aws_s3_bucket.logs.bucket }
```

Workflow: `terraform fmt`, `terraform validate`, `terraform plan -out=tfplan`, review, `terraform apply tfplan`.

## State management

- Use a **remote backend** with locking (S3 plus a lock table, or Terraform Cloud) so teams do not corrupt state.
- State can contain secrets: encrypt it, restrict access, never commit it.
- Split state by blast radius (network, data, per-service) rather than one giant state file.
- Use `terraform import` or import blocks to adopt existing resources; avoid manual changes (drift).

## Structuring code

- **Modules** for reusable patterns (VPC, service, database); version them and pin versions.
- **Environments**: separate directories or workspaces with distinct state per environment, sharing modules.
- Keep modules small and opinionated; expose only needed variables.
- Prefer composition over deeply nested modules.

## CI/CD for infrastructure

```mermaid
flowchart LR
    PR["Pull request"] --> FMT["fmt, validate, lint,<br/>security scan"]
    FMT --> PLAN["terraform plan<br/>posted to PR"]
    PLAN --> REV{"Human review<br/>approved?"}
    REV -- no --> PR
    REV -- yes --> MERGE["Merge to main"]
    MERGE --> APPLY["terraform apply<br/>(pipeline role)"]
```


1. Pull request runs `fmt`, `validate`, linting (tflint), policy checks, and `plan`; the plan is posted for review.
2. Merge triggers `apply` through a pipeline with approvals for production.
3. Use short-lived cloud credentials via OIDC rather than stored keys.
4. Policy as code (OPA/Conftest, Sentinel, Checkov) enforces rules such as "no public buckets", "encryption required", "required tags".
5. Scheduled drift detection alerts when reality differs from code.

## Security practices

- Least-privilege roles for the pipeline; separate plan (read) and apply (write) permissions.
- No secrets in code or variables files; reference a secret manager and mark outputs as sensitive.
- Scan configurations for misconfigurations before apply.
- Protect critical resources with `prevent_destroy` and deletion protection.

## Terraform vs alternatives

| Tool | Notes |
|---|---|
| Terraform / OpenTofu | Declarative, multi-cloud, large ecosystem; OpenTofu is the open-source fork |
| CloudFormation | AWS-native, deep integration, no multi-cloud |
| Pulumi / CDK | General-purpose languages; more flexible, easier to over-engineer |
| Ansible | Configuration management and orchestration; procedural-leaning |
| Crossplane | Kubernetes-native control plane for provisioning cloud resources |

## Common pitfalls

- Manual console changes causing drift.
- One monolithic state file with a huge blast radius.
- Unpinned provider or module versions causing surprise changes.
- Applying without reviewing the plan; destructive changes hidden in a large diff.
- Secrets stored in plain-text state with open access.

## Interview talking points

- How you structure Terraform for multiple environments and teams.
- How you protect and recover state.
- How IaC supports disaster recovery and compliance.
- How you roll out infrastructure changes safely.

## Further reading

- [Terraform documentation](https://developer.hashicorp.com/terraform/docs) (official docs)
- [Terraform: State](https://developer.hashicorp.com/terraform/language/state) (official docs)
- [Terraform: Modules](https://developer.hashicorp.com/terraform/language/modules) (official docs)
- [Terraform Registry](https://registry.terraform.io/) (registry)
