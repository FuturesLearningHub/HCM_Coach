# HCM Coach: the "HCM Coach activity" flow (named team reports)

People who choose to give their **name, role and department** on first launch (it's optional, with Skip) are
recorded in a SharePoint list. HCM Coach can't write to SharePoint itself: it has no Microsoft sign-in and no
SharePoint permission. Instead it posts a small record to a Power Automate flow, the same way Manager Foundations
does, and the flow adds the row with Vanderbilt's own connection.

```
HCM Coach (side panel) ──HTTPS POST, one record──▶ Power Automate "When an HTTP request is received"
                                                     └─▶ SharePoint: Create item in "HCM Coach activity"
Engagement dashboard ◀── CSV export of the list (read in the browser, never uploaded)
```

## When a record is sent

| Event | When | Fields filled |
|---|---|---|
| `finished` | They reach the end of a process | process, processName, minutes |
| `stuck` | On a step, they leave the process in Oracle, or the guide can't find the step on the screen that fits it (once per step per run) | process, processName, step, stepText |
| `quiz` | They finish the end-of-process questions | process, processName, score, total |
| `rating` | They pick 1–5 stars | process, processName, stars |

Every record also has `name`, `role`, `department`, `when` (ISO time) and `version`. Nothing from Oracle,
no email, nothing typed into search or Ask. People who skipped send nothing named (anonymous counts only).

Sample body (posted as `text/plain`, so the browser sends it without a preflight):

```json
{"event":"stuck","name":"Pat Example","role":"HR partner","department":"Vanderbilt Libraries",
 "process":"voluntary-termination","processName":"Voluntary termination","step":5,
 "stepText":"Action: Resignation. Type: Voluntary. Reason: Voluntary Separation. Then Continue.",
 "minutes":null,"score":null,"total":null,"stars":null,"when":"2026-12-19T15:04:05.000Z","version":"2.0.0"}
```

## 1. The SharePoint list

Create a list called **HCM Coach activity** with these columns (Title is the person's name):

| Column | Type |
|---|---|
| Title | (built in) Name |
| Role | Single line of text |
| Department | Single line of text |
| Event | Single line of text |
| Process | Single line of text |
| ProcessName | Single line of text |
| Step | Number |
| StepText | Multiple lines of text |
| Minutes | Number |
| Score | Number |
| Total | Number |
| Stars | Number |
| When | Date and time (include time) |
| Version | Single line of text |

Limit who can read the list to the HCM team: it holds names.

## 2. The flow

1. Power Automate › **Create** › **Instant cloud flow**, trigger **When an HTTP request is received**.
2. In the trigger, **Who can trigger the flow**: **Anyone**. Leave the schema empty.
3. **Compose**, named `record`: `json(string(triggerBody()))`
4. **Create item** (SharePoint), site of your choice, list **HCM Coach activity**:
   - Title: `outputs('record')?['name']`
   - Role: `outputs('record')?['role']` · Department: `outputs('record')?['department']`
   - Event: `outputs('record')?['event']` · Process: `outputs('record')?['process']` · ProcessName: `outputs('record')?['processName']`
   - Step: `outputs('record')?['step']` · StepText: `outputs('record')?['stepText']`
   - Minutes: `outputs('record')?['minutes']` · Score: `outputs('record')?['score']` · Total: `outputs('record')?['total']` · Stars: `outputs('record')?['stars']`
   - When: `outputs('record')?['when']` · Version: `outputs('record')?['version']`
5. **Response**: status 200 (optional; HCM Coach doesn't wait for it).
6. Save, then copy the trigger's **HTTP URL**.

## 3. Turn it on in HCM Coach

Put the URL in `web/public/coach-config.json` and deploy the site:

```json
{ "activityFlow": "https://….logic.azure.com/workflows/…" }
```

Every copy of HCM Coach reads this file, so no rebuild or reinstall is needed. HCM Coach uses the address only if it
is a Power Automate address (`*.logic.azure.com`, `*.powerplatform.com` or `*.powerautomate.com`), so a changed
config file can't send names anywhere else. Until it's set, nothing named is sent.

The URL works like a password for adding rows: anyone with it can add a row. That's the same as Manager Foundations.
If it leaks, regenerate it in the trigger and update the config file.

## 4. The report

Open the list › **Export** › **Export to CSV**, then on the engagement dashboard (`/engagement`) choose
**People (named)** › **Choose the CSV export**. It groups people by department, with role, processes finished,
where each person got stuck, quiz scores and average rating. The file is read in the browser and never uploaded.
