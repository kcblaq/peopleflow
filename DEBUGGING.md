# Debugging: Double Leave Balance Deduction

## Identify what went wrong

The sample code reads the leave request, checks that it is `PENDING`, reads the employee balance, deducts the balance, and only then updates the leave request status. Those operations are not wrapped in a database transaction and no rows are locked. If two approval requests arrive at nearly the same time, both can read the same `PENDING` status and the same balance before either update is committed.

## Why the balance was deducted twice

Both requests passed the status check because they both saw `PENDING`. Both then loaded the same employee balance and wrote a deducted balance. Since the status transition and balance decrement were separate, non-atomic operations, the app had no reliable guard that said, "only the first approval may proceed."

## Corrected approach

The implementation in this codebase fixes this in `LeaveRequestsService` by using a transaction, row-level locks, and a status transition guard:

```ts
return prisma.$transaction(async (tx) => {
  const [leaveRequest] = await tx.$queryRaw`
    SELECT "id", "employeeId", "status", "daysRequested"
    FROM "LeaveRequest"
    WHERE "tenantId" = ${tenantId}
      AND "id" = ${requestId}
    FOR UPDATE
  `;

  if (!leaveRequest) throw new NotFoundException('Leave request not found.');
  if (leaveRequest.status !== 'PENDING') {
    throw new ConflictException('Only pending leave requests can be approved or rejected.');
  }

  const [employee] = await tx.$queryRaw`
    SELECT "id", "annualLeaveBalance"
    FROM "User"
    WHERE "tenantId" = ${tenantId}
      AND "id" = ${leaveRequest.employeeId}
    FOR UPDATE
  `;

  if (leaveRequest.daysRequested > employee.annualLeaveBalance) {
    throw new BadRequestException('Insufficient leave balance.');
  }

  await tx.user.update({
    where: { id: leaveRequest.employeeId },
    data: { annualLeaveBalance: { decrement: leaveRequest.daysRequested } },
  });

  return tx.leaveRequest.update({
    where: { tenantId_id: { tenantId, id: requestId } },
    data: { status: 'APPROVED', approvedBy: approverId, approvedAt: new Date() },
  });
});
```

## Why this works

`FOR UPDATE` locks the leave request row so the second approval must wait until the first transaction finishes. When the second transaction resumes, it sees the updated status and fails with `409 Conflict` instead of deducting the balance again. The employee row is also locked before reading and decrementing balance, so balance checks and updates are consistent.

## Preventing recurrence

Keep the concurrent approval e2e test in `test/leave-concurrency.e2e-spec.ts`; it fires two identical approval requests with `Promise.all()` and expects one `200` and one `409`. For production event publishing, use a transactional outbox table with a unique event key like `(leaveRequestId, eventType)` so `leave.approved` is emitted once. If clients retry approval requests, add an idempotency key per actor/action/request and return the original result for
duplicate retries.
