# Filesystem persistence and public demo policy

## Daily files

Set the storage path in [server.config.ts](../../server.config.ts). The default is `./data`, created on demand. A host with a mounted volume can supply `DATA_DIR` to override the source setting. Use a writable persistent volume owned by the service account. Keep it outside static/public directories. Use a single Node process as its writer, including when deployed behind a reverse proxy.

```text
DATA_DIR/
  041bfec6-8923-4b09-be5f-0fd11d3df7f5/
    2026-07-13.json
    2026-07-14.json
```

One file holds both targets for a device and business date. Keep one stored original supported observation per identity, with no cached metrics. The file format is private to this reference server:

```ts
type DailyFile = {
  fileVersion: 1
  schema: 2
  deviceId: string
  businessDate: string          // YYYY-MM-DD from observations
  lastAcceptedAtUtc: string     // server receipt instant, ISO 8601 UTC
  publicAlias: string           // random per device
  records: Array<{
    observation: Observation    // full schema-supported object, not a rollup
    projectId?: string          // envelope metadata from the first receipt of this slot
    assignId?: string
  }>
}
```

Use server UTC instants for operational receipts. Derive the observation period from the civil start/end slots. Devices and observations are projected from stored files. Unreadable days can make available device and observation data incomplete.

Device and selector discovery reads across devices because aliases and observations live in daily files. A detail link for Entire Scene can resolve aliases for the selected date first when it contains the requested target and device.

## Atomic merge

1. Validate and bound the complete request before changing files. After confirming schema 2, validate the lowercase canonical UUID v4 for the device directory and a canonical Gregorian date within years 0001–9999. Canonical formatting generates `<device-id>/YYYY-MM-DD.json`. Do not use any arbitrary payload string or URL parameter as a path. Call a common checked path resolver for reads, writes and storage maintenance. Reject wrong-shape UUID/date segments and paths escaping the resolved root. Verify that the root and existing directory chain are trusted real directories and that a final existing node is a regular file, not a symlink. Treat `DATA_DIR` as private to the writer, with no untrusted local writers. User strings like `areaName` are display data only. Do not use raw JSON content as HTML.
2. Enqueue the validated commit on a single process-wide promise chain or mutex. The critical section includes reading and validating the existing file, merging, and committing. Bound the number of pending commits. Return `429` when saturated. Keep the chain usable after rejection. One writer removes the need for distributed coordination. If multiple instances or filesystems lacking the required rename behavior are needed, the reference operating assumptions must be revisited.
3. Read the existing final file or start a new empty document on `ENOENT` only. Validate format/version, device/date agreement and record shape. For invalid or corrupt existing files return a storage error, log an operational code, and preserve the file for recovery. Never replace unreadable data with an empty document.
4. Merge by `target/granularity/minuteOfDay` in this device/date file. Seed the map with all committed records. Walk incoming observations in their original order and insert only keys absent from the map. Repeats preserve the original observation and assignment metadata. Sort persisted records by target (`people` then `vehicle`) and minute-of-day ascending. Update `lastAcceptedAtUtc` on successful nonempty uploads including all-duplicate requests. Cap it at the max of stored and new clock values if the process clock stepped backward. A valid empty request does not create a device or update metadata. Inherit an existing file's alias for the device or allocate a random opaque alias while holding the lock.
5. Serialize to UTF-8, bound the final file to 16 MiB, and check the disk space available for the staged replacement. Write a unique temp file in the **same** trusted directory with exclusive creation, mode `0600`, and sync/close the file handle. Rename it over the final filename on the same filesystem. Sync the parent directory where supported for stronger crash durability. Require support on hosts claiming power-loss durability, including for newly created parent directory entries. Keep old or new complete contents visible to readers via rename. Never truncate the final file in place. Return success after the full required commit. File APIs and durability semantics are platform dependent. [Node.js filesystem APIs](https://nodejs.org/api/fs.html)
6. Before rename, a failed write leaves the original final file untouched. Clean the orphan temp best-effort in a `finally`. After rename but before acknowledgment, commit may have succeeded, so let the app retry idempotently. Clean process-generated stale temp files at exclusive startup and ignore all temps in normal reads. Surface parsing or I/O failures separately from empty data. Diagnostics should contain sanitized operation/error codes and sizes, with neither raw uploaded payloads nor identifying metadata.

Test representative races using `Promise.all` against separate requests to the same date, including conflicting duplicates (the first **committed** wins), and read during rename. Simulate a failed temp write/rename and a failed response after successful rename. Verify persistence after process restart and refusal to overwrite corrupt files. The [ingest fixture](fixtures/compatibility.json) defines repeated payloads, first-wins behavior and the midnight split.

## Public sample policy

The server accepts uploads without credentials.

| Safeguard | Behavior |
|---|---|
| Upload limits | Enforce the [request limits](upload-protocol.md#request-limits), a 15-second read deadline, eight concurrent readers, and 16 pending commits. The shared rate limiter allows a burst of 30 requests and refills one request every six seconds. |
| Public views | Use opaque device aliases and neutral area labels. Keep original device IDs, project and assignment IDs, and supplied area names out of rendered pages, React props, and logs. The bundled sample data supports JSON inspection. |

Bundled samples are immutable and live outside the observation storage directory.

### Initial payload measurements

The table uses 288 synthetic five-minute observations from the bundled complete-day fixture. Multi-area examples add copies of the synthetic entrance area with distinct IDs. These measurements use compact UTF-8 JSON and exclude filesystem allocation overhead.

| Areas per observation | Upload bytes |
| --- | ---: |
| 1 | 154,567 |
| 8 | 870,247 |
| 32 | 3,330,343 |

The 32-area example fits within the 8 MiB request limit.

The route tests also build the following requests from the same complete-day fixture and the sample entrance area. Each custom area uses a name of 128 UTF-8 bytes. These are synthetic measurements, including the 32-area stress case. A real device capture remains a separate integration check.

| Case | Observations | Areas per observation | Upload bytes |
| --- | ---: | ---: | ---: |
| Routine hour, one target | 12 | 3 | 17,741 |
| Catch-up day, one target | 288 | 3 | 424,135 |
| Catch-up day, both targets | 576 | 3 | 848,479 |
| Large unsplit day, one target | 288 | 32 | 4,339,207 |

The upload handler accepts all four requests in an isolated store. Sending the large day for both targets in a single request exceeds 8 MiB and returns `413`. The handler accepts those observations when retried in two bounded same-date requests. Replaying a chunk or repeating a slot across a chunk boundary preserves its first observation and metadata. [Request limits and retry behavior](upload-protocol.md#request-limits)
