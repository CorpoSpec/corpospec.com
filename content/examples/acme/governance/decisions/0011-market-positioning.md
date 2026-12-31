---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.0/bdr.schema.json
id: governance/decisions/0011-market-positioning
status: accepted
date: "2025-10-01"
decision_makers:
  - people/team/alex-chen
consulted:
  - people/team/sarah-kim
  - Advisor Network
informed:
  - All Hands
pillars:
  - market
financial_impact:
  estimated_cost: 0
  currency: USD
  recurring: false
risk_level: medium
review_date: "2026-04-01"
supersedes: []
---

# SMB-First Market Strategy

## Problem Statement

Acme must decide whether to target SMBs, mid-market, or enterprise customers first. This decision affects product features, pricing, and go-to-market approach.

## Considered Options

Enterprise pilots would lift contract value but require custom deployment reviews. Smaller teams can trial an integration and run a workflow in a day.

## Decision

Target SMBs first (10-200 employees). Build self-serve onboarding and product-led growth mechanics. Expand to mid-market after achieving PMF with SMBs.

## Reasoning

SMBs have shorter sales cycles (days vs months), lower compliance requirements, and provide faster feedback loops for product iteration. PLG mechanics work best with SMBs. The mid-market and enterprise expansion follows once the product has proven value at scale. Starting enterprise-first would require a sales team and compliance certifications before generating meaningful revenue.
