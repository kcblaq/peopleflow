
## SECTION 3: System Design Questions

### 1. Scaling leave submissions

I would scale the leave submission endpoint first by keeping it stateless and running multiple API instances behind a load balancer. The database is the main coordination point, so I would keep the current transactional guard that locks an employee row before creating leave. That prevents duplicate or overlapping requests even during Friday spikes.

I would also add rate limiting per tenant/user, database indexes for
`tenantId`, `employeeId`, `status`, `startDate`, and `endDate`, and make sure the endpoint only does required synchronous work. Non-critical work such as notifications should be sent to a queue after commit.

I would measure p95/p99 latency, request rate, error rate, DB connection pool usage, transaction duration, lock wait time, conflict rate, queue lag, and tenant-level traffic patterns.

### 2. Duplicate event processing

Events should be treated as at-least-once delivery. Each approval event should have a stable `eventId` or idempotency key, such as `leaveRequestId + eventType + approvedAt`. Consumers like payroll and
notifications should store processed event IDs and ignore repeats.

On the producer side, I would use a transactional outbox table. The approve transaction updates the leave request and inserts one outbox row with a unique key like `(leaveRequestId, eventType)`. A worker publishes outbox rows to the queue and marks them published. This prevents publishing an event without the DB change, or losing an event after the DB change.

### 3. Audit logging

For approve/reject actions, I would write an immutable audit record in the same transaction as the status update. The record should include `tenantId`,
`leaveRequestId`, actor user ID, previous status, new status, changed fields, timestamp, request ID/correlation ID, and optional metadata like IP/user agent.

To avoid slowing the API, the audit write should be a simple append-only insert, not a complex reporting operation. Heavier processing, export, or compliance notifications can happen asynchronously from the audit table or outbox. Audit records should never be updated in normal application flows.



### SECTION 4

#### Scenario A: The Quick Win
Here's the cleaned-up, well-formatted version:

---

## On Flipping Status Back to PENDING

The risk with "flip the status back to `PENDING`" is that it makes the data lie. An approved leave request may already have:

- Reduced the employee's leave balance
- Notified payroll
- Triggered downstream notifications
- Created compliance expectations

Changing only the status would leave the balance wrong, produce a broken audit trail, and cause payroll or downstream systems to disagree with the application.

**Recommended approach — a guarded "Cancel Approved Leave" flow:**

Ship a cancellation path that only activates for safe, well-scoped cases — for example, leave that has not yet started, has not been exported to payroll, and belongs to a seeded demo tenant. This flow should:

1. Restore the balance in the same transaction
2. Mark the request as `CANCELLED` (not `PENDING`)
3. Record who cancelled it, when, and why
4. Emit a cancellation event through the same outbox/event path used by approval

For the demo, ship a visible button backed by real cancellation logic for eligible records, with clear disabled states for ineligible ones. A raw status flip to `PENDING` is not acceptable — it conceals a real business state change and can corrupt balance, payroll, and audit data.

---

## Scenario C: Conflicting Requirements

Legal retention and privacy deletion requirements can be reconciled by separating **retained leave facts** from **directly identifying employee data**.

Sick leave records must be retained for 7 years, but account deletion should remove or anonymize PII that is no longer required for that retention purpose.

**Data model approach:**

Distinguish operational user records from compliance records. On account deletion:

- **Anonymize the `User` record** — remove name, email, phone, address, and other direct identifiers; retain a stable internal employee reference only where legally justified
- **Retain sick leave records** — keeping tenant ID, leave type, dates, status history, approver/audit metadata, and a pseudonymous employee ID

**Governance:**

- Tightly permission access to retained sick leave records
- Encrypt at rest where appropriate
- Run a retention job that deletes or further anonymizes records after the 7-year window
- Log every deletion or anonymization action in the audit trail — without preserving unnecessary PII
