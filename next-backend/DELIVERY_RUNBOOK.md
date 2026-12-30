# Enquiry delivery: release, rollback, recovery and monitoring

Every enquiry is saved in `leads` (or `instituteenquiries`) together with the messages it causes. Those messages wait in the `deliveries` collection until the CRM or the email provider accepts them.

**Never clear, close or delete queued messages to prepare a rollback.** The previous release ignores the queue and leaves it untouched. The queue resumes when this release runs again, or with `scripts/deliveries.cjs`.

Run the script from this release's `next-backend` folder. It reads `.env` there.

| Command | Effect |
|---|---|
| `node scripts/deliveries.cjs status` | Counts, settings, database size. Read-only. Exit code 1 = needs attention |
| `node scripts/deliveries.cjs list` | One line per message, without customer details. Read-only |
| `node scripts/deliveries.cjs export <new folder>` | Undelivered messages in full, plus PDFs. Read-only. **Contains customer details** |
| `node scripts/deliveries.cjs run` | Sends everything that is due, once |
| `node scripts/deliveries.cjs send <id> [--confirmed]` | Sends one message now |
| `node scripts/deliveries.cjs close <id>` | Stops sending one message |

## What the statuses and actions mean

| Status | Meaning | Automatic retry |
|---|---|---|
| `pending` | Waiting for its first or next attempt | Yes, 10 attempts over about four days |
| `sending` | Being sent. If the server stops, it is picked up again after two minutes | Yes |
| `failed` | Refused, or all attempts used. An email did not arrive; a CRM copy may have, but repeating it is harmless | No |
| `uncertain` | An email that may have arrived. Repeating it is no longer known to be safe | No |
| `sent` | Accepted. Contents erased, record deleted after 30 days | - |
| `dismissed` | Closed by a person. Kept for 30 days, then deleted with its contents | No |

`pending`, `failed` and `uncertain` messages are never deleted automatically.

- **Send now** tries at once, with the same message id.
  - CRM copies: the CRM recognises the id, so a repeat adds nothing (see the CRM check below).
  - Emails: Resend recognises the id for 24 hours. After that a repeat is a second email. That is why an `uncertain` email needs confirmation, both in Admin and in the API.
  - A `pending` email that may have arrived stays marked, so later automatic retries still stop in time.
- **Close** never sends anything and does not touch the enquiry. Use it only if the message has arrived or is not needed. Within 30 days it can still be sent with `send <id> --confirmed`.

## Before a release

1. **Settings.** The backend needs `CRM_API_URL` and `CRM_API_KEY`, the same values as the Next app, as well as the email settings. Without them CRM copies are stored and wait: they are not lost, and the site does not fall back to sending from the browser. Admin -> Enquiries shows a warning and `status` exits with 1.
2. **CRM unique ids.** All read-only, on the CRM's production deployment:
   - Its deployed commit must include `5ed4e82` (2026-12-17) or later: `git merge-base --is-ancestor 5ed4e82 <deployed commit> && echo ok`.
   - The unique index must exist: `SELECT indexdef FROM pg_indexes WHERE indexname = 'leads_external_key_key';` returns `CREATE UNIQUE INDEX ...`.
   - Full proof needs a test lead, so use a CRM staging copy, or get approval first. Send the same request twice with the same `externalId`. Expected: `201`, then `200` with `"message": "Enquiry already received"`. If the second answer is `Lead already exists; enquiry added to it`, the CRM matched the phone number and ignored the id: do not release.
3. **Process count.** `pm2 ls` (or `systemctl status <service>`) and `ss -ltnp | grep -E ':(3100|5001)'`. In PM2, the backend should show mode `fork` and one instance. The queue is safe with several processes; the rate limits are not shared between them, so several processes need a shared store first.
4. **Binding and firewall.** On the server, `ss -ltnp | grep -E ':(3100|5001)'` should show `127.0.0.1:5001`. If it shows `0.0.0.0` or `*`, set `HOST=127.0.0.1` for the backend, after checking that nothing on another machine uses port 5001. Then `sudo ufw status` (and the hosting provider's firewall) should allow only SSH, 80 and 443. From another network, `curl -m 8 http://<server address>:5001/health` and the same for 3100 must fail, while `https://www.coachingpromo.in/api/health` answers.
5. **Database capacity.** `status` prints the size. Compare it with the plan's limit (Atlas: cluster -> Metrics -> Logical Size) and keep at least 500 MB free: waiting PDFs may use 200 MB.
6. **Backup.** Back up the database, note the deployed commit, and keep the previous release folder.

## Release

1. Backend first: `npm ci`, restart, then `curl -s http://127.0.0.1:5001/ready`. The collection and indexes are created at startup. The old frontend keeps working with it.
2. Frontend: `npm ci`, `npm run build`, restart.
3. `status` should exit with 0. With approval, send one real enquiry and one design, and check the inbox and the CRM.

## Rollback

1. Run `status`, `list` and `export <new folder>`. Keep the output. Do not close or delete anything.
2. **Keep this release's folder and its `.env` on the server**, next to the previous release. The script lives there.
3. Restart the previous frontend, then the previous backend.
4. Run `status` again: the counts of undelivered messages should be the same as in step 1, or lower if some were sent meanwhile.

The previous release never reads or changes the queue, also when enquiries are edited in Admin. Keep in mind while it runs:

- Queued messages wait until step "Recover" below. It has no "undelivered" list.
- New enquiries use the old path: the browser sends the CRM copy once, and failures are only logged. See "Reconcile".
- The visitor counter of the previous release sends visitor addresses to ip-api.com again.

### Recover the queue while the previous release runs

From this release's folder, run `node scripts/deliveries.cjs run`. It can run beside the previous release and can be repeated, for example every five minutes from cron, until `status` shows nothing pending. Emails that may have arrived become `uncertain` instead of being repeated.

If the script cannot be used, `messages.json` from the export has everything needed to handle each enquiry by hand: `payload` holds the recipient, subject and text or the CRM fields, and `pdf` names the design file. Afterwards mark each one with `close <id>`, or the next release will send it.

### Reconcile

- **Uncertain emails:** take `payload.subject` and the phone number from the export and search the sales inbox, and Resend -> Emails, around `firstAmbiguousAt`. Found: `close <id>`. Not found: `send <id> --confirmed`.
- **CRM copies:** the CRM stores `coachinpromo:` followed by `payload.externalId`. `SELECT external_key, id FROM leads WHERE external_key = 'coachinpromo:<externalId>';` A row means it arrived. Sending it again is harmless either way.
- **Enquiries taken by the previous release:** list them with `db.leads.find({ createdAt: { $gte: ISODate("<rollback start>"), $lt: ISODate("<rollback end>") } }, { name: 1, mobile: 1, referenceNo: 1 })`. Website forms have the CRM key `coachinpromo:lead-<_id>`, cart enquiries `coachinpromo:enquiry-<referenceNo>`, and institute-page enquiries (`instituteenquiries`) `coachinpromo:institute-enquiry-<_id>`. Enter missing ones in the CRM by hand.

### Return to this release

Start it as in "Release". It continues the queue by itself. Cart enquiry emails older than 23 hours are shown as failed on the enquiry, with a resend button, instead of being repeated.

## Monitoring

Run `status` every five minutes and alert on a non-zero exit code: 1 = needs attention, 2 = the script or the database failed.

```cron
*/5 * * * * cd /path/to/next-backend && node scripts/deliveries.cjs status > /tmp/deliveries.txt 2>&1 || <your alert command>
```

| Signal | Likely cause |
|---|---|
| `overdue` above 0 | The backend is not running, or settings are missing |
| `needs a person` above 0 | Open Admin -> Enquiries |
| `oldest undelivered` older than a few hours | CRM or email outage; `list` shows the error |
| Stored PDFs near 200 MB | Long email outage. New designs are then sent directly, without retries |

In the application log, search for `[delivery`.
