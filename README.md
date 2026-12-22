# Punarchakra

**Punarchakra** ("Punar" = again, "Chakra" = cycle) is a full-stack social-service platform fighting plastic waste with community cleanup projects, volunteer teams, the 7 plastic resin codes, live statistics, recycled scrap price references, AI guidance (RAG), Scan-to-Check vision recognition, transparent donations, an admin-editable bilingual About page (English & Telugu), and Progressive Web App (PWA) installability.

## Quick Admin Guide (No Developer Needed)
1. Click **Admin** in the footer (or visit `/admin`) and sign in with the authorized Google account (`ADMIN_EMAIL` / initial admin account). Google 2-Step Verification protects access automatically.
2. **Write & Publish the About Page**: Open **About Editor**, toggle **English** or **Telugu**, insert any ready-made section template (*Who we are*, *Why we started*, *How the website works*, *How a project runs*, *How we use donations*, *Our rules and safety*), edit FAQs, check **Live preview**, click **Save draft**, or click **Publish**. Restore earlier versions anytime from **History**.
3. **Projects & Teams**: Create cleanup drives with WhatsApp group invite links, toggle status, view registered teams, turn on auto-approve for trusted teams, and export team rosters to CSV.
4. **Photo Moderation**: Approve, reject, or set project cover photos submitted through teams' private upload links.
5. **Funds & Data**: Add fund categories, record offline/cash donations, export donation CSVs, adjust regional scrap prices, refresh statistics timestamps, and add trusted sources to the AI Guide.

## Environment Variables (`.env.example`)
- `GEMINI_API_KEY` – automatically injected on AI Studio server runtime for AI Guide and Scan to Check.
- `APP_URL` – hosted URL for sitemap and SEO tags.
- `ADMIN_EMAIL` – optional primary admin Google email.
- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` – optional credentials to switch donations from test pledge mode to live Razorpay checkout.
- `WHATSAPP_BUSINESS_NUMBER` – default WhatsApp click-to-chat number.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` – Cloud SQL PostgreSQL connection settings.

## Key Implementation Notes
- Uses React 19 + Vite + Express (`server.ts`) + Cloud SQL (**PostgreSQL** with **Drizzle ORM**) + **Firebase Authentication** + `@google/genai` server-side AI Gateway (`gemini-helium` with fallback to `gemini-3.5-flash-lite`).
- Uploaded team photos strip GPS/EXIF metadata on-device before upload. Scan-to-Check photos are analyzed in memory and never stored.
- Scrap prices and external statistics include source labels and last-updated dates; admins can override prices directly anytime.
