# Working agreements

## Ask before building

- Before implementing anything, ask the critical questions that are relevant: where the request leaves room for
  more than one reasonable design, scope or data shape, or where a choice is hard to undo (data model, stored
  formats, what gets deleted or overwritten, what ships to players).
- Skip questions with an obvious answer and ones the code, the README or earlier answers already settle. Don't
  ask just to confirm the plan.
- Ask them together, up front, before writing code, not one at a time mid-way.

## Suggest answers

- Every question comes with concrete answer suggestions made for this request: real options drawn from the code
  and data as they are (names, counts, what each choice would change), not generic yes/no.
- Put the recommended option first and mark it (Recommended), with a short note on its trade-off.
- Use multi-select when the options can be combined, and always leave room for the user's own answer.
