# AP Networking — Course Repository

**Students:** everything for the course is on the student site, <https://ap-networking.parallax-labs.org>.

The full AP Networking course for the Digital Technology pathway (AP CSP → AP Networking → AP Cybersecurity): units, lessons, labs, projects and handouts.

| | |
|---|---|
| **Course** | AP Networking (College Board, AP Career Kickstart). Final pilot in 2026–27; national launch in 2027–28 |
| **First taught (this repo)** | 2027–28 school year |
| **Grade band** | 9–12 (usually taken in grade 10 or 11) |
| **Length** | Full year, about 175 instructional days |
| **Prerequisites** | None required by the College Board. In this pathway, students come from AP CSP. |
| **Lab equipment** | MikroTik routers, switches and access points running RouterOS; RouterOS in virtual machines (Cloud Hosted Router); Raspberry Pis for small servers and projects. See [lab safety and setup](course-guide/lab-safety-and-setup.md). |
| **AI tools** | District-approved, district-provisioned tools only, named by type (see [AI in this course](course-guide/ai-in-this-course.md)) |
| **License** | MIT (see `LICENSE`) |

## How this repo fits with the AI Education guide

This repo holds **how the course is taught**. The [AI Education guide](https://ai-ed.omegabluecs.com/) (repo [`k0b41t/ai-edu`](https://github.com/k0b41t/ai-edu)) holds **what is taught, why, and how it is assessed**: the CTE graduate profile, the AP Networking AI targets (NET-1 to NET-6), their rationale and their rubrics. Lessons tag the targets they teach and link back to them; they never copy them.

| Target | What students can do | Rubric |
|---|---|---|
| [NET-1](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-1--troubleshoot-with-and-without-ai-cb) | Troubleshoot with and without AI | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-1--troubleshoot-with-and-without-ai) |
| [NET-2](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-2--prompt-for-and-evaluate-ai-network-designs-cb) | Prompt for and evaluate AI network designs | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-2--prompt-for-and-evaluate-ai-network-designs) |
| [NET-3](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-3--choose-security-controls-with-and-without-ai-cb) | Choose security controls with and without AI | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-3--choose-security-controls-with-and-without-ai) |
| [NET-4](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-4--collaborate-with-ai-and-protect-network-data-cb--ext) | Collaborate with AI and protect network data | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-4--collaborate-with-ai-and-protect-network-data) |
| [NET-5](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-5--how-machine-learning-watches-the-network-ext) | Explain how machine learning watches the network | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-5--how-machine-learning-watches-the-network) |
| [NET-6](https://ai-ed.omegabluecs.com/cte-ap-networking/#net-6--ai-on-the-network-and-ai-in-network-jobs-ext) | Explain AI on the network, and AI in network jobs | [Rubric](https://ai-ed.omegabluecs.com/rubrics-ap-networking/#net-6--ai-on-the-network-and-ai-in-network-jobs) |

## Course map

| Unit | Title (College Board) | Days | Status |
|---|---|---|---|
| 1 | [Managing My Connections](units/01-my-connections/) | ~30 | Approved |
| 2 | [Managing My Shared Connections](units/02-my-shared-connections/) | ~45 | Approved |
| 3 | [Managing Many Connections](units/03-many-connections/) | ~50 | Approved |
| 4 | [Managing Our Global Connections](units/04-global-connections/) | ~40 | Approved |
| — | Exam review and AP Exam (May) | ~10 | — |

Calendar: [pacing](course-guide/pacing.md). Where every College Board topic and AI target is taught: [standards map](course-guide/standards-map.md). Students who skip this course: [skip check](course-guide/skip-check.md).

## Repo layout

```
README.md                 this file
site-src/                 builds the student site (ap-networking.parallax-labs.org)
site/                     the built student site (published by Spacefast)
CLAUDE.md                 rules for editing this repo
course-guide/
  pacing.md               year calendar
  standards-map.md        College Board topics, LOs and AI targets → lessons
  cb-resources.md         College Board resources and unit scenarios
  ai-in-this-course.md    AI types, access, safeguards, network-data rules
  lab-safety-and-setup.md lab network, equipment, RouterOS VMs, Raspberry Pis, safety
  skip-check.md           practical check of NET-1–NET-5 for students who skip this course
  templates/              unit, lesson, lab and project templates
handouts/                 course-wide: troubleshooting log, AI-use log, redaction checklist
units/NN-name/
  README.md               unit overview and header
  lesson-NN-name.md       one file per lesson
  labs/  projects/  handouts/
```

## Using College Board materials

College Board materials (the course framework, AP Classroom, unit scenarios and exam information) are used as published. Lessons name the resource and topic; they don't copy it.

## Framework note

Topic, learning objective and skill codes come from the College Board's **AP Networking Course Framework for the 2026–27 pilot**, checked against the owner's pilot copy (February 2026). The College Board has not yet published the final version for the 2027–28 launch, the exam format or unit weightings. When it does, every code in this repo will be checked again.

The framework's examples use generic commands and some from other vendors. Lessons teach the concept and show the RouterOS equivalent.

*Last verified: 2026-12-06.*
