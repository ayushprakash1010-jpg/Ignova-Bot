# Ignova Bot — $0 External Cronjob Setup (`cron-job.org`)

Because **Render Free** spins down after 15 minutes of inactivity and **Upstash Redis Free** counts every command, set `USE_EXTERNAL_CRON=true` in Render and configure these **$0 jobs** on [cron-job.org](https://cron-job.org):

> Replace `https://YOUR-IGNOVA-API.onrender.com` with your Render service URL and `<CRON_SECRET>` with your generated `CRON_SECRET` env value.

## Recommended Schedule (IST / `Asia/Kolkata`)

| Job                  | Schedule (IST)                          | Method & URL                                      | Header                         | Purpose                                                                                        |
| :------------------- | :-------------------------------------- | :------------------------------------------------ | :----------------------------- | :--------------------------------------------------------------------------------------------- |
| **Wake Render**      | 2 mins before Hunter, Playbooks & Crawl | `GET /health`                                     | None                           | Wakes Render Free container cleanly                                                            |
| **AI News Hunter**   | Daily `08:30 AM IST`                    | `POST /api/v1/internal/cron/hunter`               | `X-Cron-Secret: <CRON_SECRET>` | Scrapes & analyzes 6-topic news + case studies                                                 |
| **Playbook Engine**  | Daily `09:15 AM IST`                    | `POST /api/v1/internal/cron/playbooks`            | `X-Cron-Secret: <CRON_SECRET>` | Generates an evergreen playbook for whichever of the 6 topics has gone longest without a draft |
| **RSS Feed Crawl**   | Daily `10:00 AM` & `04:00 PM IST`       | `POST /api/v1/internal/cron/crawl`                | `X-Cron-Secret: <CRON_SECRET>` | Polls curated RSS feeds                                                                        |
| **Cluster & Trends** | Daily `10:30 PM IST`                    | `POST /api/v1/internal/cron/clusters` & `/trends` | `X-Cron-Secret: <CRON_SECRET>` | Synthesizes multi-source clusters & trends                                                     |
| **Publisher Tick**   | Every 15 mins (`08:00–21:00 IST`)       | `POST /api/v1/internal/cron/publish`              | `X-Cron-Secret: <CRON_SECRET>` | Checks Postgres first (0 Redis calls when empty); publishes due posts                          |

### Notes

- All `/api/v1/internal/cron/:job` routes return **`202 Accepted`** immediately (`<100ms`) and execute asynchronously in the background, so `cron-job.org` 30-second timeouts never trigger.
- Set `ALLOW_EXTERNAL_PING` or `KEEP_ALIVE`: if a heavy hunter/crawl job needs >15 min (rare), add a `/health` ping 10 minutes after `/hunter` starts.
