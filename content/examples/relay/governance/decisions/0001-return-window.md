---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.19.0/bdr.schema.json
id: governance/decisions/0001-return-window
title: Settle after the return window
status: accepted
date: "2026-02-12"
decision_makers:
  - people/team/nora-kest
  - people/team/teo-rill
pillars:
  - market
  - financials
  - operations
  - legal
risk_level: high
review_date: "2026-11-12"
---

# Settle after the return window

## Problem Statement

A renter can discover missing accessories after leaving the depot. Paying the depot at pickup forces the platform to recover money from the host if the kit cannot be used. The pilot has no credit line for those recoveries.

## Considered Options

- Pay at pickup and recover refunds from the next booking. A low-volume host may have no next booking.
- Hold every rental until month end. A depot with frequent returns would carry several weeks of costs.
- Release each undisputed rental after a short review window. Separate unresolved cases from ordinary returns.

## Decision

Start a 48-hour review window when both parties acknowledge return. The payment provider splits each eligible base price between the host (85%) and Relay (15%). Close a booking cancelled before handover with a full refund. Pause only the contested booking when a renter reports an unusable item.

For a $100 hire the host receives $85 and Relay earns $15. A full refund returns the entire $100 to the renter and earns neither party a fee. The monthly statement groups the individual splits and the provider remits the accumulated fee separately.

## Review

Compare the host statements with the provider ledger every month. Reopen this decision if a repeated event causes a second transfer or a closed dispute leaves a fee on a fully refunded hire.
