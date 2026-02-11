# Notification Flows – Test Guide

This guide covers how to test all notification flows: automated script and manual UI steps.

---

## 1. Automated test (all types)

The script creates one notification of each type for a user and verifies they are stored correctly.

### Run

```bash
cd UA-1.0
npx tsx scripts/test-notification-flows.ts
```

Or:

```bash
npm run test:notifications
```

### Options

- **Target user**  
  Default: first active user in the DB.  
  To use a specific user:
  ```bash
  NOTIFICATION_TEST_USER_ID=<userId> npx tsx scripts/test-notification-flows.ts
  ```

- **Clean up after test**  
  Delete the created test notifications:
  ```bash
  CLEANUP_TEST_NOTIFICATIONS=1 npx tsx scripts/test-notification-flows.ts
  ```

### Expected output

- One line per type: `✅ <type>` or `❌ <type>`
- Summary: `Result: 12 passed, 0 failed (12 total)`
- Exit code 0 if all pass, 1 if any fail

### Types covered

| Type | Description |
|------|-------------|
| `assignment.created` | New assignment created |
| `assignment.submitted` | Student submitted assignment |
| `assignment.graded` | Submission graded |
| `ticket.created` | New recitation ticket |
| `ticket.submitted` | Ticket submitted for review |
| `ticket.approved` | Ticket approved |
| `ticket.rejected` | Ticket rejected |
| `evaluation.created` | Evaluation submitted |
| `evaluation.approved` | Evaluation approved |
| `message.received` | New message |
| `attendance.recorded` | Attendance marked |
| `registration` | Account/welcome |

---

## 2. Manual tests (full flow via UI/API)

These steps trigger real flows so you can confirm notifications are created and shown in the app.

### Prerequisites

- App running (`npm run dev`)
- Socket server running if using real-time notifications (`npm run dev:socket` or `npm run start:socket`)
- At least one **admin/super_admin**, one **teacher**, one **student** (and optional second user for messages)

---

### Assignment notifications

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| Assignment created | Admin/Teacher: create assignment for a student | Admins (and student in bulk-create) | `assignment.created` |
| Assignment submitted | Student: submit assignment (with content or attachment) | Teacher who assigned | `assignment.submitted` |
| Assignment graded | Teacher: grade a submission | Student | `assignment.graded` |

**Steps (high level):**

1. Log in as admin/teacher → Assignments → Create assignment for a student → Save.  
   Check: admins (and student for bulk) get “New Assignment Created”.
2. Log in as that student → Assignments → Open assignment → Submit (e.g. text + optional file).  
   Check: assigning teacher gets “New Submission” / “Assignment Submitted”.
3. Log in as teacher → Submissions / assignment → Grade.  
   Check: student gets “Assignment Graded”.

---

### Ticket notifications

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| Ticket created | Teacher: create sabq/sabqi/manzil ticket for student | Admins | `ticket.created` |
| Ticket submitted | Teacher/Student: submit ticket for review | Admins | `ticket.submitted` |
| Ticket approved | Admin: approve ticket | Student + teacher | `ticket.approved` |
| Ticket rejected | Admin: reject ticket | Teacher | `ticket.rejected` |
| Ticket reassigned | Admin: reassign ticket to another teacher | New teacher | `ticket.created` |

**Steps (high level):**

1. Log in as teacher → create ticket for student → Save.  
   Check: admins get “New Recitation Ticket” / `ticket.created`.
2. Submit ticket for review.  
   Check: admins get “Ticket Submitted for Review” / `ticket.submitted`.
3. Log in as admin → approve or reject.  
   Check: student/teacher get `ticket.approved` or teacher gets `ticket.rejected`.
4. (Optional) Reassign ticket to another teacher.  
   Check: new teacher gets “Ticket Reassigned to You” / `ticket.created`.

---

### Evaluation notifications

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| Evaluation created | Teacher: create & submit evaluation | Admins | `evaluation.created` |
| Evaluation approved | Admin: approve evaluation | Student + teacher | `evaluation.approved` |

**Steps (high level):**

1. Log in as teacher → Evaluations → Create/submit evaluation for a student.  
   Check: admins get “New Evaluation Submitted” / `evaluation.created`.
2. Log in as admin → Review evaluation → Approve.  
   Check: student and teacher get “Evaluation Approved” / `evaluation.approved`.

---

### Message notification

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| New message | User A sends message in conversation with User B | User B | `message.received` |

**Steps (high level):**

1. User A: open conversation with User B → send message (and optionally attachment).  
2. Check: User B gets “New Message” / `message.received` (and real-time if socket is on).

---

### Attendance notification

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| Absent/Late recorded | Admin: mark user absent or late | That user | `attendance.recorded` |

**Steps (high level):**

1. Log in as admin → Attendance → record a user as **absent** or **late** (not present).  
2. Check: that user gets “Absence Recorded” or “Late Arrival Recorded” / `attendance.recorded`.  
3. Same for bulk attendance: mark someone absent/late → same user gets `attendance.recorded`.

---

### Registration / assignment notifications

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| User registered | Admin: create new user | New user | `registration` |
| Teacher assigned to student | Admin: assign teacher to student | Student + teacher | `registration` |
| Students assigned to teacher | Admin: assign students to teacher | Teacher | `registration` |

**Steps (high level):**

1. Admin: create new user (e.g. student or teacher).  
   Check: new user gets “Welcome to Umar Academy Portal” / `registration`.
2. Admin: assign teacher to student.  
   Check: student gets “Teacher assigned”, teacher gets “Students assigned” (or similar) / `registration`.

---

### PDF assigned (message.received)

| Flow | Action | Who gets notified | Expected type |
|------|--------|-------------------|----------------|
| PDF assigned | Admin/Teacher: upload PDF and assign to students | Each assigned student | `message.received` |

**Steps (high level):**

1. Upload a PDF and assign to one or more students.  
2. Check: each assigned student gets “New PDF Assigned” / `message.received`.

---

## 3. Quick checklist

Use this to confirm each flow once:

- [ ] **Script**: `npm run test:notifications` → 12 passed, 0 failed
- [ ] Assignment: create → admins/student get `assignment.created`
- [ ] Assignment: submit → teacher gets `assignment.submitted`
- [ ] Assignment: grade → student gets `assignment.graded`
- [ ] Ticket: create → admins get `ticket.created`
- [ ] Ticket: submit for review → admins get `ticket.submitted`
- [ ] Ticket: approve → student + teacher get `ticket.approved`
- [ ] Ticket: reject → teacher gets `ticket.rejected`
- [ ] Ticket: reassign → new teacher gets `ticket.created`
- [ ] Evaluation: submit → admins get `evaluation.created`
- [ ] Evaluation: approve → student + teacher get `evaluation.approved`
- [ ] Message: send → other participant gets `message.received`
- [ ] Attendance: mark absent/late → user gets `attendance.recorded`
- [ ] User: register → new user gets `registration`
- [ ] Teacher/students: assign → student/teacher get `registration`
- [ ] PDF: assign to students → each gets `message.received`

---

## 4. Verifying in the UI

- **Bell icon**: Unread count and list; each item shows type, title, message.
- **Notification list page** (if present): Filter by type and confirm each flow’s type appears.
- **Links**: Click notification → should navigate to the correct page (assignments, tickets, evaluations, messages, attendance) using the `link` field.

---

## 5. Troubleshooting

- **No notifications in UI**  
  - User must be logged in.  
  - Check API: `GET /api/notifications` with valid Bearer token.  
  - If using real-time: ensure socket server is running and client connects.

- **Script fails with “No user found”**  
  - Create at least one user (e.g. run `npm run create-super-admin`) or set `NOTIFICATION_TEST_USER_ID`.

- **Script fails with validation error**  
  - Ensure `Notification` model and enum in `src/lib/db/models/Notification.ts` match the types in `scripts/test-notification-flows.ts`.

- **Wrong or missing type/link**  
  - Confirm the API route that performs the action (e.g. create assignment, approve ticket) uses the correct `type` and `link` when creating the notification (see `100_PERCENT_ALIGNMENT_COMPLETE.md` and code references there).
