# Social media automation: setup

Every morning at 6 am IST the server makes a post about today's sky, calculated by Drishti's own ephemeris (Moon sign and nakshatra, the Sun, retrograde planets, sign changes):
- a 1080×1350 image for Instagram, X and LinkedIn
- a 12-second vertical video for YouTube Shorts
- captions written for each platform

Review and publish it in **/ops → Today's social post**. To publish automatically at 8 am instead, set `SOCIAL_MODE=auto`.

Set these on Render (Drishti service → Environment). Each platform switches on once its values are set.

| Platform | Settings | How to get them |
|---|---|---|
| Instagram | `IG_USER_ID`, `IG_ACCESS_TOKEN` | Instagram must be a Business or Creator account linked to a Facebook Page. In the same Meta app as WhatsApp, add **Instagram Graph API** and create a System User token with `instagram_basic`, `instagram_content_publish` and `pages_show_list`. The IG user ID is shown in Graph API Explorer (`me/accounts?fields=instagram_business_account`). |
| X (Twitter) | `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` | developer.x.com → Project → App: set **User authentication** to Read and Write, then generate the Access Token and Secret for the Jeevan Niti account. The free tier allows a limited number of posts per month (one a day fits). |
| LinkedIn | `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR` | LinkedIn Developer app. Posting as the **company page** needs the *Community Management API* product (LinkedIn reviews it): author is `urn:li:organization:<page id>`. Posting as a person needs *Share on LinkedIn*: author is `urn:li:person:<id>`. Tokens last 60 days, so renew them. |
| YouTube | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | Google Cloud project → enable **YouTube Data API v3** → OAuth client (Web). Get a refresh token with scope `https://www.googleapis.com/auth/youtube.upload` for the channel (OAuth Playground works). **Until Google audits the project, its uploads stay private**; request the audit in the API console. |

Optional settings: `SOCIAL_MODE=auto`, `SOCIAL_DRAFT_HOUR` (default 6), `SOCIAL_PUBLISH_HOUR` (default 8), `SOCIAL_ENABLED=true` (makes drafts before any platform is connected), `YOUTUBE_PRIVACY` (public, unlisted or private).

Images and videos are served from `https://drishti-2oe9.onrender.com/social/media/<date>.jpg|.mp4`. Instagram downloads the image from there.
