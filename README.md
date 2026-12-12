# Personal CRM

Leads, accounts, contacts, opportunities, activity and AI campaigns, built with
**Next.js 15** (App Router), **PostgreSQL** and **Prisma**.

## Run it on your computer

You need **Node.js 20.6+** and the Neon CLI, linked to the project:

```bash
npm i -g neon
neon login
neon init --agent claude --org-id <org-id> --project-id <project-id>   # writes .env.local
npm install
```

Add one line to `.env.local` (any long random text, keep it forever):

```
ENCRYPTION_KEY="paste-40-or-more-random-characters-here"
```

Then:

```bash
npm run db:migrate          # create/update the tables in Neon (give the change a short name)
npm run db:seed             # optional: sample data
npm run dev                 # open http://localhost:3000
```

The first visit shows **Create the first account**: that person becomes the
administrator at the top of the hierarchy.

## Put it online (Netlify + your personal GitHub)

1. Push this folder to a **private** repository on your personal GitHub (GitHub Desktop is easiest).
2. In Netlify: **Add new site › Import from Git › GitHub**, pick the repository. Build settings come from `netlify.toml`.
3. **Site configuration › Environment variables**, add:
   `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (same values as in `.env.local`), `ENCRYPTION_KEY` (same as local),
   and `SETUP_TOKEN` (a secret word you choose) if you haven't created your admin account yet.
4. Deploy. Each build applies database changes (`prisma migrate deploy`) before starting.
5. If you used `SETUP_TOKEN`: after creating your admin account, delete that variable in Netlify.

## Security

- **Sign-in:** email + password (bcrypt), sessions in httpOnly cookies (only a hash is stored),
  5 wrong passwords lock the account for 15 minutes, optional **two-step verification** (authenticator app).
- **Every page and action checks permissions on the server**; the middleware only sends signed-out visitors to the sign-in page.
- **Permission sets** decide what someone may do per object (read, create, edit, delete) plus
  *View all data*, *Manage users*, *Manage settings*. A person's sets add up.
- **Hierarchy** (Settings › Hierarchy, drag and drop): people see, edit and manage everything owned by people
  in roles below theirs. Managers can't hand out rights they don't have themselves.
- **Security log** of sign-ins, failed attempts and admin changes (Settings › Security).
- Security headers (no framing, HSTS, nosniff), secrets only in environment variables.

## How the code is organised

```
prisma/
  schema.prisma        all tables (objects, activity, campaigns, custom fields, layouts, reports)
  seed.ts              sample data
src/lib/
  objects.tsx          the object registry: fields, list columns and search for each object
  queries.ts           reading data (lists, search, records, activity)
  actions.ts           saving data (server actions): records, activity, convert lead, fields, list views
  activity.ts          one function to log activity; keeps "last contacted / last reply / bounced" up to date
  forms.ts, format.ts  form parsing and display helpers
src/app/(crm)/
  page.tsx             dashboard
  [object]/            generic list, record, new, edit and new-list pages for leads, accounts, contacts, opportunities
  pipeline/            drag-and-drop opportunity board
  campaigns/           campaign list
  settings/            account, email & calendar, objects & fields, page layouts
src/components/        top bar, open records row, tables, activity panel, forms
```

**Why it's fast:** pages are server components that query PostgreSQL directly
(no extra API hop), lists use indexed columns, and saving uses server actions.

**Custom fields:** definitions live in `FieldDefinition` (max 25 per object,
checked in `createField`); values live in each record's `custom` JSON column,
so adding a field never needs a database migration.

## What works now (phase 1)

- Top tabs, **Open records** row (remembered in your browser), Settings button
- Leads, Accounts, Contacts, Opportunities: list with **search**, status filters,
  saved **list views** (filters + columns), create, edit, record page
- Record pages: header, details incl. custom fields, related lists, **Activity**
  panel with logging (email, call, meeting, note + description) and filters
- Contacts: last contacted / last reply, contact history, **bounce flag** with
  "update email & clear flag"
- Leads: **convert** to account + contact + opportunity (activity moves along)
- Opportunities: stage bar and **drag-and-drop board**
- Dashboard with live numbers, campaign list with results
- Settings: account details, **Objects & fields** (create/delete custom fields, 25 limit)

## Email (Spacemail)

- Settings › Email & calendar › **Connect Spacemail**: each person connects their own
  mailbox (IMAP `mail.spacemail.com:993`, SMTP `mail.spacemail.com:465`). The password is
  stored encrypted with `ENCRYPTION_KEY`.
- **Send email** on a contact or lead: sent from your mailbox, copied to Sent, logged in Activity.
- **Sync now** reads new inbox and Sent emails (first time: last 30 days) and logs the ones
  from/to contacts and leads. Bounce messages flag the contact as bounced.
- Code: `src/lib/mail.ts` (IMAP/SMTP), `src/lib/mail-actions.ts`, `src/components/MailForms.tsx`.

## Deleting

- Tick rows in any list (leads, accounts, contacts, opportunities, campaigns, lists, reports)
  and click **Delete selected**. Every delete asks for confirmation.
- Activities can be deleted from the opened activity; comments by their author.
- `npm run db:wipe -- --yes` empties all business records (keeps users and settings).

## Reports

- **New report** › pick the main object (leads, accounts, contacts, opportunities) and add related
  objects: the account, plus one list (contacts, opportunities or activities), each "with or
  without" or "only with". That's the report type, like Salesforce custom report types.
- The report page shows results only; **Edit report** opens the builder with a live preview:
  columns (drag to reorder), filters with AND/OR, value pickers and relative dates
  ("this month", "last 30 days"), grouping (dates by day/week/month/quarter/year),
  sum/average/lowest/highest, sorting, and bar / pie / line charts.
- Shared reports can't be edited by others, but **Save a copy** works for everyone.
- Code: `src/lib/report-types.ts` (definitions), `src/lib/reports.ts` (engine),
  `src/components/ReportForms.tsx` (builder), `src/components/ReportChart.tsx` (charts).

## Calendar

- Week and month view; click an empty slot to add, drag to move, drag the bottom edge to resize.
- Events link to a lead, contact, account or opportunity and appear in its Activity.
  "Schedule" on a record page opens a new event linked to it.
- Invitations: tick "Send calendar invitations" and attendees get a normal calendar invite
  from your Spacemail mailbox; moves and deletes can send updates or cancellations.
- Two-way sync with your Spacemail calendar (CalDAV, `caldav.spacemail.com`, same login as the
  mailbox). Runs when you open the calendar (at most every 5 minutes) or with "Sync".
  Repeating Spacemail events show here but are changed in Spacemail.
- Code: `src/lib/calendar.ts`, `src/lib/calendar-actions.ts`, `src/components/Calendar.tsx`.

## Next build steps

1. Automatic background email sync (now: “Sync now” button)
2. AI campaigns: write steps with AI, send the sequence from your mailbox
3. Dashboards made of saved reports (`Dashboard`)
4. Drag-and-drop page layout editor with record tabs (`PageLayout`)
