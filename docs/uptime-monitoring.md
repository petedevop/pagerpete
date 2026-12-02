# Uptime monitoring (HetrixTools → Telegram)

A Worker cron cannot see a Cloudflare-wide outage, so monitors stay external. Free HetrixTools plan: 15 monitors, 1-minute checks from 4 locations, Telegram alerts. Log in at least once every **90 days** or the free account pauses.

## One-time setup

1. Open **https://hetrixtools.com/pricing/uptime-monitor/** and click **Start free** under the Free plan. Sign up with your email and confirm it.
2. **Contact Lists → Add Contact List**. Name it `Pete Telegram`. Add **Telegram**, follow the bot link it gives you, and press **Start** in Telegram. Save.
3. **Uptime Monitors → Add Monitor → Website**:
   - Name: `pagerpete health`
   - URL: `https://pagerpete.com/api/health`
   - Check every **1 minute**, timeout 10 s, accepted code **200**
   - Keyword (if offered): `"ok":true`
   - Contact list: `Pete Telegram`
   - Save. `/api/health` returns 503 when the probe cron stops, so this also catches a dead Worker cron.
4. **Add Monitor → Website** again:
   - Name: `pagerpete home`
   - URL: `https://pagerpete.com/`
   - Check every **5 minutes**
   - Keyword: `Pager Pete`
   - Contact list: `Pete Telegram`
   - Save.
5. **Add Monitor → Heartbeat**:
   - Name: `pagerpete leads backup`
   - Expected every **7 days**, grace **1 day**
   - Contact list: `Pete Telegram`
   - Save, then copy its ping URL.
6. On the Mac:

```sh
mkdir -p ~/.config/pagerpete && chmod 700 ~/.config/pagerpete
printf 'PP_BACKUP_PING_URL=%s\n' 'PASTE_HEARTBEAT_URL_HERE' > ~/.config/pagerpete/backup.env
chmod 600 ~/.config/pagerpete/backup.env
```

7. Test: in HetrixTools, temporarily point `pagerpete home` at `https://pagerpete.com/does-not-exist` (it returns 404) and check that a Telegram alert arrives within a few minutes, then a "back up" message after you revert it.
8. Put a calendar reminder to log in to HetrixTools at least once every 90 days.

HetrixTools user-agents are ignored by page-view analytics (`uptime|hetrix` in `BOT_UA`). See also [runbook.md](runbook.md) and the weekly leads backup in [d1-backup-restore.md](d1-backup-restore.md).
