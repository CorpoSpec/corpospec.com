---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.18.2/bdr.schema.json
id: governance/decisions/0013-api-strategy
status: accepted
date: "2025-10-15"
decision_makers:
  - people/team/sarah-kim
consulted:
  - Engineering Team
informed:
  - people/team/alex-chen
pillars:
  - product
financial_impact:
  estimated_cost: 0
  currency: USD
  recurring: false
risk_level: low
review_date: "2026-10-15"
supersedes: []
---

# API-First Architecture

## Problem Statement

Decide whether to build the product with a UI-first or API-first approach. This affects integration capabilities, developer experience, and long-term platform extensibility.

## Considered Options

An interface built around the web editor could ship first. Publishing a stable API contract first gives integration partners a way to test changes before a UI release.

## Decision

API-first architecture. Every feature is available via REST API before UI implementation. GraphQL for complex queries. Webhook support for event-driven integrations. Public API documentation from day one.

## Reasoning

API-first enables customers to integrate Acme into their existing workflows and toolchains. It supports the open core strategy (BDR 0009) by making the platform extensible. Developer-friendly APIs attract technical evaluators who champion adoption within their organizations.
