---
name: Smart Project Gatekeeper
description: A calm departure board for project go / no-go decisions before a contract is signed.
colors:
  board: "#1c1b19"
  board-raised: "#242320"
  board-rule: "#363430"
  chalk: "#ece7de"
  chalk-muted: "#c4bdb2"
  chalk-faint: "#9c958b"
  ticket-paper: "#f2efe8"
  ticket-ink: "#1b1917"
  gate-red: "#c8432f"
  status-go: "#2f7d5c"
  status-conditional: "#e0b04a"
  status-conditional-ink: "#1f1a0d"
  status-nogo: "#9a3346"
typography:
  display:
    fontFamily: "Barlow Condensed, Bahnschrift, DIN Condensed, Arial Narrow, sans-serif"
    fontSize: "5.5rem"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "0em"
  headline:
    fontFamily: "Barlow Condensed, Bahnschrift, DIN Condensed, Arial Narrow, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1.05
  title:
    fontFamily: "Barlow Condensed, Bahnschrift, DIN Condensed, Arial Narrow, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.05
  body:
    fontFamily: "Segoe UI, Helvetica Neue, system-ui, -apple-system, Noto Sans, Roboto, Arial, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Barlow Condensed, Bahnschrift, DIN Condensed, Arial Narrow, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    letterSpacing: "0.06em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "14px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "20px"
  lg: "32px"
  xl: "48px"
  section: "64px"
components:
  button-primary:
    backgroundColor: "{colors.chalk}"
    textColor: "{colors.board}"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "#f7f4ee"
    textColor: "{colors.board}"
  button-ghost:
    backgroundColor: "{colors.board}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "52px"
  button-ghost-hover:
    backgroundColor: "{colors.board-raised}"
  button-ink:
    backgroundColor: "{colors.board}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  status-go:
    backgroundColor: "{colors.status-go}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    padding: "0.28em 0.8em"
  status-conditional:
    backgroundColor: "{colors.status-conditional}"
    textColor: "{colors.status-conditional-ink}"
    rounded: "{rounded.pill}"
    padding: "0.28em 0.8em"
  status-nogo:
    backgroundColor: "{colors.status-nogo}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    padding: "0.28em 0.8em"
  status-neutral:
    backgroundColor: "{colors.board-raised}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.pill}"
    padding: "0.28em 0.8em"
  gate-sign:
    backgroundColor: "{colors.gate-red}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    height: "32px"
  result-dialog:
    backgroundColor: "{colors.board}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.xl}"
    width: "min(1040px, calc(100vw - 32px))"
  ticket:
    backgroundColor: "{colors.ticket-paper}"
    textColor: "{colors.ticket-ink}"
    rounded: "{rounded.xl}"
---

# Design System: Smart Project Gatekeeper

Scope: the public pages (Beranda, Coba gratis, Masuk) and the assessment result dialog. The technical dashboard behind the login is a separate light working interface with its own stylesheets (`web/css/app.css`, `web/css/web.css`) and is not described here.

## Overview

**Creative North Star: "The Calm Departure Board"**

Every proposal is a departure, and leadership approval is the last gate before the company is bound by a contract. The page is the board in the terminal: a warm charcoal house, ivory lettering, rows of example projects whose status is computed when the page opens. It borrows the board's order and legibility, not its noise. No split-flap boxes, no letters that flip like a scoreboard: values change with a short fade, and status lives in a quiet, always-labelled pill.

The audience is project and portfolio managers deciding whether a proposal goes to the client. The tone is formal and business-first: public pages never mention model internals. Density is generous on the landing page and tighter inside the result dialog, where the decision, score, assumptions and risk drivers must be scannable in one pass. The result body is printed on "ticket paper", a light sheet under the dark header, so a decision reads like a document someone can take into a meeting.

The design rejects the arena look an earlier pass drifted into: no all-caps shouting, no saturated reds, no per-letter boxes, no hard flip motion.

**Key Characteristics:**
- Warm charcoal board, ivory text, one muted brand red reserved for the gate sign and the route line.
- Condensed display type in sentence case; uppercase only for tiny column labels and the gate sign.
- Status is always a word in a pill; colour only reinforces it.
- Flat surfaces; depth comes from tone (board, raised row, paper), never from shadows.
- Motion is soft and short, and fully removed under reduced motion.

## Colors

A low-contrast warm dark palette with one quiet red and three status colours that only appear inside labelled pills.

### Primary
- **Gate Red** (gate-red): the gate sign in the header, the gate marker and the travelled part of the route line. White text on it passes 4.9:1. Never used for buttons, links or the NO-GO status.

### Neutral
- **Board Charcoal** (board): page background, dialog header, ink buttons on paper.
- **Raised Board** (board-raised): hovered board rows, neutral status pills, the gate sign's label half.
- **Board Rule** (board-rule): 1px dividers between board rows and dialog sections.
- **Chalk** (chalk): primary text on the board, primary button fill.
- **Chalk Muted** (chalk-muted): body and lede text, navigation at rest.
- **Chalk Faint** (chalk-faint): column labels, waiting states, the outlined "dim" pill.
- **Ticket Paper** (ticket-paper) and **Ticket Ink** (ticket-ink): the result body, the boarding-pass summary, the form panel and the login card.

### Status
- **Go Green** (status-go), **Conditional Amber** (status-conditional, with its own dark ink), **No-Go Wine** (status-nogo). Used only as pill fills for GO, GO Bersyarat and NO-GO, and for driver bars in the result body.

### Named Rules
**The One Red Rule.** Gate Red marks the gate and nothing else. A second red element on screen means something is wrong.

**The Labelled Status Rule.** A status colour never appears without its word. GO, GO Bersyarat and NO-GO are always written inside the pill.

## Typography

**Display Font:** Barlow Condensed (with Bahnschrift, DIN Condensed, Arial Narrow), self-hosted at 500, 600 and 700.
**Body Font:** the system sans stack (Segoe UI, Helvetica Neue, system-ui).

**Character:** a narrow, signage-like display face gives the board its terminal feel; the system sans keeps long explanations plain and fast to read.

### Hierarchy
- **Display** (500, up to 5.5rem, fluid by viewport width, 1.02): the landing hero, the closing call to action, the loader title. Sentence case, at most two lines.
- **Headline** (600, clamp 2rem to 3rem, 1.05): section heads such as "Gate terakhir sebelum perusahaan terikat". Max about 22ch.
- **Title** (600, 1.875rem, 1.05): board header, dialog title (1.625rem), ticket section heads.
- **Body** (400, 1.1875rem, 1.6): ledes and captions, max 60–62ch. Dialog prose runs at 1rem to 1.125rem.
- **Label** (500, 1rem, 0.06em, uppercase): board column heads and small section labels only.

### Named Rules
**The Sentence Case Rule.** Titles, navigation, buttons and statuses use sentence case. Uppercase is limited to labels of three words or fewer.

**The Plain Letter Rule.** Text is never split into per-letter cells. A changing value is one text node that fades out and back in.

## Layout

A single centred column, max 1320px, with 32px side padding (18px on phones). The landing page reads top to bottom as the board story: hero and actions, today's departures, the 45-in-100 statement, the route to the gate, what leadership receives, the test results, and a closing call to action. Sections are separated by generous vertical space (64px and up) and the occasional 1px rule.

The board is a five-column grid (time, project, contract, score, status) whose type scales down at 1340px and 400px. Below 860px each row becomes two lines, with time, score and status on top and the project name below, and the contract column hides. The route is a horizontal map on desktop and becomes vertical below 760px with labels beside the line. The result dialog is a centred sheet (max 1040px) that becomes full-width on phones. Breakpoints in use: 1340, 1180, 1100, 900, 860, 760, 640, 480, 400 and 340px; nothing may scroll horizontally at 320px.

## Elevation & Depth

Flat by default. Depth comes from three tones: the board, the raised board for hover and neutral pills, and ticket paper for anything that reads like a document. The dialog sits on a 72% charcoal backdrop with no shadow. The paper result body is separated from the dark header by a 2px dashed tear line.

### Named Rules
**The Tone-Not-Shadow Rule.** No box shadows, glows, glass or gradients. If something needs to stand out, change its tone or put it on paper.

## Shapes

Gently rounded, never pill-shaped for containers. Small parts use 6px (gate sign, chips, the NO-GO row highlight), buttons and route tickets 8px, panels and the last-result strip 12px, the boarding pass, dialog and login card 14px. Only status badges are full pills. Borders are 1px; the route line is a 4px stroke with round joins.

## Components

### Buttons
- **Shape:** gently rounded (8px), 52px tall (44px for the small variant), condensed display type at 600, 1.25rem, sentence case.
- **Primary:** chalk fill with charcoal text; an arrow icon nudges 3px right on hover while the fill lightens.
- **Ghost:** transparent with a warm grey 1px border; hover raises the fill to Raised Board and brightens the border.
- **Ink:** charcoal on ticket paper, used for "Tutup" in the result dialog.
- **Focus:** 2px chalk outline with 3px offset on the board; 2px charcoal outline on paper.

### Status badges
- **Style:** pill, 0.8em of the surrounding size, 600 weight, min width 6.6em so a column of statuses aligns.
- **Variants:** GO, GO Bersyarat and NO-GO use the status fills; a neutral pill (Raised Board) shows completed steps such as "Selesai"; an outlined faint pill shows waiting or unavailable steps.

### Navigation
- **Style:** a 64px charcoal header with the white Neuronworks wordmark, the product name, the two-part gate sign (red "GATE" plus "Persetujuan pimpinan"), a live WIB clock, and sentence-case links. The current page is underlined 8px below the text; "Masuk" carries a thin border. Below 1180px the gate sign's label half hides; on phones the clock and product name hide first.

### Board rows
- **Style:** grid rows with 1px rules; hover raises the row. A NO-GO row gets a muted wine wash and a 6px radius so risk is visible without colour alone, because the pill still says NO-GO.

### Result dialog
- **Structure:** a sticky dark header with the title and close button; the step checklist with status pills; the decision block (a large status pill, the score in display type, one plain-language sentence); then the paper body with assumptions, risk drivers, the memo when available, and an ink "Tutup" button.
- **Motion:** opens with a 0.35s fade and 12px rise. Steps update with a short fade.

### Route and ticket
- **Style:** a muted line from client need to delivery; the gate is a red square. A small paper ticket rides the line as the visitor scrolls, then stops at the gate and shows the computed decision.

## Do's and Don'ts

### Do:
- **Do** keep every status written out in a pill (GO, GO Bersyarat, NO-GO), even where colour already signals it.
- **Do** use the white wordmark on dark only, exactly as supplied.
- **Do** label example projects as fictional and give test figures with their source (simulated Kaggle data).
- **Do** keep public copy in formal business Indonesian, with no model or AI terms.
- **Do** use the ease-out curve cubic-bezier(.16, 1, .3, 1), keep transitions between 0.2s and 0.6s, and show every final value immediately under reduced motion.

### Don't:
- **Don't** split letters into boxes or animate them like a split-flap scoreboard.
- **Don't** use Gate Red for anything except the gate sign, the gate marker and the route line.
- **Don't** add shadows, gradients, glass or glows.
- **Don't** set titles, menus or buttons in all caps.
- **Don't** recreate, recolour or place the logo on a light surface.
