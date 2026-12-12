---
title: The day a Kubernetes upgrade made Argo CD delete production
employer: Gnosis Builders
period: Sep 2022 to Jun 2024
tags: Kubernetes, Argo CD, GitOps, Helm
summary: A Kubernetes 1.21 to 1.22 upgrade wiped the labels on Argo CD's cluster Secret, and Argo did what it's built to do: it deleted every workload on the cluster. Everything was Synced and Healthy again by 2pm.
---
Cluster upgrades are risky and you can't skip them forever, so we test every one before production. This was the gap we hadn't found.

## What happened

I started a Kubernetes 1.21 to 1.22 upgrade on a production cluster at 10am. A few minutes later, services began disappearing. Nothing was crashing: pods were being terminated cleanly, on purpose, and nobody had merged anything to Git. We were down or degraded for most of the next four hours.

## How we deploy

Everything ran on Argo CD: Git says what should run, and Argo makes the cluster match. Instead of an Application per service, we used an ApplicationSet with a cluster generator, which picks clusters by the labels on Argo's cluster Secret:

```yaml
generators:
  - clusters:
      selector:
        matchLabels:
          env: production
```

Each Application carried the `resources-finalizer.argocd.argoproj.io` finalizer, so deleting it deletes everything it deployed. Sensible, and also a chain where one missing label can take out a cluster.

## What actually broke

It took us about 20 minutes to see it: the Helm-driven upgrade had wiped the labels on that cluster's Argo Secret. After that:

1. The cluster generator matched zero clusters.
2. The ApplicationSet controller deleted the cluster's Applications.
3. The finalizers cascaded the deletes to every Deployment, Service, ConfigMap and Ingress.

Kubernetes was healthy, Argo was healthy and Git was correct. A few labels in between were wrong.

## Stopping it

Our first instinct was to roll back. Wrong call: the control plane was fine, a downgrade means restoring etcd, which is slow and risky, and Argo would just delete everything again if the labels weren't exactly right. So instead:

1. We froze Argo: scaled the ApplicationSet controller to zero and turned off auto-sync.
2. We put the labels back, checked against Git and a healthy cluster.
3. We brought the controller back and checked it generated the expected Applications, and no more.
4. We synced in waves: core platform, then stateful services, then the rest.

## The stampede

Recreating a whole cluster at once is a load test nobody plans. Hundreds of pods pulled images at the same moment, services that started before their dependencies crash-looped, and re-syncing secrets from Vault hit rate limits. The good news: the PVCs survived the cascade, so stateful services reattached cleanly. By 2pm every Application was Synced and Healthy.

## What we changed

- ApplicationSets no longer delete on their own: `syncPolicy.preserveResourcesOnDeletion: true`, plus the `create-update` policy on the controller. Removing a cluster is now a deliberate human step.
- The cluster Secret's labels live in Git, so no upgrade can rewrite them.
- The upgrade runbook snapshots the Argo cluster Secrets and Applications before the upgrade and diffs them after each step. Anything missing stops it.
- We alert when a cluster's Application count drops sharply.
- We wrote the runbook we needed that day: freeze Argo, restore the labels, resync in order.

## The lesson

GitOps is very good at making a cluster match what you declared. It doesn't check that the declaration makes sense. Upgrades mostly test Kubernetes, but the tools built on top of it can break too, and they need the same testing.
