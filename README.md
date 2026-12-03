# Team capacity

**See who works on what, and how full everyone's plate is.** Team capacity is a planner for
research groups and other small teams: people, research projects and activities (teaching,
supervision, networking), who is on what, with involvement, tasks, milestones and deadlines. It
can run as a single offline HTML file, or on a self-hosted server for a shared live workspace.

[![Tests](https://github.com/rtomkowski/teamcapacity/actions/workflows/tests.yml/badge.svg)](https://github.com/rtomkowski/teamcapacity/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**[Try it online](https://rtomkowski.github.io/teamcapacity/app/)** ·
**[User guide](https://rtomkowski.github.io/teamcapacity/guide.html)** ·
**[Download](https://rtomkowski.github.io/teamcapacity/downloads/Team-capacity.zip)** ·
**[Website](https://rtomkowski.github.io/teamcapacity/)**

![Home for a fictional research lab: what may be worth a look, the next dates and the team at a glance](docs/images/home.png)

## Features

- **The team at a glance:** Home says in one sentence what may be worth a look (people above
  their full-plate level, overdue milestones, projects without people, who has room) and lists the
  next dates.
- **Projects and activities as they really are:** research projects from proposal to finished
  with extensions; teaching periods, supervision, recurring meetings and events.
- **Involvement, not hours:** an optional percentage per assignment, task groups with ticked-off
  detailed tasks, and each person's own word on how full their plate is. Weekly hours and a
  capacity planner are there if the team switches them on.
- **Milestones, deadlines and timelines**, with moved dates remembered.
- **Shared work** across projects, with a dependency map of what waits on what.
- **Engagement grid and Analytics** with a takeaway in plain words above every chart.
- **Several teams**, and two fictional demo teams to try things out.
- **Share it your way:** team files in a shared folder that merge colleagues' changes, Excel,
  person cards as PDF, picture or PowerPoint, and timelines for Markwhen.
- Light and dark, two palettes, keyboard shortcuts, WCAG AA contrast.

| | |
|---|---|
| ![The Team page](docs/images/team.png) | ![Projects as cards](docs/images/projects.png) |
| ![The engagement grid](docs/images/engagement.png) | ![Analytics](docs/images/analytics.png) |
| ![Shared work](docs/images/shared-work.png) | ![Adding an assignment](docs/images/assignment.png) |

## Get started

1. Download [`Team-capacity.zip`](https://rtomkowski.github.io/teamcapacity/downloads/Team-capacity.zip)
   and unzip it, or just save [`Team capacity.html`](https://rtomkowski.github.io/teamcapacity/downloads/Team%20capacity.html).
2. Double-click `Team capacity.html`. It opens in Chrome, Edge, Firefox, Safari, Arc or Opera.
3. Look around the fictional Northfield demo team, then click the team name and **Create new team**.
4. Click **Save team** now and then and keep the `.json` file in a shared folder. In Chrome and
   Edge the app can auto-save to that file and merge colleagues' changes.

The [user guide](https://rtomkowski.github.io/teamcapacity/guide.html) explains everything.

**Privacy:** in offline mode teams are stored in your browser and files you save. In self-hosted
mode all teams are sent to your server and available to everyone with access. Optional weather
sends the chosen place to Open-Meteo. The public online version stores data only in your browser.

## Host a shared workspace

On a persistent server with Node.js 20.19+ (20.x) or 22.12+:

```sh
npm ci
npm run build
npm start
```

The server listens on `127.0.0.1:3000`. Put it behind an HTTPS reverse proxy that **authenticates
and authorizes every request**, including `/api/workspace`, and preserves the `Host` header. The
app itself has no login or per-user permissions: anyone who can reach it can read, replace or
delete all teams. Do not expose it directly to the internet. Set `PORT`, `HOST`, or `DATA_FILE`
as needed; the default data file is `data/workspace.json`. Use a persistent writable disk, run
only one server process per data file, and back up that file regularly. Do not edit the file
while the server is running. Run `npm run build` after updating the code and before starting the
server: it creates both the web app and the server's JavaScript data validation module.

Everyone using the server URL shares one workspace. Changes normally appear within a few seconds;
sync pauses while a dialog is open to protect unfinished edits. Concurrent changes to the same
record keep one version and set the other aside in Settings, Data and backups. If disconnected,
keep the tab open until it says **Saved to server**, or download a backup; a local recovery copy
is also retained for a reload in that tab. Browser storage is not a substitute for backups.
Existing local-only data is not uploaded automatically: export an all-teams JSON backup from the
old app, then import it in the server app (this replaces the shared workspace).

## For developers

React 19, TypeScript and Vite; `vite-plugin-singlefile` inlines everything into one HTML file that
opens from `file://`. Tests use Node's built-in test runner.

```
src/          the app (model.ts: data model and rules; main.tsx and views.tsx: the UI)
tests/        node:test suite (tests/fixtures: an anonymised sample plan)
demo-data/    the fictional demo teams (Northfield, Experimental Engineering) and portraits
docs/         user guide (Markdown), screenshots and website sources
scripts/      screenshots, website build, demo team builders
website/      the GitHub Pages site (built by scripts/build_site.py)
```

```
npm ci                              # Node.js 20.19+ (20.x) or 22.12+; tests need 22.18+
npm run dev                         # development server on 127.0.0.1
npm test                            # the test suite
npm run build                       # dist/index.html and the server validation module
npm run test:server                 # check server startup after building
npm start                           # serve a shared workspace on 127.0.0.1:3000
node scripts/screenshots.cjs        # screenshots of the demo teams into docs/images (Playwright)
python3 scripts/build_site.py       # website/ with the app, guide, guide PDF and ZIP (pandoc, Playwright)
```

The data model is in `src/model.ts` (`Plan`, file version 1); every field added since the first
version is optional, so older team files open unchanged. See [CHANGELOG.md](CHANGELOG.md) for the
history.

## License

MIT, Copyright (c) 2026 Robert Tomkowski (rtom@kth.se). Developed with the assistance of
Claude Code. See [LICENSE](LICENSE).
