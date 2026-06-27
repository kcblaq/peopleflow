

## Description

PeopleFlow is a NestJS API for tenant-scoped leave request workflows.

Swagger documentation is available at `/docs` when the app is running.

## API

All PeopleFlow endpoints require the `X-Tenant-Id` header so data stays scoped
to the current tenant.


### QUESTIONS:
SECTION 1:
1. ### Who approved leave?
The user role that can approve a leave must be an `ADMIN`, used as the manager here.

2. ### Are approvers required to be managers?
YES.

3. ### Are half-days supported or only full days?
NO. Leave is currently calculated in full calendar days only. Half-day leave is not
supported yet. The API calculates `daysRequested` from `startDate` and `endDate`
as an inclusive date range, so a request from July 6 to July 10 counts as 5 days, even though the value is formatted as float to give room to when that is to be improved.

4. ###  Do weekends and public holidays count against leave balance?
YES, currently weekends count against leave balance.
Public holidays also count, because there is no public-holiday calendar or exclusion logic in the app right now.
The service calculates leave as a simple inclusive calendar-day range:
daysRequested = endDate - startDate + 1 day
So Friday to Monday counts as 4 days, not 2.

5. ### How are dates stored and compared?
Dates are stored as Prisma DateTime fields, which map to JavaScript Date objects in the app.  They are compared by exact timestamp values, not by local calendar-day strings.

6. ### What happens if two overlapping requests are submitted at nearly the same time?
The create flow runs inside a transaction and locks the employee row with `FOR UPDATE`. That means two near-simultaneous submissions for the same employee are serialized: one request gets the lock first, checks for overlap, and creates the leave request. The second waits, then checks overlap after the first request exists. if the second request overlaps an existing PENDING or APPROVED leave request, it fails with 409 Conflict.


7. ### How would you extend this for a multi-step approval chain?
I can extend this by seperating concerns, making review to have it's own schema and flow, seperate from the leaveRequest as it is now, and have status turned to `APPROVAL` only all the steps are fulfilled, making the endpoint change status in steps untill all the steps are checked before the status can finally change to `APPROVED`


8. ### How would you enforce tenant isolation in production?
Tenant isolation is already implemented to an extent, which can still be extended. Each request has a header request `X-Tenant-Id` that does this by adding the tenant the requester belongs to, and ensuring the aprover belongs to same tennant. To extend this in production, I can derive this from session, authenticated user claims, tokens etc to ensure a safer handling.



SECTION 2:

### Leave request rules

Only tenant admins can approve or reject leave requests. Approval and rejection
requests must include:

```http
X-Tenant-Id: tenant-001
X-User-Id: emp-001
```

The user identified by `X-User-Id` must belong to the same tenant and have the
`ADMIN` role.

Employees cannot have overlapping `PENDING` or `APPROVED` leave requests. During
submission, PeopleFlow locks the employee row in a transaction, checks for date overlap with `newStart <= existingEnd && newEnd >= existingStart`, and rejects overlapping requests with `409 Conflict`.

Employees also cannot submit a leave request for more days than their current
`annualLeaveBalance`; those requests are rejected with `400 Bad Request`.


### Get employee leave balance

```http
GET /employees/:employeeId/leave-balance
X-Tenant-Id: tenant-001
```

Returns the employee's current annual leave balance.

Example response:

```json
{
  "employeeId": "emp-002",
  "tenantId": "tenant-001",
  "name": "John Doe",
  "email": "john@gmail.com",
  "annualLeaveBalance": 15
}
```

Responses:

- `200 OK` - leave balance returned successfully.
- `400 Bad Request` - `X-Tenant-Id` is missing.
- `404 Not Found` - employee does not exist for the supplied tenant.

## Project setup

```bash
$ npm install
```

## Seed the database

Make sure `DATABASE_URL` is set in your `.env`, then run:

```bash
$ npx prisma db seed
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```
