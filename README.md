# n8n Auto Job Hunter

An n8n workflow that automatically finds fresh software engineering jobs every morning, scores them for your skill fit, rewrites your resume for each matched role, creates a Google Doc per resume, and emails you a summary — all while you sleep.

**No coding required.** Just paste the provided scripts into the right nodes.

---

## 1. What This Is

Every morning at a scheduled time this workflow:

1. Fetches new job postings from two APIs (JSearch + Adzuna)
2. Merges and deduplicates the results
3. Scores each job 1–10 using AI against your skill profile
4. Filters to only high-scoring jobs (score ≥ 7)
5. Rewrites your resume specifically for each matched job
6. Creates a formatted Google Doc for each tailored resume
7. Emails you a summary table with all matched jobs and doc links

You open your email, review the table, click a doc link, export as PDF, and apply.

---

## 2. How the Pipeline Works

```
┌─────────────────────────────────────────────────────────────┐
│                      DAILY SCHEDULE TRIGGER                 │
│                     (runs every morning 7am)                │
└────────────────────────────┬────────────────────────────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
   ┌─────────────────────┐      ┌─────────────────────┐
   │  HTTP Request Node  │      │  HTTP Request Node  │
   │  JSearch API        │      │  Adzuna API         │
   │  (RapidAPI key)     │      │  (Adzuna key)       │
   └──────────┬──────────┘      └──────────┬──────────┘
              │                             │
              └──────────────┬──────────────┘
                             ▼
                  ┌─────────────────────┐
                  │    Merge Node       │
                  │  (Combine results   │
                  │   into one item)    │
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │   Code Node         │
                  │ cleanAndMergeJobs   │ ← paste cleanAndMergeJobs.js
                  │ (normalize, dedup,  │
                  │  filter 48h, top15) │
                  └──────────┬──────────┘
                             │ (up to 15 items, one per job)
                             ▼
                  ┌─────────────────────┐
                  │   AI / LLM Node     │
                  │  Score Job 1–10     │ ← paste scoreJobPrompt.js
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │    IF Node          │
                  │  score >= 7 ?       │
                  └──────────┬──────────┘
                             │ YES branch
                             ▼
                  ┌─────────────────────┐
                  │  Google Drive Node  │
                  │  (read base resume  │
                  │   as plain text)    │
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │   AI / LLM Node     │
                  │  Rewrite Resume     │ ← paste rewriteResumePrompt.js
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │   Code Node         │
                  │  buildGoogleDoc     │ ← paste buildGoogleDoc.js
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │  Google Docs Node   │
                  │  Create blank doc   │
                  │  → batchUpdate      │
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │  Aggregate Node     │
                  │  Collect all docs   │
                  │  into summary table │
                  └──────────┬──────────┘
                             ▼
                  ┌─────────────────────┐
                  │   Gmail Node        │
                  │  Send email summary │
                  └─────────────────────┘
```

---

## 3. Prerequisites

### Software

| Requirement | Version | How to get it |
|---|---|---|
| Node.js | v18 or higher | https://nodejs.org/en/download |
| n8n | Latest | `npm install -g n8n` |

After installing, start n8n by running:

```bash
n8n start
```

Then open your browser to **http://localhost:5678**

### Accounts You Need

| Service | What it's for | Sign up at |
|---|---|---|
| RapidAPI | Access JSearch job API | https://rapidapi.com |
| Adzuna | Second job data source | https://api.adzuna.com |
| Google Cloud Console | Google Docs + Gmail API access | https://console.cloud.google.com |
| Anthropic Console | Claude AI for scoring + resume | https://console.anthropic.com |
| Google AI Studio | Gemini AI (alternative to Claude) | https://aistudio.google.com |

---

## 4. Getting Your API Keys

### JSearch API (via RapidAPI)

1. Go to https://rapidapi.com and create a free account.
2. Search for **"JSearch"** in the API marketplace.
3. Click **Subscribe to Test** → choose the free plan.
4. On the API page, copy your **X-RapidAPI-Key** from the code examples panel.
5. Also note the **X-RapidAPI-Host** value: `jsearch.p.rapidapi.com`

### Adzuna API

1. Go to https://api.adzuna.com and click **Register**.
2. Create a developer account.
3. Go to your dashboard and copy your **App ID** and **App Key**.
4. Adzuna's base URL for India: `https://api.adzuna.com/v1/api/jobs/in/search/1`

### Claude API (Anthropic)

1. Go to https://console.anthropic.com and sign in or create an account.
2. Go to **API Keys** in the left sidebar.
3. Click **Create Key**, name it `n8n-job-hunter`, copy the key.
4. In n8n: Settings → Credentials → New → Anthropic API → paste the key.

### Gemini API (Google AI Studio — alternative to Claude)

1. Go to https://aistudio.google.com.
2. Click **Get API Key** → **Create API key**.
3. Copy the key. In n8n: Settings → Credentials → New → Google Gemini API.

---

### Google OAuth2 Setup (Required for Google Docs + Gmail)

This is the most involved setup step. Follow carefully.

#### Step 1 — Enable APIs in Google Cloud Console

1. Go to https://console.cloud.google.com.
2. Create a new project (top-left dropdown → **New Project**). Name it `n8n-job-hunter`.
3. In the left sidebar go to **APIs & Services → Library**.
4. Search for **Google Docs API** → click it → click **Enable**.
5. Search for **Gmail API** → click it → click **Enable**.
6. Search for **Google Drive API** → click it → click **Enable**.

#### Step 2 — Create OAuth2 Credentials

1. Go to **APIs & Services → Credentials**.
2. Click **+ Create Credentials → OAuth client ID**.
3. If prompted to configure the consent screen:
   - Click **Configure Consent Screen**
   - Choose **External** → click **Create**
   - Fill in App name: `n8n Job Hunter`, your email for support and developer fields
   - Click **Save and Continue** through all steps
   - On the **Test users** page, add your own Google email address
4. Back at Create Credentials → OAuth client ID:
   - Application type: **Web application**
   - Name: `n8n`
   - Under **Authorized redirect URIs**, click **Add URI** and enter:
     `https://developers.google.com/oauthplayground`
   - Click **Create**
5. A popup shows your **Client ID** and **Client Secret** — copy both.

#### Step 3 — Get Your Refresh Token via OAuth2 Playground

1. Go to https://developers.google.com/oauthplayground.
2. Click the **gear icon** (top right) → check **"Use your own OAuth credentials"**.
3. Paste your **Client ID** and **Client Secret** from Step 2.
4. In the left panel, find and expand **Google Docs API v1** → check `https://www.googleapis.com/auth/documents`.
5. Also expand **Gmail API v1** → check `https://www.googleapis.com/auth/gmail.send`.
6. Also expand **Drive API v3** → check `https://www.googleapis.com/auth/drive`.
7. Click **Authorize APIs** → sign in with your Google account → click **Allow**.
8. You are redirected back. Click **Exchange authorization code for tokens**.
9. Copy the **Refresh token** value.

#### Step 4 — Add Credential in n8n

1. In n8n, go to **Settings → Credentials → New**.
2. Search for **Google OAuth2 API** and select it.
3. Fill in:
   - Client ID: (from Step 2)
   - Client Secret: (from Step 2)
   - Refresh Token: (from Step 3)
4. Click **Save**. Test the connection — it should show a green checkmark.

---

## 5. Setting Up the n8n Workflow (Node by Node)

### Node 1 — Schedule Trigger

- Add a **Schedule Trigger** node.
- Set it to run at **7:00 AM** every day.
- Trigger interval: Days, time: 07:00.

### Node 2 — JSearch HTTP Request

- Add an **HTTP Request** node.
- Name it: `JSearch`
- Method: GET
- URL: `https://jsearch.p.rapidapi.com/search`
- Query Parameters:
  - `query`: `Node.js developer Bangalore`
  - `page`: `1`
  - `num_pages`: `1`
  - `date_posted`: `today`
- Headers:
  - `X-RapidAPI-Key`: your RapidAPI key
  - `X-RapidAPI-Host`: `jsearch.p.rapidapi.com`
- Response: JSON

### Node 3 — Adzuna HTTP Request

- Add another **HTTP Request** node.
- Name it: `Adzuna`
- Method: GET
- URL: `https://api.adzuna.com/v1/api/jobs/in/search/1`
- Query Parameters:
  - `app_id`: your Adzuna App ID
  - `app_key`: your Adzuna App Key
  - `results_per_page`: `20`
  - `what`: `Node.js developer`
  - `where`: `Bangalore`
  - `max_days_old`: `2`
- Response: JSON

### Node 4 — Merge Node

- Add a **Merge** node.
- Connect JSearch output to Input 1.
- Connect Adzuna output to Input 2.
- Mode: **Combine → Combine All**
- The merged item will have both API results accessible as `$input.first().json` and `$input.last().json`.

> **Important:** Before the Merge node, add a **Code node** for each API to rename its output:
> - JSearch Code: `return [{ json: { jsearchResults: items[0].json.data } }]`
> - Adzuna Code: `return [{ json: { adzunaResults: items[0].json.results } }]`
> Then merge those two Code nodes' outputs.

### Node 5 — Code Node: Clean & Merge Jobs

- Add a **Code** node.
- Name it: `Clean & Merge Jobs`
- Mode: **Run Once for All Items**
- Paste the entire contents of `src/cleanAndMergeJobs.js` into the editor.

### Node 6 — AI Node: Score Job

- Add a **Basic LLM Chain** node (or AI Agent node).
- Name it: `Score Job`
- Connect to your Claude or Gemini credential.
- **System Prompt**: paste the `SYSTEM_PROMPT` value from `src/scoreJobPrompt.js`
- **User Message**: paste the `USER_PROMPT` value from `src/scoreJobPrompt.js`
- Max Tokens: `10`
- This node runs once per job item automatically.

### Node 7 — IF Node: Filter by Score

- Add an **IF** node.
- Name it: `Score >= 7?`
- Condition: `{{ $json.text }}` (or `{{ $json.output }}`) **Greater than or equal to** `7`
- Note: the AI output is a string — use `Number({{ $json.text }})` if needed.
- True branch continues. False branch ends (or connects to a log node).

### Node 8 — Google Drive Node: Read Base Resume

- Add a **Google Drive** node.
- Name it: `Google Drive` (exact name — the resume rewrite prompt references this).
- Operation: **Download a File**
- File ID: the Google Drive ID of your resume text file.
  - Upload your resume as a plain `.txt` file to Google Drive.
  - Open it, copy the ID from the URL: `drive.google.com/file/d/FILE_ID_HERE/view`
- Output field name: `content`
- Connect to your Google OAuth2 credential.

### Node 9 — AI Node: Rewrite Resume

- Add a **Basic LLM Chain** node.
- Name it: `Rewrite Resume`
- Connect to your Claude or Gemini credential.
- **System Prompt**: paste the `SYSTEM_PROMPT` value from `src/rewriteResumePrompt.js`
- **User Message**: paste the `USER_PROMPT` value from `src/rewriteResumePrompt.js`
- Max Tokens: `2500`

### Node 10 — Code Node: Build Google Doc Requests

- Add a **Code** node.
- Name it: `Build Doc Requests`
- Mode: **Run Once for Each Item**
- Paste the entire contents of `src/buildGoogleDoc.js` into the editor.

### Node 11 — Google Docs Node: Create Blank Document

- Add a **Google Docs** node.
- Operation: **Create**
- Title: `{{ $json.candidateName }} – {{ $json.jobTitle }} at {{ $json.company }}`
- Connect to your Google OAuth2 credential.
- Wire the output into Node 12.

### Node 12 — Google Docs Node: Batch Update

- Add another **Google Docs** node.
- Operation: **Update** → **Batch Update**
- Document ID: `{{ $node["Google Docs"].json.documentId }}`
- Requests: `{{ $json.requests }}`
- Connect to your Google OAuth2 credential.

### Node 13 — Aggregate Node

- Add an **Aggregate** node.
- Aggregate all items into a single list.
- This collects all completed resume docs into one item for the email.

### Node 14 — Gmail Node: Send Summary Email

- Add a **Gmail** node.
- Operation: **Send Email**
- To: your email address
- Subject: `Job Hunt Summary — {{ $now.format("YYYY-MM-DD") }}`
- Email Type: **HTML**
- Body: Build an HTML table using an expression that loops over the aggregated items, showing job title, company, score, and the Google Doc link.

Sample email body expression:
```
<h2>Your Morning Job Hunt Summary</h2>
<table border="1" cellpadding="6" cellspacing="0">
  <tr><th>Job Title</th><th>Company</th><th>Score</th><th>Resume Doc</th></tr>
  {{ $json.data.map(item =>
    `<tr>
      <td>${item.jobTitle}</td>
      <td>${item.company}</td>
      <td>${item.score}/10</td>
      <td><a href="${item.docUrl}">Open Doc</a></td>
    </tr>`
  ).join("") }}
</table>
```

---

## 6. Where to Paste Each Script

| File | Paste Into | Node Name |
|---|---|---|
| `src/cleanAndMergeJobs.js` | Code Node (entire file) | `Clean & Merge Jobs` |
| `src/scoreJobPrompt.js` → `SYSTEM_PROMPT` | AI Node → System Prompt field | `Score Job` |
| `src/scoreJobPrompt.js` → `USER_PROMPT` | AI Node → User Message field | `Score Job` |
| `src/rewriteResumePrompt.js` → `SYSTEM_PROMPT` | AI Node → System Prompt field | `Rewrite Resume` |
| `src/rewriteResumePrompt.js` → `USER_PROMPT` | AI Node → User Message field | `Rewrite Resume` |
| `src/buildGoogleDoc.js` | Code Node (entire file) | `Build Doc Requests` |

---

## 7. Switching AI Provider

The prompt files work with both Claude and Gemini. To switch:

**Using Claude (Anthropic):**
- In the AI node, click the model picker → select **Anthropic Chat Model**
- Choose `claude-opus-4-6` (best quality) or `claude-haiku-4-5` (faster, cheaper)
- Connect to your Anthropic API credential

**Using Gemini (Google):**
- In the AI node, click the model picker → select **Google Gemini Chat Model**
- Choose `gemini-1.5-pro` or `gemini-1.5-flash`
- Connect to your Google Gemini API credential

No changes needed to the prompt files — the system and user prompt text works with both providers.

---

## 8. Free Tier Limits & Failsafes

| API / Service | Free Tier Limit | What happens at limit |
|---|---|---|
| JSearch (RapidAPI) | 200 requests/month | HTTP 429 — n8n skips JSearch, continues with Adzuna only |
| Adzuna | 250 requests/month | HTTP 429 — n8n skips Adzuna, continues with JSearch only |
| Claude (Anthropic) | $5 free credit | API returns 429 — n8n retries 3x then fails the item |
| Gemini (Google AI Studio) | 15 requests/min (free) | Retry with exponential backoff built into n8n |
| Google Docs API | 300 writes/min | Automatic quota — n8n rate-limits naturally |
| Gmail API | 100 emails/day | More than enough for one summary email per day |

**Failsafes built into the scripts:**
- `cleanAndMergeJobs.js`: If one API source fails entirely, the script continues with the other.
- `buildGoogleDoc.js`: If the AI returns malformed JSON, a fallback plain-text document is created instead of crashing.

**Recommended n8n settings:**
- In each AI node → Settings → set **Retry on Fail: 3 times**, wait **5 seconds** between retries.

---

## 9. Exporting Your Resume as PDF

Google Docs is used to build and store your resume, but recruiters expect a PDF.

**Steps to export:**
1. Open your morning summary email.
2. Click the **Open Doc** link for a job you want to apply for.
3. In Google Docs: **File → Download → PDF Document (.pdf)**
4. Save the PDF with a clear name: `FirstName_LastName_CompanyName_Role.pdf`
5. Attach this PDF to your job application.

**Never copy-paste resume text directly from the doc.** ATS systems and email clients strip formatting. Always submit the downloaded PDF.

---

## 10. Troubleshooting

### "jsearchResults is missing or not an array"

**Cause:** The JSearch API response structure changed, or the Merge node isn't passing data correctly.

**Fix:** Add a Code node before the Merge to explicitly extract and rename:
```javascript
return [{ json: { jsearchResults: items[0].json.data } }];
```

---

### AI node returns empty output or just whitespace

**Cause:** Max tokens set too low, or the model timed out.

**Fix:**
- For the Score node: ensure Max Tokens is at least `10`.
- For the Resume node: set Max Tokens to at least `2500`.
- Check your API credit balance at console.anthropic.com or aistudio.google.com.

---

### Google Docs node fails with "Invalid requests"

**Cause:** The `buildGoogleDoc.js` Code node received malformed JSON from the AI and the fallback didn't trigger cleanly.

**Fix:**
- Check the Code node's execution output — look for the `error: true` flag.
- The AI may have wrapped the JSON in markdown fences. The script strips these, but if the AI adds unusual formatting, adjust the `cleaned` regex in `buildGoogleDoc.js`.

---

### Gmail node says "Insufficient Permission"

**Cause:** The `gmail.send` scope was not included when generating your refresh token.

**Fix:**
- Go back to https://developers.google.com/oauthplayground.
- Re-authorize with the `gmail.send` scope checked.
- Generate a new refresh token and update your n8n Google OAuth2 credential.

---

### No jobs are returned after the clean step

**Cause:** All jobs are older than 48 hours, or both APIs returned errors.

**Fix:**
- Test each HTTP Request node individually using the **Test** button.
- Check that the `date_posted: today` (JSearch) and `max_days_old: 2` (Adzuna) query params are set.
- Temporarily change the 48-hour filter in `cleanAndMergeJobs.js` to 7 days to verify data flow works.

---

### n8n workflow runs but no email arrives

**Cause:** The Aggregate node may have collected zero items (all jobs scored < 7).

**Fix:**
- Temporarily lower the IF node threshold to `>= 5` to confirm the email node fires.
- Check the Gmail node's **Executions** tab for error messages.
- Make sure the Gmail node is connected to your Google OAuth2 credential, not a generic HTTP node.

---

*Built for: Node.js / TypeScript senior engineer job hunting in Bangalore, India and remote.*
