# AWS KMS and Secrets Manager — Keys and Secrets

> **Before You Start**: Read [IAM](../iam/01-iam-policies.md) (policy evaluation) because KMS adds its own **key policy** layer on top of it.

**In 3 sentences**:
- **KMS** creates and protects encryption keys that never leave the service in plaintext; services and your code ask KMS to encrypt, decrypt or generate **data keys** (envelope encryption).
- **Secrets Manager** stores credentials and other secrets, encrypts them with KMS, versions them and can **rotate** them automatically.
- Together they remove secrets from code and config and give you audited, least-privilege access to both keys and secrets.

---

## Table of Contents

1. [KMS Key Types](#kms-key-types)
2. [Envelope Encryption](#envelope-encryption)
3. [Key Policies and Access](#key-policies-and-access)
4. [Key Lifecycle](#key-lifecycle)
5. [Secrets Manager](#secrets-manager)
6. [Rotation](#rotation)
7. [Secrets Manager vs Parameter Store](#secrets-manager-vs-parameter-store)
8. [Putting It Together](#putting-it-together)
9. [Anti-Patterns](#anti-patterns)
10. [Interview Questions](#interview-questions)

---

## KMS Key Types

| Type | Who controls | Notes |
|---|---|---|
| AWS owned keys | AWS | Invisible to you, no audit or control |
| AWS managed keys (`aws/s3`, `aws/rds`, ...) | AWS, per service | Rotated automatically, policy not editable |
| **Customer managed keys** | You | Own the key policy, rotation, grants, cross-account use, deletion |

Key kinds: **symmetric** (default, AES-256; used by most AWS services) and **asymmetric** (RSA/ECC for sign/verify or encrypt). **Multi-Region keys** share key material across Regions for cross-Region decrypt (DR, global tables). KMS keys are regional.

---

## Envelope Encryption

KMS directly encrypts only small payloads (about 4 KB). For larger data you encrypt with a **data key** and protect that data key with KMS.

```mermaid
sequenceDiagram
    participant App as Application
    participant K as KMS
    participant S as Storage (S3, EBS, ...)
    App->>K: GenerateDataKey(KMS key id)
    K-->>App: Plaintext data key + encrypted data key
    App->>App: Encrypt data locally with plaintext key
    App->>S: Store ciphertext + encrypted data key
    App->>App: Discard plaintext key
    Note over App,S: Later: read ciphertext + encrypted key
    App->>K: Decrypt(encrypted data key)
    K-->>App: Plaintext data key
    App->>App: Decrypt data
```

Why: the master key stays in KMS, bulk encryption is fast and local, and each object can have its own data key. AWS services (S3 SSE-KMS, EBS, RDS) do this for you; the **AWS Encryption SDK** helps in your own code.

Use an **encryption context** (non-secret key/value pairs) on encrypt and decrypt: it binds ciphertext to its purpose and shows up in CloudTrail.

---

## Key Policies and Access

Every KMS key has a **key policy**; it is the primary access control (unlike most AWS resources).

```mermaid
flowchart TD
    R["Request: kms:Decrypt on key"] --> K{"Key policy allows<br/>principal or delegates to IAM?"}
    K -- "no" --> D["Denied"]
    K -- "yes" --> I{"IAM policy (if delegated)<br/>or grant allows it?"}
    I -- "no" --> D
    I -- "yes" --> S{"SCPs and other<br/>boundaries allow?"}
    S -- "no" --> D
    S -- "yes" --> OK["Allowed and logged in CloudTrail"]
```

- The default key policy delegates to IAM by allowing the account root; then IAM policies can grant access. Remove that delegation only deliberately, or you can lock yourself out.
- **Separate duties**: key administrators (manage the key) differ from key users (use it to encrypt/decrypt).
- **Grants** give temporary, programmatic permission (used by services such as EBS).
- **Cross-account**: allow the other account in the key policy **and** grant its IAM principals access in their account.
- Restrict with conditions such as `kms:ViaService` and `kms:EncryptionContext:*`.

---

## Key Lifecycle

- **Automatic rotation** for customer managed symmetric keys (new key material on a schedule; old material is retained so existing ciphertext still decrypts). Imported or asymmetric keys have different rotation rules.
- **Deletion** has a mandatory waiting period (7 to 30 days) because deleting a key makes all its ciphertext unrecoverable. Prefer **disabling** first and alarm on `ScheduleKeyDeletion`.
- **Aliases** (`alias/app-prod`) let you swap the underlying key without code changes.
- Monitor use through **CloudTrail**; every encrypt/decrypt is logged.

---

## Secrets Manager

Stores secrets (database credentials, API keys, OAuth tokens) as encrypted values.

- Encrypted with a KMS key (default `aws/secretsmanager` or your own customer managed key).
- **Versions and staging labels**: `AWSCURRENT`, `AWSPREVIOUS`, `AWSPENDING` enable safe rotation and rollback.
- **Resource policies** and IAM control who can read; use a customer managed key to add a second control point.
- **Multi-Region replication** for DR.
- Retrieve at runtime with the SDK and **cache** the value (client-side caching libraries exist) rather than calling on every request.
- Integrates natively with RDS/Aurora, Redshift and DocumentDB for credentials.
- Never log secrets or put them in environment variables baked into images; fetch with the workload's role.

---

## Rotation

```mermaid
flowchart LR
    A["Rotation schedule<br/>or manual trigger"] --> B["createSecret<br/>new value as AWSPENDING"]
    B --> C["setSecret<br/>apply to database / service"]
    C --> D["testSecret<br/>verify it works"]
    D --> E["finishSecret<br/>AWSPENDING becomes AWSCURRENT"]
    D -. "fails" .-> F["Keep AWSCURRENT,<br/>alarm"]
```

- A rotation **Lambda** runs these four steps; AWS provides templates for common databases, and **managed rotation** exists for some services.
- Applications must tolerate a rotated credential: re-fetch on authentication failure, or use the **alternating users** strategy so the previous credentials remain valid briefly.
- Prefer **short-lived credentials** (IAM roles, IAM database authentication) where you can; rotation is for secrets that must exist.

---

## Secrets Manager vs Parameter Store

| | Secrets Manager | SSM Parameter Store |
|---|---|---|
| Purpose | Secrets that need rotation | Config values and simple secrets |
| Rotation | Built-in | None built-in |
| Encryption | Always (KMS) | Optional (`SecureString`) |
| Cost | Per secret + API calls | Standard tier is free; advanced tier costs |
| Cross-Region replication | Yes | No native replication |

Rule of thumb: Parameter Store for plain config and low-risk values; Secrets Manager for database credentials and anything that must rotate or replicate.

---

## Putting It Together

```mermaid
flowchart LR
    SVC["Service (ECS task / Lambda)<br/>IAM role"] -- "GetSecretValue" --> SM["Secrets Manager"]
    SM -- "Decrypt via KMS" --> KMS["KMS key<br/>(customer managed)"]
    SVC --> DB[("RDS / Aurora")]
    SM -. "scheduled rotation" .-> DB
    SVC -- "S3 SSE-KMS" --> S3[("S3 bucket")]
    S3 -- "GenerateDataKey / Decrypt" --> KMS
    KMS -. "every call" .-> CT["CloudTrail audit"]
```

---

## Anti-Patterns

- Secrets in source control, container images or plaintext environment variables.
- Long-lived shared access keys instead of roles.
- One KMS key for every workload and environment.
- Granting `kms:*` or `secretsmanager:*` on `*`.
- Scheduling key deletion without a recovery review.
- Reading a secret from Secrets Manager on every request instead of caching.
- Rotation enabled but applications that cache credentials forever.
- Using AWS managed keys where you need cross-account sharing or granular control.

---

## Interview Questions

1. **What is envelope encryption and why use it?** Encrypt data with a data key, protect the data key with a KMS key. Keeps bulk crypto local, limits KMS calls and keeps the master key inside KMS.
2. **Key policy vs IAM policy?** The key policy is mandatory and primary; IAM only applies if the key policy delegates to IAM. Cross-account needs both sides.
3. **How do you rotate a database password without downtime?** Secrets Manager rotation with the alternating-users strategy and clients that re-fetch on auth failure.
4. **What happens if a KMS key is deleted?** Everything encrypted under it becomes unrecoverable, hence the waiting period; disable first and monitor.
5. **Secrets Manager or Parameter Store?** Secrets Manager for rotating credentials and replication; Parameter Store for config and cheap simple secrets.
6. **How do you let another account decrypt your S3 data?** Allow its principals in the key policy and grant them `kms:Decrypt` in their IAM policy, plus bucket access.

---

## Further reading

- [AWS KMS overview](https://docs.aws.amazon.com/kms/latest/developerguide/overview.html) (official docs)
- [AWS KMS concepts](https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html) (official docs)
- [Key policies in AWS KMS](https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html) (official docs)
- [Rotating KMS keys](https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html) (official docs)
- [Multi-Region keys](https://docs.aws.amazon.com/kms/latest/developerguide/multi-region-keys-overview.html) (official docs)
- [What is AWS Secrets Manager?](https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html) (official docs)
- [Rotating secrets](https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotating-secrets.html) (official docs)
- [Secrets Manager best practices](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html) (official docs)
- [AWS Encryption SDK concepts](https://docs.aws.amazon.com/encryption-sdk/latest/developer-guide/concepts.html) (official docs)
