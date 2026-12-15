# CLAUDE.md — AP Networking course repo (k0b41t/apnet-course-repo)

This repo follows the rules in the AI Education guide's [`CLAUDE.md`](https://github.com/k0b41t/ai-edu/blob/main/CLAUDE.md): the owner decides, Claude drafts; commits go straight to `main` with no branches or pull requests; outline before drafting; ask on judgment calls; nothing is deleted without approval (superseded material goes to `archive/`).

## Course-specific rules

- **What vs. how.** This repo holds how the course is taught. AI targets, rationale and rubrics live in `k0b41t/ai-edu`; lessons link to them by target ID (NET-1 to NET-6) and never copy them.
- **Templates.** Every unit, lesson, lab and project starts from `course-guide/templates/`. Each unit README opens with grade band, duration, learning objectives, materials and standards alignment.
- **College Board.** Cite topic, learning objective, essential knowledge and skill codes from the 2026–27 pilot framework. Name College Board resources by topic; don't copy them. The framework PDF is copyrighted and is not stored in this repo. Never store or host College Board PDFs, documents or screenshots in this repo or on the student site: link to the public College Board page instead. If there's no public link, it isn't meant for students.
- **Equipment.** MikroTik hardware running RouterOS, RouterOS virtual machines (Cloud Hosted Router), and Raspberry Pis for small servers and projects. Teach the concept first, then the RouterOS steps. Hardware and software can be named; AI tools cannot.
- **AI.** Name AI by type, never by product. Students use only district-approved, district-provisioned tools. Every AI activity has a no-AI alternative and written safeguards. Network secrets (passwords, keys, real internal addresses, configurations) never go into an outside AI tool (NET-4). Agentic tools run only inside the isolated lab or a virtual lab.
- **Lab safety.** Every lab follows `course-guide/lab-safety-and-setup.md`: isolated lab network only, no scanning or capture outside the lab, electrical and cabling safety.
- **Keep the maps current.** When a lesson is added or moved, update `course-guide/standards-map.md`.

## Student site (ap-networking.parallax-labs.org)

- `site-src/build.mjs` builds the student site from this repo's Markdown into `site/`, which Spacefast publishes (Space "AP Networking", output directory `site`). **Rebuild and commit `site/` whenever course Markdown changes:** `cd site-src`, `npm install`, `npm run build`.
- Student-facing only. Any `## ` section whose heading contains "teacher" is left off the site, so keep setup notes, hidden faults and answer keys under such headings. Answer keys belong on the instructor site, not here.
- Lesson plans are not on the student site; links to them point at the AI Education curriculum (parallax-labs.org/ai-edu/ap-networking-course/).
- Vela labs for this course come from vela `docs/labs/labs.json` entries with `"course": "apnet"`.
