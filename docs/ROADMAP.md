# What to build next

A plan for couriers, WhatsApp, customer care (CRM), purchasing and accounts (ERP) and an assistant. Written on 30 December 2026.

The order matters. Each step uses what the step before it collects, and the first ones save the most work per day.

| Step | What | Size | Needs from you |
| --- | --- | --- | --- |
| 1 | Open the shop | Small | Payment accounts, your own photos |
| 2 | Couriers | Medium | A merchant account with API access |
| 3 | WhatsApp in the inbox | Medium | A verified Meta Business account and a number |
| 4 | Quotes, reminders and wholesale customers | Medium | Your rules for credit |
| 5 | Suppliers and purchasing | Medium | Your list of suppliers |
| 6 | Expenses, courier settlements and VAT | Medium | An hour with your accountant |
| 7 | An assistant for staff | Small | Shared answers from steps 3 and 4 |
| 8 | An assistant for customers | Large | A month of results from step 7 |

## What is already there

- **Customers:** order history, amount spent, tags, private notes, store credit, groups (ordered twice or more, not seen for a while, never ordered), and messages to a group that agreed to get them.
- **Inbox:** messages from the contact page and from accounts, with a colleague assigned, private notes and an open or closed state.
- **Stock and money:** a ledger for every piece, cost per option, margin, a buying list from the last 30 days, seller balances, rider cash, CSV in and out.
- **WhatsApp:** a message when an order arrives and when its status changes. It works once you add your number and two approved templates under Settings, WhatsApp. It has not been tried with a real Meta account yet.

## 1. Open the shop

Follow "Before you open the shop" in the [README](../README.md). Then sell for two weeks before building more. Real orders will change this list.

## 2. Couriers

Today, staff type the courier and the tracking number by hand.

- **Book from the order page.** One button sends the parcel to the courier and saves the tracking number. Add a `src/server/couriers/` folder with one file per courier, like `payments/`.
- **Follow the parcel.** The courier calls a webhook, or the shop asks every hour. "Delivered" and "came back" then update the order without anybody typing.
- **Settle cash on delivery.** Import the courier's payment file and match it with orders. Parcels that were delivered but never paid show up in a list. This is where shops quietly lose money.

Start with the courier you use most. Ask them for their API documents. For Steadfast, no official public documentation turned up, only an [unofficial client](https://steadfast-python.readthedocs.io/en/latest/order_management.html).

## 3. WhatsApp in the inbox

Customers write to the shop's number and staff answer from Admin, Inbox, next to the customer's orders.

- Add a `channel` and the WhatsApp message ID to `Conversation` and `Message`. The ID is unique, so a message that Meta sends twice is stored once.
- Add `/api/whatsapp`. It checks Meta's signature on every call, as the payment routes do.
- Within 24 hours of the customer's last message, staff can write freely. After that, only an approved template may be sent. The answer box has to say which one applies.
- Meta charges for messages by type and country. Read the [current prices](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) before you plan campaigns.

## 4. Quotes, reminders and wholesale customers

- **Quotes.** Staff put together products and special prices, valid until a date. The customer opens a link and accepts, and it becomes an order. Schools and labs ask for this first.
- **Reminders.** "Call on Sunday" on a customer, a quote or a message. Due ones appear on the Today page.
- **Wholesale.** A price list per customer group, a credit limit and a due date, and a monthly statement.

A separate CRM is only worth its price when several people sell full time. Until then it means keeping two customer lists equal.

## 5. Suppliers and purchasing

- Suppliers with contact details, delivery time and the codes they use.
- Purchase orders that start from the buying list.
- Receiving goods raises the stock and updates the cost to the average you paid.
- Serial numbers, noted when packing, so that a warranty claim can be matched to the sale.

## 6. Expenses, courier settlements and VAT

- Rent, wages, adverts and courier bills, so that the report shows profit and not only margin.
- If you are registered for VAT, invoices in the form the tax office asks for (Mushak 6.3). Have your accountant confirm the layout.
- A monthly file for your accountant's program. Do not build bookkeeping into the shop.
- Stock per location, but only when you have a second one.

## 7. An assistant for staff

A "Suggest an answer" button in the inbox. It reads the message, the customer's order, the product details and the shop's own pages, and writes a draft. A person reads, changes and sends it.

Starting here is cheap and safe. Nothing reaches a customer unread, and what staff change in the drafts shows how good it is.

## 8. An assistant for customers

Build it when staff send most drafts from step 7 without changes.

- **It may** find products, explain delivery and returns from the shop's pages, and look up an order after the customer gives the number and the phone it was placed with.
- **It may not** change orders, promise refunds or prices, or see anybody else's order. The functions it can call are read-only, so a clever message cannot talk it into more.
- **"Talk to a person"** is always visible and opens a conversation in the inbox.
- **Before it goes live,** test it with 50 to 100 real questions in Bangla, English and Bangla written in Latin letters. Set a daily spending limit and an off switch in Settings.
- **On WhatsApp,** keep it to the shop's own business. Since 15 January 2026, Meta [does not allow general chatbots](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/) there. Bots that help a shop's own customers are allowed. Check [Meta's rules for AI providers](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers) again before you start.

## What not to build

- An own accounting system. Export to one instead.
- A mobile app. The shop works on phones, and an app needs its own marketing.
- "Someone in Dhaka just bought this" messages, countdowns without an end, or invented stock numbers. Customers notice, and trust is hard to win back.
