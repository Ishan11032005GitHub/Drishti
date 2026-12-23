# WhatsApp message templates (submit in Meta WhatsApp Manager)

WhatsApp Manager → Message templates → Create template. Language: **English (en)**.
Use the exact **names** below. Each body is sent with the numbered values shown.

| Name | Category | Body | Button |
|---|---|---|---|
| `jv_order_confirmed` | Utility | Namaste {{1}}, thank you for shopping with Jeevan Niti! Your order {{2}} for {{3}} is confirmed. We'll message you here when it ships. | — |
| `jv_order_shipped` | Utility | Good news {{1}}! Your Jeevan Niti order {{2}} has shipped. {{3}} | — |
| `jv_order_delivered` | Utility | Namaste {{1}}, your Jeevan Niti order {{2}} has been delivered. We hope it brings you peace and positivity. Reply here if you need any help. | — |
| `jv_cart_reminder` | Marketing | Namaste {{1}}, you left something in your cart at Jeevan Niti. Your items are saved — complete your order whenever you're ready. | URL button "Complete order": `https://jeevaniti.com/{{1}}` (dynamic) |
| `jv_booking_confirmed` | Utility | Namaste {{1}}, your consultation with {{2}} on {{3}} is confirmed. We'll remind you an hour before it starts. | — |
| `jv_booking_reminder` | Utility | Namaste {{1}}, your consultation with {{2}} starts at {{3}} — in about an hour. Please keep your birth details handy. | — |
| `jv_daily_report` | Utility | Jeevan Niti daily report for {{1}}. Orders: {{2}}. Sales: {{3}}. Average order: {{4}}. Top product: {{5}}. Low stock: {{6}}. Consultations today: {{7}}. | — |
| `jv_booking_cancelled` | Utility | Namaste {{1}}, your consultation with {{2}} on {{3}} has been cancelled. Reply here if you'd like to book another time. | — |

Example values (Meta asks for them): {{1}} = Asha, {{2}} = #1246 / Acharya Mahesh Joshi, {{3}} = ₹1,299 / 24 Dec, 6:00 pm.
For the cart button example use `123/checkouts/abc/recover`.

Notes
- Marketing messages (cart reminder, Drishti follow-up) go only to customers who ticked marketing consent at checkout, and stop when someone replies **STOP** (START turns them back on).
- The Drishti follow-up is plain text sent inside WhatsApp's 24-hour reply window, so it needs no template.
- Until a template is approved, sends for it fail quietly and are retried a few times.
