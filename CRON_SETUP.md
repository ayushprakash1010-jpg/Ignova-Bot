# Ignova Bot — Scheduled Jobs

`USE_EXTERNAL_CRON` on Render decides who starts the jobs. Use one mode, not a mix: with `true`, a job that is missing on cron-job.org never runs.

| `USE_EXTERNAL_CRON` | Who starts the jobs | What cron-job.org needs                                     |
| :------------------ | :------------------ | :---------------------------------------------------------- |
| `false`             | The API itself      | One keep-alive: `GET /health/dependencies` every 10 minutes |
| `true`              | cron-job.org        | Every job in the [table below](#external-mode-cron-joborg)  |

## Internal mode (`false`)

| Job              | Time (IST)                                   |
| :--------------- | :------------------------------------------- |
| Feed crawl       | 05:30 daily (Sundays for the weekly sources) |
| AI News Hunter   | 08:45 daily                                  |
| Playbook writer  | 09:00 daily                                  |
| Daily summary    | 10:00 daily                                  |
| Publisher        | Every minute                                 |
| Cluster & trends | Every 30 minutes, and once a day             |

Render Free sleeps after 15 minutes without a request, and a sleeping API starts nothing. The keep-alive prevents that. If the API was down at a job's time anyway, it catches up on the crawl, the hunter, the playbooks and the summary when it starts again.

## Did it run?

The dashboard lists failed jobs, stuck queues and feeds that can't be read. The same list is at `GET /api/v1/system/status` for signed-in users. `/health/dependencies` always answers `200`, so a failing job never stops the keep-alive.

If the API is down, it can't report that itself. Turn on **"Notify me when execution of the cronjob fails"** for the keep-alive job on cron-job.org, and it emails you.

## Daily summary

Every morning at 10:00 the API writes a short report: what needs attention, posts sent and queued, new drafts per topic, topics without a post, and why drafts were rejected. The dashboard shows the same numbers at any time.

To get it by email, set `HEALTH_SUMMARY_WEBHOOK_URL` on Render. Render Free blocks SMTP, so the API sends the report to a webhook instead of a mail server. On Make.com:

1. Create a new scenario that starts with **Webhooks → Custom webhook**, and copy its address into `HEALTH_SUMMARY_WEBHOOK_URL`. Don't reuse `COMPANY_PAGE_WEBHOOK_URL`: that scenario posts to LinkedIn, so the API refuses it.
2. Add an **Email** or **Gmail** module. Use `subject` as the subject and `text` as the body.
3. Turn the scenario on. It uses about 2 operations a day.

The JSON also has `problems` (a list of sentences) and `activity` (the numbers). If the webhook doesn't answer, the dashboard says so the same day.

## External mode (cron-job.org)

Set `USE_EXTERNAL_CRON=true` in Render and configure these **$0 jobs** on [cron-job.org](https://cron-job.org):

> Replace `https://YOUR-IGNOVA-API.onrender.com` with your Render service URL and `<CRON_SECRET>` with your generated `CRON_SECRET` env value.

### Recommended schedule (IST / `Asia/Kolkata`)

| Job                  | Schedule (IST)                          | Method & URL                                      | Header                         | Purpose                                                                                  |
| :------------------- | :-------------------------------------- | :------------------------------------------------ | :----------------------------- | :--------------------------------------------------------------------------------------- |
| **Wake Render**      | 2 mins before Hunter, Playbooks & Crawl | `GET /health`                                     | None                           | Wakes Render Free container cleanly                                                      |
| **AI News Hunter**   | Daily `08:30 AM IST`                    | `POST /api/v1/internal/cron/hunter`               | `X-Cron-Secret: <CRON_SECRET>` | Scrapes & analyzes 6-topic news + case studies                                           |
| **Playbook Engine**  | Daily `09:15 AM IST`                    | `POST /api/v1/internal/cron/playbooks`            | `X-Cron-Secret: <CRON_SECRET>` | Writes 2 playbooks (`config.playbooks_per_day`) for the topics that need drafts the most |
| **RSS Feed Crawl**   | Daily `10:00 AM` & `04:00 PM IST`       | `POST /api/v1/internal/cron/crawl`                | `X-Cron-Secret: <CRON_SECRET>` | Polls curated RSS feeds                                                                  |
| **Daily Summary**    | Daily `10:15 AM IST`                    | `POST /api/v1/internal/cron/summary`              | `X-Cron-Secret: <CRON_SECRET>` | Reports what ran, what failed and what is queued                                         |
| **Cluster & Trends** | Daily `10:30 PM IST`                    | `POST /api/v1/internal/cron/clusters` & `/trends` | `X-Cron-Secret: <CRON_SECRET>` | Synthesizes multi-source clusters & trends                                               |
| **Publisher Tick**   | Every 15 mins (`08:00–21:00 IST`)       | `POST /api/v1/internal/cron/publish`              | `X-Cron-Secret: <CRON_SECRET>` | Checks Postgres first (0 Redis calls when empty); publishes due posts                    |

### Notes

- All `/api/v1/internal/cron/:job` routes return **`202 Accepted`** immediately (`<100ms`) and execute asynchronously in the background, so `cron-job.org` 30-second timeouts never trigger.
- Set `ALLOW_EXTERNAL_PING` or `KEEP_ALIVE`: if a heavy hunter/crawl job needs >15 min (rare), add a `/health` ping 10 minutes after `/hunter` starts.
