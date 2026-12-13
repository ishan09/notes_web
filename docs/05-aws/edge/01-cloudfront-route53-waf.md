# AWS Edge — CloudFront, Route 53, WAF and Shield

> **Before You Start**: Know how DNS, HTTP caching and TLS work. See [networking fundamentals](../../03-architecture/system-design/04-networking-fundamentals.md) and [performance and latency](../../03-architecture/system-design/05-performance-latency.md).

**In 3 sentences**:
- **Route 53** answers DNS queries and decides *which endpoint* a user goes to (by weight, latency, geography or health); **CloudFront** is the CDN that terminates TLS close to the user, caches content and forwards misses to your origins.
- **AWS WAF** filters HTTP requests (managed rule groups, rate limits, bot control) on CloudFront, ALB or API Gateway, and **Shield** protects against DDoS (Standard is automatic and free; Advanced adds response team support and cost protection).
- A typical production front door is Route 53 → CloudFront (+ WAF) → private S3 via Origin Access Control and an ALB or API Gateway for dynamic requests.

---

## Table of Contents

1. [The Front Door Architecture](#the-front-door-architecture)
2. [Route 53](#route-53)
3. [CloudFront](#cloudfront)
4. [Caching Strategy](#caching-strategy)
5. [Edge Compute — CloudFront Functions vs Lambda@Edge](#edge-compute--cloudfront-functions-vs-lambdaedge)
6. [WAF and Shield](#waf-and-shield)
7. [Anti-Patterns](#anti-patterns)
8. [Interview Questions](#interview-questions)

---

## The Front Door Architecture

```mermaid
flowchart LR
    U["User"] -->|"1. DNS: app.example.com"| R53["Route 53<br/>(alias record)"]
    R53 -->|"2. nearest edge"| CF["CloudFront edge<br/>TLS + cache"]
    WAF["AWS WAF<br/>+ Shield"] -. inspects .- CF
    CF -->|"/static/* (cache miss)"| S3["S3 bucket<br/>(private, OAC only)"]
    CF -->|"/api/*"| ALB["ALB / API Gateway"]
    ALB --> APP["ECS / Lambda"]
```

Why put CloudFront in front even for dynamic APIs:
- TLS handshake happens close to the user; traffic then rides AWS's backbone with persistent origin connections.
- One place for WAF, DDoS absorption, security headers and caching of anything cacheable.
- Origins (S3, ALB) can be locked down so they only accept traffic from CloudFront.

---

## Route 53

| Routing policy | Behaviour | Use case |
|---|---|---|
| Simple | One answer (can be multiple values, random order) | Single endpoint |
| Weighted | Split by weight (for example 90/10) | Canary, blue/green, A/B |
| Latency | Answer from the region with lowest latency for the user | Multi-region active-active |
| Failover | Primary unless its health check fails, then secondary | Active-passive DR |
| Geolocation | By user's continent/country/state | Compliance, localization |
| Geoproximity | By distance with adjustable bias | Shift traffic between regions |
| Multivalue answer | Up to 8 healthy records | Simple client-side load spreading |
| IP-based | By client CIDR | Route known networks/ISPs |

```mermaid
flowchart TD
    Q["Query: api.example.com"] --> HC{"Primary region<br/>health check OK?"}
    HC -- yes --> P["us-east-1 ALB"]
    HC -- no --> S["eu-west-1 ALB<br/>(failover)"]
```

Key facts:
- **Alias records** point to AWS resources (CloudFront, ALB, S3 website, API Gateway), work at the zone apex (`example.com`), and alias queries to AWS resources are free.
- **Health checks** can check endpoints, other health checks (calculated) or CloudWatch alarms.
- **TTL matters for failover**: clients and resolvers cache answers; low TTLs make DNS failover faster at the cost of more queries.
- **Private hosted zones** serve internal names inside VPCs.
- Enable **DNSSEC signing** for public zones where required, and protect the domain registration (registrar lock).

---

## CloudFront

Core building blocks:

| Concept | What it does |
|---|---|
| **Distribution** | The CDN configuration with one or more domains (alternate domain names) |
| **Origin** | Where misses go: S3, ALB, API Gateway, any HTTP server, or an origin group for failover |
| **Behavior** | Path pattern (`/api/*`, `/static/*`, default `*`) → origin + cache policy + functions |
| **Cache policy** | What forms the cache key (headers, cookies, query strings) and TTLs |
| **Origin request policy** | What is forwarded to the origin *without* being in the cache key |
| **Response headers policy** | Adds security headers (HSTS, CSP, X-Content-Type-Options) and CORS |
| **Origin Access Control (OAC)** | Lets CloudFront sign requests to a private S3 bucket; replaces the legacy OAI |
| **Origin Shield** | An extra regional caching layer that collapses misses before they hit the origin |

```mermaid
sequenceDiagram
    participant U as User
    participant E as Edge location
    participant RC as Regional edge cache /<br/>Origin Shield
    participant O as Origin (S3 / ALB)
    U->>E: GET /static/app.js
    alt cache hit at edge
        E-->>U: 200 (X-Cache: Hit from cloudfront)
    else miss
        E->>RC: forward
        alt hit in regional cache
            RC-->>E: object
        else miss
            RC->>O: GET (signed via OAC for S3)
            O-->>RC: 200 + Cache-Control
        end
        E-->>U: 200 (X-Cache: Miss from cloudfront)
    end
```

Other features to know:
- **TLS certificates** for CloudFront come from **ACM in us-east-1**, regardless of where your origins are.
- **Signed URLs / signed cookies** for private content (paid downloads, per-user media).
- **Origin groups** fail over to a secondary origin on specific error codes.
- **Invalidations** remove cached objects but are slow and limited in volume; prefer **versioned file names** (`app.3f9c1.js`) so you never need them for releases.
- Protect ALB origins: allow only CloudFront's managed prefix list in the ALB security group and/or check a secret custom header (or use VPC origins to keep the ALB private).

---

## Caching Strategy

```mermaid
flowchart TD
    A{"Content type?"} -->|"Hashed static assets<br/>(js, css, images)"| L["Cache-Control: max-age=31536000, immutable<br/>versioned file names"]
    A -->|"HTML entry page"| H["Short TTL (seconds-minutes)<br/>or no-cache + revalidate"]
    A -->|"Public API GET<br/>(same for everyone)"| P["Short TTL, cache key = path + needed query params"]
    A -->|"Personalized / authenticated"| N["Don't cache (CachingDisabled)<br/>or cache by user-scoped key carefully"]
```

Rules of thumb:
- **Keep the cache key minimal.** Every header, cookie or query string you add splits the cache and lowers the hit ratio. Forward extra values to the origin with an origin request policy instead.
- Let the **origin set `Cache-Control`**; use cache policy min/max TTLs as bounds.
- Watch the **cache hit ratio** and origin request count in CloudFront metrics.
- Never cache responses that depend on `Authorization` unless the key includes it, or one user's data leaks to another.

---

## Edge Compute — CloudFront Functions vs Lambda@Edge

| | CloudFront Functions | Lambda@Edge |
|---|---|---|
| Runtime | Lightweight JavaScript | Node.js, Python |
| Runs at | Edge locations (viewer request/response only) | Regional edge caches (viewer and origin events) |
| Latency/scale | Sub-millisecond, very high request rates | Milliseconds, lower scale |
| Network / body access | No network calls, no request body | Network calls, can read body (limits apply) |
| Cost | Very low | Higher |
| Use for | Header manipulation, URL rewrites/redirects, simple auth token checks, A/B bucketing | Calling external services, origin selection, image transformation, complex auth |

There is also **CloudFront KeyValueStore** for low-latency key-value lookups from CloudFront Functions (for example, redirect tables or feature flags).

---

## WAF and Shield

```mermaid
flowchart LR
    REQ["Incoming request"] --> ACL["Web ACL (ordered rules)"]
    ACL --> R1["AWS managed rules<br/>(Core rule set, known bad inputs,<br/>SQLi, IP reputation)"]
    R1 --> R2["Rate-based rule<br/>(e.g. per IP on /login)"]
    R2 --> R3["Custom rules<br/>(geo, headers, size)"]
    R3 --> R4["Bot Control /<br/>Fraud control (optional)"]
    R4 --> DEC{"Action"}
    DEC -->|Allow| ORIGIN["Origin"]
    DEC -->|Block| B403["403"]
    DEC -->|"CAPTCHA / Challenge"| CH["Challenge page"]
    DEC -->|Count| LOG["Log only (tuning)"]
```

- Attach WAF web ACLs to CloudFront, ALB, API Gateway, AppSync or Cognito.
- Start new rules in **Count** mode, review logs, then switch to Block.
- **Rate-based rules** are cheap protection for login, signup and expensive endpoints.
- WAF is not a substitute for secure code; see [secure coding standards](../../12-security/01-secure-coding-standards-at-scale.md).

| | Shield Standard | Shield Advanced |
|---|---|---|
| Cost | Free, automatic | Paid subscription |
| Protects | Common L3/L4 attacks on all AWS customers | Enhanced detection for specified resources, L7 with WAF |
| Extras | — | Shield Response Team, cost protection for scaling during attacks, health-based detection |

---

## Anti-Patterns

- S3 bucket made public for a website instead of private + OAC.
- ALB origin reachable directly from the internet, bypassing CloudFront and WAF.
- Forwarding all headers/cookies/query strings, giving a near-zero cache hit ratio.
- Relying on invalidations for every deploy instead of versioned assets.
- Caching authenticated responses with a cache key that ignores the user.
- Long DNS TTLs on records you plan to fail over.
- ACM certificate requested in the wrong region for CloudFront.
- WAF rules switched straight to Block without a Count period.

---

## Interview Questions

1. **How does a request reach your app through the edge?** DNS (Route 53 alias) → nearest CloudFront edge (TLS, WAF, cache) → regional cache → origin (S3 via OAC or ALB/API Gateway).
2. **How do you serve a private S3 bucket through CloudFront?** Origin Access Control with a bucket policy that allows only the distribution (`AWS:SourceArn`); block all public access on the bucket.
3. **Your cache hit ratio is 10%. What do you check?** Cache key (headers, cookies, query strings), origin `Cache-Control`, TTL bounds, unversioned assets, too many unique URLs.
4. **How do you deploy a new frontend without stale content?** Hashed asset names with long TTL, short TTL or revalidation for `index.html`.
5. **Route 53 latency vs geolocation routing?** Latency picks the fastest region by measured latency; geolocation picks by the user's location (compliance, content rules).
6. **CloudFront Functions vs Lambda@Edge?** Functions for tiny, very fast header/URL logic at the edge; Lambda@Edge for network calls, body access and origin events.
7. **How do you protect a login endpoint from credential stuffing?** WAF rate-based rules, managed IP reputation and bot control or account-takeover prevention, plus MFA and lockout logic in the app.

---

## Navigation

**Related:**
- [VPC connectivity and hybrid](../networking/02-vpc-connectivity-and-hybrid.md)
- [S3 and Glacier](../storage/01-s3-and-glacier.md)
- [Scalability patterns](../../03-architecture/system-design/02-scalability-patterns.md)
- [Disaster recovery](../../03-architecture/system-design/17-disaster-recovery.md)

## Further reading

- [What is Amazon CloudFront?](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Introduction.html) (official docs)
- [Restrict access to an Amazon S3 origin (OAC)](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html) (official docs)
- [Controlling the cache key with cache policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-the-cache-key.html) (official docs)
- [Differences between CloudFront Functions and Lambda@Edge](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/edge-functions-choosing.html) (official docs)
- [Choosing a Route 53 routing policy](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html) (official docs)
- [Choosing between alias and non-alias records](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias.html) (official docs)
- [What is AWS WAF?](https://docs.aws.amazon.com/waf/latest/developerguide/waf-chapter.html) (official docs)
- [AWS Shield](https://docs.aws.amazon.com/waf/latest/developerguide/shield-chapter.html) (official docs)
- [AWS Best Practices for DDoS Resiliency](https://docs.aws.amazon.com/whitepapers/latest/aws-best-practices-ddos-resiliency/welcome.html) (AWS whitepaper)
