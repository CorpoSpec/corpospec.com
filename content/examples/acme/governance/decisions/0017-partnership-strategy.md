---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0017-partnership-strategy
status: accepted
date: "2025-12-01"
decision_makers:
  - people/team/alex-chen
consulted:
  - people/team/sarah-kim
  - Engineering Team
informed:
  - All Hands
pillars:
  - market
  - product
financial_impact:
  estimated_cost: 20000
  currency: USD
  recurring: true
risk_level: low
review_date: "2026-06-01"
supersedes: []
---

# Integration Marketplace Strategy

## Problem Statement

Customers use 10-30 tools. Acme must integrate with these tools to automate cross-tool workflows. Building integrations is engineering-intensive.

## Considered Options

Building every connector internally would give the team control over quality. A partner SDK spreads maintenance for niche integrations while the team owns the busiest ones.

## Decision

Build an integration marketplace with a partner SDK. Priority integrations built in-house: Slack, GitHub, Notion, Google Workspace, Jira. Community-built integrations for long-tail tools. Revenue share model for marketplace partners.

## Reasoning

The integration marketplace creates a network effect: more integrations attract more customers, which attract more integration partners. In-house integrations for the top 5 tools cover 80% of customer needs. The partner SDK and revenue share model incentivize third-party development for the remaining 20%.
