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

## Next build steps (phase 2)

1. Gmail / Outlook connection (OAuth) and automatic email logging + bounce detection
   (the tables `MailboxConnection` and `Activity.messageId` are ready)
2. AI campaigns: write steps with AI, send from your mailbox, track replies
3. Calendar screen + Google/Outlook calendar sync (`CalendarEvent`)
4. Report builder and dashboards (`Report`, `Dashboard`)
5. Drag-and-drop page layout editor with record tabs (`PageLayout`)
6. Sign-in, if the CRM will run on a server instead of only your computer
