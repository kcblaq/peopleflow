
## 1. Which AI tools did you use, if any?

I used Codex as an AI coding assistant inside my development environment.

## 2. How did you use them?

I used it to inspect the existing NestJS/Prisma codebase, add API features, write and relocate tests, update documentation, and reason through concurrency, tenant isolation, approval safety, and balance-deduction edge cases. I also used it to turn design and debugging prompts into concise markdown notes.

## 3. Which generated code did you modify and why?

I modified generated suggestions several times after reviewing actual code behavior:

- The initial leave-balance feature was adjusted to fit the existing `X-Tenant-Id` middleware and Swagger style
- The race-condition test was moved from the service unit test into `test/leave-concurrency.e2e-spec.ts`, which is the correct ownership boundary for that kind of test
- The leave request creation logic was strengthened after review to use a transaction, employee row locking, overlap checks, and leave-balance validation


## 4. What AI suggestions did you reject and why?

**Seperation of test files** — Instead of having all the test files inside each feature, I seperated the concern by puting the ones outside those scopes inside the /test folder

**Seed command** — I rejected documenting `npx ts-node prisma/seed.ts` as the main seed command after checking `prisma.config.ts`. The correct project-level command is `npx prisma db seed`, since Prisma already delegates to the seed script.

**Race-condition test scope** — I avoided treating the race-condition check as a unit test only. The better coverage is e2e-style through the HTTP endpoint, because the bug spans route, guard, service, transaction, and response behavior together.
**- Outdated prisma code setup** - Prisma 7 has a different setup for it to work, so set it up using their documantation.

## 5. What technical decisions were entirely yours?

- Keep balance deduction synchronous inside approval
- Use database transactions and `FOR UPDATE` locks for both approval and submission races
- Reject overlapping leave requests with `409 Conflict`
- Enforce tenant and admin checks at the application boundary
- Document production recommendations such as idempotency keys and transactional outbox records
- Keep the solution within the existing monolith rather than introducing new infrastructure or abstractions beyond the scope of this project
- The technologies used

## 6. What part would you be most comfortable defending in a technical interview?

The concurrency and consistency work. Specifically:

- Locking the leave request row before approval
- Locking the employee row before balance deduction
- Checking status transitions inside the transaction
- Preventing overlapping submissions with a conflict guard
- Proving the behavior with concurrent e2e tests using `Promise.all()`
- Database design and schema/relationship modeling
- Data validations with DTOs 

