# Chatbot service: WhatsApp pilot

Open **Social media → Chatbots**. Drafts work without a channel. Save a common question and its approved answer from the client's services, then use the test console. The same deterministic matcher runs on inbound WhatsApp messages. The console never writes or sends a message. Matching is against the complete normalized question; add common phrasings as separate entries. No language model is called.

## What's wired

- A workspace can have one draft per transport, and one bot per actual channel account. Nothing sends automatically until a workspace explicitly enables the bot. Only WhatsApp can enable automation in this milestone. Messenger, Instagram DM and Telegram drafts are test-only.
- The existing signed Meta webhook routes by the client's `phone_number_id`. The bot uses only that channel account's own sealed credential. It logs inbound messages, replies, decisions and handoffs in the existing CRM channel data. The matcher just returns whole, approved answers. Pricing and discount inquiries, complaints and requests for a person go to staff. One unrecognized question asks for clarification; two in a row hand off. An active handoff mutes automation until a staff member explicitly resumes it.
- Staff can reply from a conversation during the 24-hour window. Neither the bot nor this staff screen sends free-form replies outside the window, and neither automatically selects templates. On a send with no reliable receipt, check the message in WhatsApp before trying again. A repeated webhook or staff request ID cannot blindly resend a message.
- The repo has no tenant-owned structured service and price catalog. Approved FAQs are the workspace's source for bot replies, with no import of AqarCode’s prices, competitors' observations, or automatic price publication. The test console deliberately omits live account, window and human takeover checks; it tests the answer matcher.

## Before a pilot

1. Review and apply migration `0016_chatbot_service` to staging first. Do not ship the runtime ahead of the migration. The down migration removes bot configuration and decision history, but leaves the existing inbox messages and handoffs intact.
2. Provision the client's own WhatsApp Business account/phone mapping and sealed credential through the channel account setup. This branch does not add a WhatsApp account connector, Meta Embedded Signup, production credentials or webhook subscription setup. Never share the demo account across clients.
3. Verify the existing Meta challenge and signature configuration in staging and the shared Inbox read. Test a correct reply, pricing handoff, staff reply, resume, expired window, and repeated webhook against a designated test phone. Enable live auto-replies only after the tenant approves the answers and the staging checks pass.
4. Bot delivery currently happens within webhook processing, with a short provider timeout. On ambiguous delivery the durable decision shows `uncertain` and is not resent automatically. Before higher volume, add an asynchronous dispatcher with reconciliation for interrupted attempts and provider status events.

The PostgreSQL integration suite exercises the actual signed webhook and tenant SQL with a fake provider. It makes no calls to Meta.
