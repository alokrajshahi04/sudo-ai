# Render demo deployment

Hosted evaluation URL: https://sudo-launch.onrender.com. Visitors can open the app and try their own public GitHub repositories without a site password. During evaluation, generation uses the owner's configured provider APIs; visitors do not enter their own API keys on the hosted site.

Use the repository's `render.yaml` through Render's Blueprint dashboard. The Docker image installs Chromium, its recording encoder, system FFmpeg and the built React UI. One Node service serves both the UI and `/api`.

## Instance and cost

Select the `1c-2g` web-service instance: 1 CPU and 2 GB RAM, currently $25/month. Compute is prorated to the second; a full day is approximately $0.83. The Blueprint adds a 1 GB persistent disk ($0.25/month) mounted at `/var/data` and saves SQLite there. Account credits and their eligibility must be checked in your Render billing dashboard. A workspace subscription upgrade is not necessary for this single service.

Render's free **web service** has 512 MB RAM. The **25 MB** limit is for its free **Key Value/Redis** service, which this app does not need. Free web services also lack persistent disks and can sleep, so they are a poor fit for a reliable video demo and saved sessions. Sources: [pricing](https://render.com/pricing), [free limits](https://render.com/docs/free), [Blueprint specification](https://render.com/docs/blueprint-spec).

Hosted mode limits concurrent operations to one. Chromium finishes scene screenshots and closes before FFmpeg starts video encoding; encoding uses two threads. These bounds lower memory pressure without claiming arbitrary projects or recordings fit the instance. Uploads remain limited to 30 MB and 120 seconds; the final promo is 25 seconds.

On 2026-10-11, a local Docker run constrained to 1 CPU / 2 GB completed capture, a full 25-second 1080×1920 render using saved ElevenLabs narration and aligned captions, and five carousel slides while the API was running. Cgroup peak memory was 717,508,608 bytes (about 684 MiB), with no OOM kill. This is a representative workload check, not a guarantee for every public page. Hosted UI/API authentication, Secure cookies and Chromium/FFmpeg capability checks also passed.

## Credentials and access

Enter provider keys through Render's secret environment configuration. Never commit `.env`, upload the local SQLite database, or copy browser-session files. `RENDER_API_KEY` is only for local deployment tooling and does not belong in the hosted service.

For direct CLI/API deployment, create an API key at [Render Account Settings](https://dashboard.render.com/u/settings?add-api-key), save it privately in the local `.env` as `RENDER_API_KEY`, and never paste it into chat. Dashboard Blueprint deployment does not require an API key.

`RENDER_EXTERNAL_URL` enables HTTPS hosted mode automatically. Outside Render, set `SUDO_PUBLIC_ORIGIN` to the exact HTTPS origin. `SUDO_DEMO_ACCESS=public` opens the UI and API to visitors without a site password; their approved generation spends your configured provider quota. The Blueprint selects this mode. `SUDO_DEMO_ACCESS=password` (the default when unset) requires `SUDO_DEMO_USERNAME` and `SUDO_DEMO_PASSWORD` of at least 16 characters and gates the UI/API/media using HTTPS Basic authentication. `/healthz` remains public. Both modes use HttpOnly, Secure, SameSite Strict session cookies and require the application Origin for mutations.

Jobs are scoped to each browser session and retained for seven days by default. Refreshing with the same cookie restores them. Clearing cookies loses access; GitHub connections must be re-established after restarts. Deleting a job also deletes its saved media. Visitors cannot read another session's jobs or media. Existing limits allow five jobs per session, 30 jobs overall, 100 sessions, 30 mutations per session per minute and one hosted worker operation at a time. This is an owner-funded evaluation demo; hosted entry of visitor provider keys is disabled.

After the event, revoke the provider keys in their provider dashboards to stop paid generation. Removing a key from Render's environment requires a redeploy to apply; revoking it at the provider invalidates the running service's access too. The page and saved assets can remain available. To close access again, set `SUDO_DEMO_ACCESS=password` and redeploy.

For GitHub OAuth, register the exact hosted callback `https://YOUR-SERVICE.onrender.com/api/auth/github/callback`, then set the hosted app's client ID and secret. Use a separate OAuth app if you need local and hosted demos simultaneously. Do not copy a broad personal GitHub token into a service shared with judges.

For the current evaluation service, the callback is `https://sudo-launch.onrender.com/api/auth/github/callback`. Its separate app credentials can be saved locally as `GITHUB_RENDER_CLIENT_ID` and `GITHUB_RENDER_CLIENT_SECRET`, then securely mapped to Render's `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. The localhost OAuth app can keep its original callback.

## Deployment checks

The Docker build excludes `.env`, `.local`, databases, browser states and local videos. Automatic deployments are disabled so new GitHub commits do not replace a working evaluation demo unexpectedly. Deploy the intended main-branch commit manually.

After deployment, check `/healthz`, access without a password in public mode (or the authentication prompt in password mode), API capabilities, public repository discovery and a saved-session refresh. Test actual narration and video generation with a small public repo before evaluation. Local prepared launch videos remain useful offline backups; they are not automatically included on the deployed service. Monitor memory and provider quotas in their dashboards. Suspend the compute service when you no longer need it; retained disks can continue to incur storage charges.

The initial hosted verification on 2026-10-11 completed public discovery (23 eligible projects), actual Nebius positioning, bounded Chromium capture of PokeChess, reviewed copy, real ElevenLabs aligned narration, five carousel PNGs and a 25-second portrait MP4/ZIP. The capture opened the project, pressed Start, skipped onboarding and opened the Pokédex; it does not certify chess gameplay, AI or multiplayer. Verification files and the browser's session cookie remain private under `.local/render-verification/`.

## Cloudflare boundary

The Vite front end is static, but the complete launch workflow is not a static app. It calls an Express service using a persistent SQLite database, local media files, process-spawned FFmpeg and Chromium, and optionally a native CPU speech model. [Cloudflare Workers' Node API list](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) does not provide functional child processes or local SQLite, so copying the UI to Pages would not run the product. [Cloudflare Containers](https://developers.cloudflare.com/containers/faq/) would need a verified container route and durable state/media outside the instance's ephemeral filesystem. Neither that migration nor an Edge-only backend is included or deployed here. Use a local Node process to try the repo-to-draft flow.
