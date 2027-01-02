---
title: grepthink
weight: 2
summary: One place to run a software-engineering course, used for UC Santa Cruz's CSE 115 and adopted by Istinye University. I TA'd the course while it ran on spreadsheets, then led the v2 rebuild.
stack: [TypeScript, React 19, Vite, SCSS, Python, FastAPI, Supabase Postgres, Vercel]
metrics:
  - primary developer, with more than 300 merged pull requests and about 1,800 of the 2,350 commits since January 2026
  - an MCP connector with its own OAuth server lets Claude or ChatGPT fill a team's scrum board
  - entry bundle cut 57% (416 → 179 kB) with lazy routes; up to 40% fewer database round trips on hot routes by selecting on write
links:
  live: https://www.grepthink.com
  github: https://github.com/grepthink2/grepthink2.0
---

CSE 115 is UC Santa Cruz's software-engineering series. Students work in teams, some of them on
projects sponsored by companies. While I was TAing it, most of the course ran on the instructor's
Excel sheets, and that led to confusion and delays. A lot of that work could be automated,
scheduling included.

The students had their own version of the problem. A team talked in one app, kept its documents in
another and ran its scrum board in a third, usually GitHub or the campus GitLab. Nobody teaching
the course could see all of it.

GrepThink puts it in one place. Teams form there, file their status reports, meet their TA and run
their scrum board. Instructors can see how every team is doing. A team can connect its Discord for reminders, and Slack is next.

Students can also hand over the typing. They add GrepThink to Claude or ChatGPT, paste in the
team's plan, and the assistant drafts the sprints, stories and tasks. It shows the whole plan
first, and nothing is added until the student says yes. It can add to the board but not edit or
delete what's there.

The part I'd defend is the roles. A student in one class can be a TA in another, so your role
comes from the class and not from your account. Each class also belongs to a school, which is how
an instructor at Istinye University in Istanbul could run a course on it without a special build.

It's React and TypeScript in front of FastAPI and Postgres, open source under AGPL-3.0. Students
from the course have contributed too.
