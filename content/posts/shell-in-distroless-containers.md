---
title: "Getting a shell in a distroless container"
date: 2026-11-20
description: "kubectl exec fails when the image has no shell. Three ways around it (ephemeral containers, nsenter, sharing namespaces) and when to use each."
tags: [kubernetes, debugging, containers]
toc: true
---

When a pod built from a distroless image misbehaves, the usual first step fails:

```console
$ kubectl exec -it payments-7d9c -- sh
error: Internal error occurred: ... exec: "sh": executable file not found in $PATH: unknown
```

There is no shell in the image, so there is nothing to exec. The process is still running, though, and Linux has other ways to get next to it. Below are the three I use, in the order I try them. [containershell](https://github.com/chxmxii/containershell) runs the same chain for you.

## Ephemeral debug containers

Since Kubernetes 1.25, you can attach a temporary container to a running pod:

```bash
kubectl debug -it payments-7d9c --image=busybox:1.36 --target=app
```

`--target` is the important part. It puts the debug container in the process namespace of the `app` container, so `ps` shows the real process:

```console
/ # ps
PID   USER     COMMAND
    1 65532    /app/server
   12 root     sh
```

The debug container has its own filesystem, but the app's filesystem is reachable through `/proc`:

```bash
ls /proc/1/root/etc/ssl/certs   # the app's root filesystem
cat /proc/1/environ | tr '\0' '\n'
```

Two caveats:

- Ephemeral containers can't be removed from a pod once added. They stay in the spec until the pod is replaced.
- If the app runs as a non-root UID, reading `/proc/1/root` may need the same UID or `CAP_SYS_PTRACE`. Use `--profile=sysadmin` when your cluster policy allows it.

## nsenter from the node

When ephemeral containers are blocked (admission policies, old clusters, or the pod is stuck), go one level down. On the node, find the container's PID through the CRI:

```bash
ID=$(crictl ps --name app -q)
PID=$(crictl inspect -o go-template --template '{{.info.pid}}' "$ID")
```

Then enter only the namespaces you need. Do not enter the mount namespace: there is still no shell in there. Keep the node's tools and borrow the container's network and PID view:

```bash
nsenter -t "$PID" -n -p -- ss -tlpn     # sockets as the container sees them
nsenter -t "$PID" -n -- curl -s localhost:8080/healthz
ls /proc/$PID/root/                      # its filesystem, from the host
```

This works with containerd and CRI-O alike, because it only depends on the kernel.

## Sharing namespaces with Docker or Podman

Outside Kubernetes, the same idea is a one-liner: start a throwaway container that joins the target's namespaces.

```bash
podman run --rm -it --pid=container:payments --network=container:payments busybox:1.36
```

## Which one to pick

| Situation | Use |
|---|---|
| Normal cluster, you have `pods/ephemeralcontainers` RBAC | `kubectl debug --target` |
| Ephemeral containers blocked, you have node access | `crictl` + `nsenter` |
| Local Docker / Podman | `--pid=container:` |

containershell tries them in that order and prints which one worked.
