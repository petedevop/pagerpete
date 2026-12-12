---
title: The fast path that quietly wasn't
employer: Paradigm · Blink
period: Jun 2024 to Oct 2026
tags: EFA, Reth, CockroachDB, Datadog
summary: Our arbitrage bot talked to the mempool over AWS EFA to skip the kernel network stack, but EFA quietly fell back to TCP and our P99 latency crept up with no error anywhere. It took custom Datadog checks on the EFA hardware counters, and some CPU tuning, to see what was really going on.
---
This one wasn't a single outage. It was a latency problem that kept coming back, and every time it looked like the network.

## The setup

The arbitrage bot ran on the same bare-metal machine as our RPC node. The RPC node was a custom-modified Reth node on best-in-class hardware, tuned for an edge, and it talked to the outside world over TCP and TLS.

Internally, the bot connected over AWS EFA to our mempool: a large CockroachDB cluster that managed transaction ordering and MEV. EFA bypasses the kernel TCP/IP stack, which is the point. The mempool was where the instant decisions came from that told the arbitrage bot to send orders, so every microsecond on that link mattered.

## What happened

Our P99 latency started creeping up. Nothing errored, nothing crashed, and no alert fired. It just got slower, a little at a time, and the obvious suspect was the network.

## What broke

EFA had silently fallen back to TCP. libfabric can drop from the EFA provider to the TCP or sockets provider without complaining, and that's what happened. The traffic still flowed, just through the kernel stack we'd built the setup to avoid. From the application's point of view nothing was wrong, so the only symptom was the tail latency.

## How we found it and fixed it

We had no visibility into the EFA path, so we built custom Datadog integrations to scrape the EFA hardware counters, such as RDMA read and write bytes, retransmits and timeouts. Once those were on a dashboard, the fallback was obvious: EFA traffic dropped and TCP traffic rose at the same moment the P99 moved.

We also went further on CPU tuning for consistency: busy polling, pinned cores and huge pages. That helped, but it exposed the next problem. If a noisy process landed on the box, it caused latency jitter that looked exactly like network trouble.

So we traced the processes, using perf and eBPF, and found the culprits. Some were running automatically generated queries, and others had inefficiencies of their own, all adding noise on the machine. We tamed them or moved them off the pinned cores.

## What we changed

- EFA hardware counters are scraped into Datadog, so we can see whether the fast path is actually in use.
- We alert when EFA traffic drops while TCP traffic rises, which is the signature of a silent fallback.
- We pin the fast-path provider explicitly, so a fallback fails loudly instead of quietly.
- Busy polling, pinned cores and huge pages are standard on these boxes.
- Noisy processes are kept off the pinned cores, and new workloads are checked before they land on a latency-critical machine.
- Tail latency alerts point at the hardware counters first, not just the application.

## The lesson

On a low-latency path, "the network is slow" is often not the network. A fast path that silently falls back is worse than one that fails, because nothing tells you. Verify the fast path is actually in use, and measure the hardware, not just the app.
