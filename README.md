#### SelfLab

[Open the live demo](https://ghbruh.github.io/selflab/) · [Watch the 74-second walkthrough](https://ghbruh.github.io/selflab/demo.mp4) · [Download the offline app](https://github.com/ghbruh/selflab/releases/download/v0.1.0/SelfLab-offline.zip)

SelfLab is a web app for personal A/B experiments. Pick one question, compare two routines, record daily observations and review a paired analysis. The app supports several active runs on the same device.

![SelfLab experiment dashboard with sample data](docs/overview.png)

Use the sample workspace for the public demo. For personal records, run a local copy on a trusted device.

This is a hackathon prototype for low-risk, reversible habits. It cannot diagnose a condition, establish treatment safety or replace medical care. Review the assumptions before you use a result.

##### Run the app

Use Node.js and npm. Development and tests used Node.js 26.9.0.

```sh
npm ci
npm run dev
```

Open [SelfLab](http://127.0.0.1:4317). The first visit opens **Demo lab**. Select **My lab** in the workspace menu for a separate empty workspace.

To build and preview the compiled app, run these commands in the project folder.

```sh
npm run build
npm run preview
```

Open [the preview](http://127.0.0.1:4318). The browser keeps distinct data for each address and port. Keep the same address for an entire experiment. To test a phone on a trusted private network, run `npm run preview -- --host 0.0.0.0` and use the network address that Vite prints. Use sample data for an unencrypted network preview.

To prepare a single-file offline demonstration, run `python3 scripts/portable.py` after the build. It creates `dist/SelfLab.html` with scripts, fonts, styles and license notices. Open that file in a browser. Local file storage can vary by browser. Use a web server for a continuing experiment. The offline file has local guidance only.

##### Demonstration

1. Open **Overview**. Change the chart interval, inspect a value and open the data table.
2. Open **Caffeine & sleep**. Choose a B day and edit the log. Add a coffee after noon to see a deviation. Check **Use coffee events to fill daily markers** if the entry already had manual totals.
3. Select **Discuss run**. Ask about your schedule, missing observations or the required duration.
4. Open **New experiment**. Select the caffeine template or write a question. Choose an outcome. Add a yes/no, choice, number or time marker. Edit its condition rule.
5. Review the target change, expected variability and number of pairs. The planner estimates power and suggests a duration. Start a new simulated run or choose **Replay with sample readings** to see a report immediately.
6. Open **Reports → Walking & sleep**. Compare all complete pairs with the subset that met the protocol. Export the run as CSV or print the report.
7. Open **Settings → Reset demo** to restore the sample workspace. This leaves My lab unchanged.

Replay is limited to Demo lab, 2–15 pairs, and the sample sleep duration, steps, active time or time in bed. It uses historical values and assigns A/B labels after collection. It leaves manual check-ins empty. It demonstrates analysis only. It cannot answer the new research question.

##### Data import and export

Open **Data** to preview a file locally. Confirm the marker names, dates and units before importing. A new value for an existing day and marker replaces its previous value after confirmation. Manual corrections belong to one run. Completed runs keep a copy of their source readings.

| Format | What to select | Notes |
|---|---|---|
| CSV | Daily table with a header and one row per date | Use YYYY-MM-DD. Change the date column and marker mappings in the preview. Skip unwanted columns. |
| Apple Health | Unzip the export and select `export.xml` | Sleep uses the local wake date. The importer combines overlapping sleep intervals and includes naps. For additive metrics it keeps the largest daily device total to reduce double counting. |
| WHOOP | Unzip and select `sleeps.csv` or `physiological_cycles.csv` | Import one file at a time. Sleep uses the wake date. The importer skips nap rows. |

Download a sample CSV from **Data**. A minimal input looks like this.

```csv
date,sleep_minutes,steps,active_minutes,in_bed_minutes
2026-01-10,441,8200,24,467
2026-01-11,412,9360,37,455
```

These two lines illustrate the format. Keep the same measurement method throughout a trial. Devices can use different definitions for sleep, activity and heart rate variability.

- **Data → Export readings CSV** gives a spreadsheet with one row per reading.
- **Experiment → Export CSV** includes assignments, manual observations, events, notes and deviations.
- **Settings → Download JSON backup** saves the entire current workspace. Use JSON to transfer the workspace to another browser or device.
- **Settings → Restore a JSON backup** validates the archive before asking to replace the current workspace. Restore it to the matching workspace.

The app uses IndexedDB. It has no account or automatic cloud sync. Private browsing, device cleanup and browser storage limits can cause data loss. Keep backups. JSON and CSV files are unencrypted. If you save one to your cloud drive, use a private folder.

##### Optional AI

Local suggestions, design checks and answers use rules. The schedule, adherence checks, power estimates and statistics run locally. They require no external service.

For an optional OpenAI review or discussion, copy `.env.example` to `.env.local` and set `SELFLAB_OPENAI_KEY` on a trusted computer. Restart the local server. Use `localhost` or `127.0.0.1`. Never put an API key into browser code, a VITE-prefixed variable or a project submission.

The user can opt in separately for each design review or chat. The server sends the plan and marker definitions to the OpenAI Responses API. Chat also sends summary measures and recent messages. Avoid personal identifiers in those fields. The app does not attach raw import files. Review AI answers independently. Failures fall back to local guidance.

This prototype uses API billing. It does not accept ChatGPT passwords, cookies or subscription credentials. A static host does not run the optional server endpoint.

##### Analysis

Each pair has one A day and one B day in random order. Choose a primary numeric outcome and measure it on the same day or the next day. Select the next day for a sleep measurement stored on the date you wake. Starting a run locks the plan. Use **Use as template** to create a revised run.

The power planner estimates the number of complete pairs needed for 80% power at a two-sided 5% significance level. It integrates the noncentral t distribution. With enough baseline history, the initial variability estimate uses the root mean square of changes in disjoint adjacent-day pairs. Without history, the suggested variability is illustrative. Power is an estimate under assumptions. A statistically significant result is never guaranteed.

The main estimate is the mean of B minus A within pairs. The paired t test uses all complete outcome pairs with their original assignments. The secondary estimate requires both assigned routines to be confirmed, all required fields and no recorded deviations. The report shows uncertainty and missing data. Exploratory correlations do not show causality. The model assumes independent pair differences, approximate normality and no carryover. Longer-lasting effects, serial dependence, overlapping experiments, missing data and early stopping can invalidate interpretation.

##### Tests

```sh
npm test
npx playwright install chromium webkit
npm run test:e2e
```

The browser tests use one worker and cover desktop Chromium, a touch Android viewport and an iPhone WebKit viewport. Network stubs exercise consent, marker suggestions and chat without sending health data or charging an account. Browser emulation does not replace physical-device testing.

The six-day browser test uses six real Fitbit sleep measurements. It simulates coffee logs, checks the next-day date assignment, and verifies each exported outcome. It also changes one source reading after the run closes. The finished report must stay the same.

To reproduce the three optional import checks, run the commands below. The script downloads two CSV files from a [fixed revision of the public WHOOP sample](https://github.com/tanarchytan/whoop-dataset/tree/c876653515c5e264e27f565a8acb66803303e4c2/contributions/4.0/user-69-7e79). It also converts the bundled Fitbit data to Apple Health XML. The times and sleep stages in that XML are simulated.

```sh
fixtures=$(mktemp -d)
python3 scripts/fixtures.py "$fixtures"
SELFLAB_FIXTURES="$fixtures" npm test
```

| Input file | Days with sleep | Total sleep in minutes |
|---|---:|---:|
| WHOOP `sleeps.csv` | 292 | 122,380 |
| WHOOP `physiological_cycles.csv` | 291 | 118,532 |
| Simulated Apple Health `export.xml` | 31 | 14,368 |

##### Data credit

The demo uses [Crowd-sourced Fitbit datasets](https://doi.org/10.5281/zenodo.53894) by Robert Furberg, Julia Brinton, Michael Keating and Alexa Ortiz (2016), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bundled sample removes the participant identifier, merges daily activity and sleep, normalizes dates and retains 31 consecutive days from the April–May archive. Active minutes are VeryActiveMinutes. Demo lab shifts dates to the current calendar and adds simulated routines, assignments, subjective readings and check-ins.
