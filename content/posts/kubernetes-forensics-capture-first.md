---
title: "Capture first, investigate later: Kubernetes forensics"
date: 2026-10-08
description: "When you suspect a compromised cluster, the first job is to preserve evidence before it disappears. Here is what is worth collecting and why I built kollektor to do it in one step."
tags: [kubernetes, security, incident-response]
toc: true
---

Incident response on Kubernetes has a timing problem. Pods get rescheduled, logs rotate, and an attacker's process can be gone by the time you have opened the right terminal. So the first step is to save the state of the cluster. Working out what happened can come after.

## What is worth collecting

Evidence lives in three places:

1. **The API server**: every object, including the ones nobody remembers creating. `managedFields` shows which client last touched each field, and that is often the first clue.
2. **Container logs**: including the *previous* instance of restarted containers, which `kubectl logs` only shows with `--previous`.
3. **The nodes**: processes, sockets, cron jobs, `authorized_keys`, shell history, kubelet config. None of this is visible through the API.

Collecting all of this by hand takes dozens of commands, and the cluster keeps changing while you type them.

## One command, one archive

[kollektor](https://github.com/chxmxii/kollektor) does it in one pass:

```bash
kollektor collect --context prod -o case-042.tar.zst
kollektor inspect case-042.tar.zst
```

The archive contains every listable resource (CRDs included), every container log, and per-node host evidence. On each node it also runs a short eBPF trace of every `execve`, so you can see what was executed during the capture.

## Trusting the evidence

An archive is only useful if you can show it has not changed. kollektor writes a `manifest.json` with the SHA-256 of every file. `inspect` and `extract` re-verify the hashes before doing anything else.

Two more details matter in practice:

- Secrets are redacted by default. Each value is replaced with its SHA-256, so you can still tell whether two secrets are the same without storing them in plain text.
- Anything it couldn't collect, like a forbidden resource or a log that already rotated away, is listed in the manifest.

## Leaving a small footprint

Collecting from nodes means running something on them. kollektor creates a short-lived pod per node with the host filesystem mounted read-only, then deletes it. Each change it makes is recorded with a timestamp in the manifest, under `footprint`, so your own pods aren't mistaken for the attacker's later.

## Then investigate

With the archive safe, you can take your time. Grep it offline, diff it against last week's capture, or replay it into a fresh kind cluster to reproduce the setup:

```bash
kollektor replay --kind case-042 case-042.tar.zst
```
