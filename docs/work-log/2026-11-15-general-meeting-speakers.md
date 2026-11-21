# General meeting speakers added on production

**Date:** 2026-11-15
**Type:** Production data write by the orchestrator, at the user's request. No code change; no pipeline phases apply.

## User's words

"can you please update the meeting events in production with the information?" followed, after the planned changes were listed, by "go with your reading".

## What was written

Four `events` rows titled "General Meeting" (2026-12-03, 2027-01-07, 2027-02-04, 2027-05-06) had a "Speaker: <name>, on <topic>." sentence inserted into `description`. Titles, dates and locations are unchanged.

Statement, run once per row inside one transaction, each required to return exactly one row:

```sql
update events
   set description = $newDescription, updated_at = now()
 where id = $id
   and title = 'General Meeting'
   and start_date = $expectedStart
   and description = $seededDescription
returning id
```

## Row counts

- Before: 6 "General Meeting" rows from December 2026 to May 2027, none with a speaker.
- After: the same 6 rows; 4 updated, 2 untouched (2027-03-04 and 2027-04-01, for which no speaker was supplied).

## Follow-up write, 2026-11-18

User's words, after the program chair's corrections were summarised with the two proposed changes: "go ahead and update if it isn't already updated".

Neither change was already in place. The same pinned statement ran for two rows in one transaction, each returning exactly one row:

- 2026-12-03: the speaker's surname was corrected in the existing speaker sentence.
- 2027-03-04: a speaker sentence was added.

Row counts: the same 6 "General Meeting" rows before and after; 2 updated, leaving 5 with a speaker and 2027-04-01 without one.

## Notes

- The source note gave February 7, a Sunday; the speaker went on the February 4 general meeting and the meeting date was not moved.
- The edit could also have been made at `/admin/events/[id]`; events have no audit log, so the two routes leave the same record.

## Follow-up write, 2026-11-21

User's words: "also check my email and update the website with teh new speaker". Source: the program chair's reply of 2026-11-21 (the meeting organiser approved the speakers; no specific talk title).

- 2027-04-01: a speaker sentence was added ("Speaker: Bree Maxwell of ODNR, on OWLS and State Parks.").

Same pinned statement, one row in one transaction, returning exactly one row. A first attempt pinned `start_date` to the UTC instant the driver displayed and matched 0 rows, so the transaction rolled back with nothing written; the column holds wall-clock time, and the retry pinned `start_date::text = '2027-04-01 19:00:00'`.

Row counts: the same 6 "General Meeting" rows before and after; 1 updated, leaving all 6 with a speaker.
