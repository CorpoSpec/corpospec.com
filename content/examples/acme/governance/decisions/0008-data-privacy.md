---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.0/bdr.schema.json
id: governance/decisions/0008-data-privacy
status: accepted
date: "2025-09-01"
decision_makers:
  - people/team/sarah-kim
consulted:
  - Legal Counsel
  - Engineering Team
informed:
  - All Hands
pillars:
  - legal
  - product
financial_impact:
  estimated_cost: 50000
  currency: USD
  recurring: true
risk_level: high
review_date: "2026-03-01"
supersedes: []
---

# SOC 2 Type II Compliance Path

## Problem Statement

Enterprise customers require security certifications before purchasing. Acme must decide which compliance frameworks to pursue and in what order.

## Considered Options

The team compared an audit of controls at one point in time with an observation period that covers several deployments and access reviews. Pilot customers asked for evidence over time.

## Decision

Pursue SOC 2 Type II as the primary compliance certification. Begin readiness assessment in Q2 2026. Target audit completion by Q4 2026. GDPR compliance in parallel for EU market entry.

## Reasoning

SOC 2 Type II is the most commonly requested certification by US enterprise buyers. It covers security, availability, processing integrity, confidentiality, and privacy. Starting with SOC 2 creates a foundation that accelerates ISO 27001 and GDPR compliance. The estimated cost of $50K annually includes audit fees, tooling, and ongoing compliance maintenance.
