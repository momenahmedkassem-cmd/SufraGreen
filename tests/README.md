# Tests

Everything here runs against throwaway databases in a temp folder. It never
touches `data/` and never talks to the live site.

```bash
npm test            # server checks + browser checks
npm test -- --no-ui # server checks only (no Chrome needed)
```

The browser checks need Chrome and `puppeteer-core`:

```bash
npm install                 # installs puppeteer-core (dev only)
CHROME_PATH=/usr/bin/google-chrome npm test
```

## What is covered

**`tests/api.test.js`** — runs twice, once on a seeded database and once on a
brand new empty one:

- health, static pages, the version the site reports
- the database file is never served over the web, cross-site POST is refused
- an anonymous visitor gets no session and sees masked partner codes
- kitchen sign-in: wrong code refused, right code accepted, cookie is HttpOnly
- sending food: missing description, zero weight and a past use-by are refused
- a valid shipment is created as Pending Pickup with a PIN
- the partner's daily capacity guard refuses an overweight shipment
- accept with a window, refuse a second accept, decline with a reason
- an offer past its use-by time cannot be accepted
- messages between the two sides, and a stranger cannot read them
- handover confirmed with a photo, the photo is served, a fake image is refused
- admin sign-in, wrong password refused, kitchen session cannot read the audit log
- the audit log records what happened
- the three CSV exports (with the Excel BOM)
- a backup downloads as a real SQLite file
- sign out, and sign out of other devices
- empty install: healthy, no data, owner account works, reset needs the password
- repeated wrong passwords are rate limited

**`tests/ui.test.js`** — a real Chrome at phone sizes:

- a kitchen signs in through the code gate on screen
- no sideways scrolling at 320, 360 and 390 px, in Arabic and English, for a
  visitor, a kitchen, a partner and the admin
- no English left anywhere in the Arabic interface (data and the brand excepted)
- the desktop layout at 1280 px
