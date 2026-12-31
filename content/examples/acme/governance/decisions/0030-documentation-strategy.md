---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.21.1/bdr.schema.json
id: governance/decisions/0030-documentation-strategy
status: accepted
date: "2026-02-15"
decision_makers:
  - people/team/sarah-kim
  - people/team/alex-chen
consulted:
  - Engineering Team
informed:
  - All Hands
pillars:
  - product
financial_impact:
  estimated_cost: 0
  currency: USD
  recurring: false
risk_level: low
review_date: "2026-08-15"
supersedes: []
---

# Docs-as-Code Approach

## Problem Statement

Product documentation must stay synchronized with product changes. Traditional wiki-based docs drift from reality. Engineering team does not maintain docs in a separate system.

## Considered Options

A hosted wiki would let support staff edit guides directly. Keeping documentation beside the API lets reviewers check a changed endpoint and its example in the same release.

## Decision

Docs-as-code. Documentation lives in the same repository as the product code. Written in Markdown. Deployed via static site generator (Docusaurus). Documentation changes require the same review process as code changes. API documentation auto-generated from OpenAPI specs.

## Reasoning

Co-locating documentation with code ensures they evolve together. Markdown is familiar to all engineers. Auto-generated API docs eliminate manual specification maintenance. The review process catches documentation regressions before they reach customers.
