# AWS VPC Connectivity — Peering, Transit Gateway, PrivateLink and Hybrid

> **Before You Start**: Read [VPC networking basics](./01-vpc-networking.md) (subnets, route tables, NAT, security groups) and the [multi-account strategy](../accounts/01-multi-account-strategy.md). Once you have more than one VPC or account, connectivity becomes an architecture decision.

**In 3 sentences**:
- **VPC peering** links two VPCs one-to-one; **Transit Gateway** is a regional hub that connects many VPCs and on-prem networks; **PrivateLink** exposes one *service* (not a whole network) privately to consumers, even with overlapping CIDRs.
- **VPC endpoints** let private subnets reach AWS services without a NAT gateway: free **gateway endpoints** for S3 and DynamoDB, paid **interface endpoints** for most other services.
- Hybrid connectivity is **Site-to-Site VPN** (fast to set up, over the internet) or **Direct Connect** (dedicated private link, predictable latency), usually with VPN as backup, plus **Route 53 Resolver endpoints** so DNS works in both directions.

---

## Table of Contents

1. [Which Option When](#which-option-when)
2. [VPC Peering](#vpc-peering)
3. [Transit Gateway](#transit-gateway)
4. [PrivateLink and VPC Endpoints](#privatelink-and-vpc-endpoints)
5. [Hybrid Connectivity — VPN and Direct Connect](#hybrid-connectivity--vpn-and-direct-connect)
6. [Hybrid DNS with Route 53 Resolver](#hybrid-dns-with-route-53-resolver)
7. [Reference Architecture — Multi-Account Network Hub](#reference-architecture--multi-account-network-hub)
8. [Cost Notes](#cost-notes)
9. [Anti-Patterns](#anti-patterns)
10. [Interview Questions](#interview-questions)

---

## Which Option When

```mermaid
flowchart TD
    A{"What needs to connect?"} -->|"An AWS service<br/>(S3, DynamoDB, SQS, KMS...)"| EP{"S3 or DynamoDB?"}
    EP -- yes --> GW["Gateway endpoint<br/>(free, route-table entry)"]
    EP -- no --> IE["Interface endpoint<br/>(PrivateLink ENI)"]
    A -->|"One service to<br/>many consumers"| PL["PrivateLink<br/>(NLB-backed endpoint service)<br/>works with overlapping CIDRs"]
    A -->|"Whole VPC networks"| N{"How many VPCs?"}
    N -->|"2-3, stable"| PEER["VPC peering"]
    N -->|"Many, or + on-prem"| TGW["Transit Gateway hub"]
    A -->|"On-prem data centre"| H{"Bandwidth / latency needs?"}
    H -->|"Modest, quick start"| VPN["Site-to-Site VPN"]
    H -->|"High, predictable"| DX["Direct Connect<br/>(+ VPN backup)"]
```

| | VPC peering | Transit Gateway | PrivateLink |
|---|---|---|---|
| Shape | Point-to-point mesh | Hub and spoke | Service provider → consumers |
| Transitive routing | **No** | Yes (controlled by TGW route tables) | N/A (one service only) |
| Overlapping CIDRs | Not allowed | Not allowed between routed VPCs | **Allowed** |
| Scale | Mesh grows as n(n-1)/2 links | Thousands of attachments | Many consumers per service |
| Exposure | Whole network (limited by SGs/NACLs) | Whole networks (segmented by route tables) | Only one port/service |
| Cost | No hourly cost; data transfer charges | Per attachment-hour + per GB processed | Per endpoint-hour + per GB |

---

## VPC Peering

- A private connection between two VPCs (same or different account or region) using AWS's backbone.
- **Not transitive**: if A peers with B and B peers with C, A cannot reach C through B. Each pair needs its own peering connection and route entries on both sides.
- CIDRs must not overlap.
- Security groups can reference peer SGs (same region).

```mermaid
flowchart LR
    A["VPC A<br/>10.0.0.0/16"] <-->|peering| B["VPC B<br/>10.1.0.0/16"]
    B <-->|peering| C["VPC C<br/>10.2.0.0/16"]
    A -. "no transit through B" .-x C
```

Good for: a small, stable number of VPCs that need full connectivity with no extra hourly cost. Bad for: dozens of VPCs (the mesh becomes unmanageable).

---

## Transit Gateway

A **regional router** you attach VPCs, VPNs and Direct Connect gateways to. Each attachment is associated with a **TGW route table**, which is how you segment traffic (for example, prod cannot reach dev, but both reach shared services).

```mermaid
flowchart TB
    subgraph TGW["Transit Gateway (network account, shared via RAM)"]
        RTP["Route table: prod"]
        RTD["Route table: dev"]
        RTS["Route table: shared"]
    end
    P1["Prod VPC 1"] --- RTP
    P2["Prod VPC 2"] --- RTP
    D1["Dev VPC"] --- RTD
    SH["Shared services VPC<br/>(DNS, CI runners, egress)"] --- RTS
    ONP["On-prem<br/>(VPN / Direct Connect)"] --- RTS
    RTP -. "propagates to" .- RTS
    RTD -. "propagates to" .- RTS
```

Key points:
- Shared across accounts with **AWS Resource Access Manager (RAM)**, typically owned by a central network account.
- **Inter-region peering** between Transit Gateways for multi-region designs; **AWS Cloud WAN** manages a global network of them with policies.
- Enables **centralized egress** (one NAT/firewall VPC for all spokes) and **centralized inspection** (AWS Network Firewall or third-party appliances).
- Charges per attachment-hour and per GB processed, so hairpinning heavy traffic through it costs money.

---

## PrivateLink and VPC Endpoints

PrivateLink puts an **elastic network interface (ENI)** with a private IP into the consumer's subnet. Traffic to the service never touches the internet, and the consumer only sees that one service.

```mermaid
flowchart LR
    subgraph Consumer["Consumer VPC (10.0.0.0/16)"]
        APP["App"] --> ENI["Interface endpoint ENI<br/>10.0.3.25"]
    end
    subgraph Provider["Provider VPC (also 10.0.0.0/16 - fine)"]
        NLB["Network Load Balancer"] --> SVC["Service instances"]
    end
    ENI ==>|"PrivateLink<br/>(one-way, service only)"| NLB
```

| Endpoint type | Services | How it works | Cost |
|---|---|---|---|
| **Gateway endpoint** | S3, DynamoDB | Prefix-list route in the route table | Free |
| **Interface endpoint** | Most AWS services (SQS, KMS, Secrets Manager, ECR, STS...), SaaS, your own services | ENI in your subnet, private DNS name | Per hour per AZ + per GB |

Why it matters:
- **Private subnets without NAT** can still pull images from ECR, read secrets and write logs, which is both cheaper (NAT charges per GB) and more secure.
- **Endpoint policies** restrict which principals and resources can be used through the endpoint (for example, only buckets in your organization), a key part of a data perimeter.
- Interface endpoints with **private DNS** make the normal service hostname resolve to the private IP, so SDKs need no changes.

For service-to-service connectivity across many VPCs and accounts at the application layer (HTTP routing, auth policies), also look at **Amazon VPC Lattice**.

---

## Hybrid Connectivity — VPN and Direct Connect

```mermaid
flowchart LR
    DC["On-prem data centre<br/>(customer gateway)"]
    subgraph AWS
        VGW["Virtual private gateway<br/>or Transit Gateway"]
        DXGW["Direct Connect gateway"]
    end
    DC == "Direct Connect<br/>(dedicated fibre, primary)" ==> DXGW --> VGW
    DC -- "Site-to-Site VPN<br/>(IPsec over internet, backup)" --> VGW
```

| | Site-to-Site VPN | Direct Connect |
|---|---|---|
| Path | Encrypted IPsec tunnels over the internet (two tunnels per connection) | Dedicated private circuit via a DX location |
| Setup time | Minutes to hours | Weeks (physical cross-connect) |
| Bandwidth | Limited per tunnel | 1, 10, 100 Gbps dedicated (or hosted connections) |
| Latency | Variable (internet) | Consistent |
| Encryption | Yes, IPsec | **Not by default**: add MACsec (supported ports) or run VPN over DX |
| Typical use | Small sites, backup path, quick start | Large data transfer, latency-sensitive hybrid |

For high availability: two DX connections at two different DX locations, or DX primary with VPN failover. BGP handles route preference and failover.

---

## Hybrid DNS with Route 53 Resolver

VPCs resolve names through the **Route 53 Resolver** (the `.2` address). To make DNS work across the boundary:

```mermaid
sequenceDiagram
    participant App as EC2 in VPC
    participant R53 as Route 53 Resolver
    participant OUT as Outbound endpoint
    participant ONDNS as On-prem DNS
    participant IN as Inbound endpoint
    participant ONApp as On-prem server
    App->>R53: db.corp.internal?
    R53->>OUT: Forwarding rule matches corp.internal
    OUT->>ONDNS: Query
    ONDNS-->>App: 192.168.10.5
    ONApp->>ONDNS: api.aws.internal?
    ONDNS->>IN: Conditional forwarder
    IN->>R53: Resolve private hosted zone
    R53-->>ONApp: 10.0.3.40
```

- **Outbound endpoints + forwarding rules**: AWS → on-prem names. Rules can be shared across accounts with RAM.
- **Inbound endpoints**: on-prem → AWS private hosted zones.
- **Private hosted zones** can be associated with many VPCs (including cross-account).

---

## Reference Architecture — Multi-Account Network Hub

```mermaid
flowchart TB
    subgraph NetAcct["Network account"]
        TGW["Transit Gateway"]
        EG["Egress VPC<br/>NAT + Network Firewall"]
        DXG["DX gateway + VPN"]
        DNS["Resolver endpoints<br/>+ shared rules"]
    end
    subgraph Workloads["Workload accounts"]
        V1["App VPC (prod)"]
        V2["App VPC (staging)"]
    end
    subgraph Shared["Shared services account"]
        SS["CI runners, artifact repo,<br/>central endpoints"]
    end
    V1 --- TGW
    V2 --- TGW
    SS --- TGW
    TGW --- EG --> NET(("Internet"))
    TGW --- DXG --> ONP["On-prem"]
    DNS -.-> V1
    DNS -.-> V2
```

Design rules:
- **Plan IP space centrally** (Amazon VPC IPAM) so CIDRs never overlap across accounts and on-prem.
- Workload VPCs have **no internet gateway**; egress goes through the inspected central egress VPC.
- Use **gateway endpoints locally** in each VPC (free) and consider **centralized interface endpoints** in a shared VPC to cut per-VPC endpoint costs.
- Segment with **TGW route tables**: prod and non-prod should not route to each other.

---

## Cost Notes

- NAT gateway data processing is a classic surprise bill. S3/DynamoDB traffic through NAT is avoidable with free gateway endpoints.
- Cross-AZ data transfer is charged; keep chatty services in the same AZ where availability allows.
- Transit Gateway charges per GB processed; very high-volume pairs of VPCs can be cheaper with direct peering.
- Interface endpoints are charged per AZ per hour; a dozen endpoints across 3 AZs in 50 VPCs adds up, which is why centralizing them is common.

---

## Anti-Patterns

- Overlapping CIDRs everywhere ("everyone uses 10.0.0.0/16"), blocking peering and TGW later.
- Full mesh peering across dozens of VPCs.
- Expecting peering to be transitive.
- Sending S3 traffic through a NAT gateway.
- One flat TGW route table where dev can reach prod.
- Direct Connect without encryption for sensitive data, or a single DX connection with no backup.
- Opening a whole VPC to a partner when PrivateLink would expose just one service.

---

## Interview Questions

1. **Peering vs Transit Gateway?** Peering is point-to-point, non-transitive and has no hourly cost; TGW is a hub with transitive, segmented routing and per-attachment/GB cost. Use TGW once you have many VPCs or on-prem links.
2. **Two VPCs have the same CIDR and need to talk. Options?** Not peering or TGW routing. Use PrivateLink for specific services, or NAT/re-IP one side.
3. **Gateway vs interface endpoint?** Gateway endpoints (S3, DynamoDB) are free route-table targets; interface endpoints are paid ENIs with private IPs for most other services.
4. **How do private subnets reach AWS APIs without internet?** VPC endpoints with private DNS, plus endpoint policies to restrict usage.
5. **Is Direct Connect encrypted?** Not by default. Use MACsec where supported or run IPsec VPN over the DX link.
6. **How do on-prem servers resolve a Route 53 private hosted zone?** Conditional forwarders on-prem pointing to Route 53 Resolver inbound endpoints.
7. **How do you design networking for 100 accounts?** Central IPAM, a network account with a shared TGW, central egress and inspection, segmented route tables, shared resolver rules, VPC endpoints.

---

## Navigation

**Related:**
- [VPC networking basics](./01-vpc-networking.md)
- [Edge: CloudFront, Route 53 and WAF](../edge/01-cloudfront-route53-waf.md)
- [IAM advanced and data perimeters](../iam/02-iam-advanced-cross-account-and-perimeters.md)
- [Multi-account strategy](../accounts/01-multi-account-strategy.md)
- [Networking fundamentals](../../03-architecture/system-design/04-networking-fundamentals.md)

## Further reading

- [How VPC peering works](https://docs.aws.amazon.com/vpc/latest/peering/what-is-vpc-peering.html) (official docs)
- [What is a transit gateway?](https://docs.aws.amazon.com/vpc/latest/tgw/what-is-transit-gateway.html) (official docs)
- [What is AWS PrivateLink?](https://docs.aws.amazon.com/vpc/latest/privatelink/what-is-privatelink.html) (official docs)
- [Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html) (official docs)
- [What is AWS Site-to-Site VPN?](https://docs.aws.amazon.com/vpn/latest/s2svpn/VPC_VPN.html) (official docs)
- [What is AWS Direct Connect?](https://docs.aws.amazon.com/directconnect/latest/UserGuide/Welcome.html) (official docs)
- [Resolving DNS queries between VPCs and your network](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resolver.html) (official docs)
- [Building a Scalable and Secure Multi-VPC AWS Network Infrastructure](https://docs.aws.amazon.com/whitepapers/latest/building-scalable-secure-multi-vpc-network-infrastructure/welcome.html) (AWS whitepaper)
- [What is Amazon VPC Lattice?](https://docs.aws.amazon.com/vpc-lattice/latest/ug/what-is-vpc-lattice.html) (official docs)
