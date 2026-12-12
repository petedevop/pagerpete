---
title: The day resizing our pods knocked us out of sync
employer: Paradigm · Blink
period: Jun 2024 to Oct 2026
tags: Kubernetes, Reth, Datadog
summary: At Blink I made our blockchain data pods bigger and cut the replica count in half, and the sessions they held didn't hand off properly. The reconnect flood backed up the gateways until they ran out of memory, and it took about 2.5 hours to get back in sync.
---
We'd just moved the pods that serve live blockchain data onto new Kubernetes infrastructure. Afterwards they ran hotter on CPU than we liked, and resizing them turned into about 2.5 hours out of sync, a big outage for us.

## What happened

I scaled the pods vertically, more CPU and memory each, and lowered the replica count at the same time. The idea was the same total resources, with more headroom per pod. Lowering the replica count terminated about half the pods.

Those pods had live sessions connected, streaming blockchain data, and they were stopped ungracefully. Some data was missed.

## The setup

The pods sat in front of our blockchain nodes, Reth among them, serving live data over open sessions. We had a blue-green style handoff for resizing pods, so sessions should move to the new set without dropping. But a recent code change had a quirk that meant the sessions weren't handed off successfully.

## What broke

The sessions on the terminated pods dropped instead, and their clients reconnected all at once. The flood of requests and the backlog behind it went through our gateways to the blockchain nodes. Gateway memory spiked, and soon the gateways began to run out of memory. That set off a cascade: the backlog grew, more clients reconnected, and the data we served fell further out of sync.

## Recovery

We broke the traffic up instead of letting everything reconnect at once.

1. We created new gateways and scaled them out in parallel, so there was room to take the backlog.
2. We replayed the backlogged data onto the nodes in controlled batches, a bit at a time.
3. We kept going until the data we served caught up with the chain.

We were back in sync within about 2.5 hours.

## What we changed

- Resizing became a proper blue-green or rolling handoff. A replica cut on pods holding live sessions is no longer an option.
- The session handoff path gets tested after code changes.
- We added PodDisruptionBudgets, `preStop` hooks and graceful connection draining, so a pod hands over its sessions before it exits.
- Gateways got memory limits and alerts, plus backpressure and rate limiting for reconnect storms.
- Clients reconnect with jitter, so a mass disconnect doesn't come back as one wave.
- We wrote a replay runbook: break up the traffic, stand up gateways in parallel, replay in batches.

## The lesson

Vertical scaling looks like a capacity change, but for anything holding live sessions it's a migration. The danger isn't the new size, it's the connections on the pods you take away. If a handoff is what makes a change safe, it needs testing like any other part of the system.
