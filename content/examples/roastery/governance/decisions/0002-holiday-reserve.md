---
# yaml-language-server: $schema=https://corpospec.com/schemas/v0.19.0/bdr.schema.json
id: governance/decisions/0002-holiday-reserve
title: Reserve café orders before opening holiday sales
date: "2026-09-24"
status: accepted
decision_makers:
  - people/team/nia-coveley
  - people/team/theo-fennick
  - people/team/ada-wrenlow
pillars:
  - operations
  - market
  - financials
  - product
risk_level: medium
related:
  - governance/decisions/0001-coffee-origin
---

# Reserve café orders before opening holiday sales

## Problem Statement

A holiday promotion could sell coffee already promised to the café route. September’s 720 kg roast input produced 612 kg of finished coffee. With 240 kg committed to cafés and 360 kg forecast for retail, only 12 kg remain for reservations.

## Considered Options

- Roast the whole holiday forecast in advance. This protects capacity but leaves slower-selling bags on the shelf.
- Reserve café crates first and offer retail preorders against weekly production. Release unused slots when the café confirms its order.

## Decision

For November and December, reserve 60 kg a week for the café route. Hold 40 retail bags as a rotating buffer, equal to 12 kg. Count that buffer once in opening stock and replenish it from the next lot.

## Four-week production plan

For a four-week holiday window, allocate 240 kg to cafés and 450 kg to 1,500 retail bags. At 85% yield the 690 kg sales plan needs 811.77 kg of green coffee. Plan 812 kg of roast input. The 180 kg September carryover is part of October supply and is excluded from this forecast.

## Stop condition

If two consecutive weekly counts leave more than 40 eligible bags after orders, pause the next promotional batch. The shop lead releases older bags to existing orders before opening new slots.
