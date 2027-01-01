# Privacy Policy

**[Operator name]** in **[Operator country]** operates NineFold and is responsible for the personal information described here. NineFold is a privately run, noncommercial project. For privacy questions or requests, email **[Contact email]**.

## Information NineFold uses

- **Accounts and sign-in.** NineFold stores your account ID, role, access status, optional display name, app permissions, and invitation and redemption records. Passkey sign-in uses a credential ID, public key, and verification information such as a signature counter. Your authenticator handles your private key and any PIN or biometric check. NineFold stores temporary sign-in challenges and hashed session and invitation tokens. It uses the IP address supplied by Cloudflare to limit repeated authentication requests.
- **Preferences and activity.** NineFold stores your theme, wallpaper, Home layout, and notification history. Notification records include messages, senders, recipients, and whether a recipient reads or dismisses them. Sharing records identify the accounts and apps involved and record requests, decisions, revocations, and blocks.
- **Calendar.** Calendar stores event titles, dates and times, time zones, locations, and notes. When you import events from Google, NineFold also stores imported details and information that identifies and updates those event copies.
- **Spoon Planner.** NineFold stores your selected mood, planned spoon value, and optional note with the appointment they belong to. Calendar and Spoon Planner entries can contain sensitive information, including information about your health, depending on what you enter or import.
- **Dagrapport.** NineFold stores private activity entries with a report date, title, optional start and end times, mood, spoon value, and notes. An entry can reference a Calendar appointment. If you create an appointment from a report, Calendar also stores the activity title and timing.
- **Lists.** NineFold stores list titles, items, completion status, order, settings, and the account IDs of owners and editors.
- **Monument Square.** The game saves your in-game location, job and carried item, completed work, skills, play sessions, scores, chat messages and reports. This lets your builder resume work, contribute to the shared world and receive credit for completed steps.
- **Information you send us.** If you contact the operator or freely contribute material for the project to use, NineFold uses what you provide to respond and to run and improve the project for noncommercial purposes.

Members need an invitation and passkey to create and use an account. Profile details, app entries, Google import, and sharing are choices you control.

## Why NineFold uses this information

NineFold uses account and app information to sign you in, remember settings, deliver notifications, provide the apps and sharing you choose, and support the service. Where GDPR applies, providing the features you request generally relies on performance of the service agreement. Keeping the service secure and preventing abuse relies on the operator’s legitimate interests where permitted. Legal obligations may require certain processing. Where a use relies on consent, you can withdraw it at any time. Where the law requires an additional condition for processing sensitive data, that condition applies in addition to the ordinary lawful basis.

## Who can see information

- **Monument Square players.** When you enter, other players with access can see your display name or builder alias, avatar, in-game location, current job, carried item, chat and published score. The game keeps detailed work records, skill counts and session receipts private to your account. Administrators with game access can see which messages were reported and remove messages. Everyone in the square can read global chat, including messages shown in speech bubbles.
- **NineFold administrators.** Administrators can manage invitations, see profile and account access information, grant apps, and send notifications. Private app records are available to the account that owns them and to accounts the owner allows to view them. The operator may need limited access to information to support the service, respond to a security incident, or meet legal obligations. Google data is subject to the access limits below.
- **People you approve.** In Shared apps, you can give a specific account read-only access to a specific app. Calendar sharing can show event details, imported descriptions, and personal notes. Spoon Planner sharing can show appointment summaries and your mood, spoons, and plan notes. Dagrapport sharing can show logged activities, saved times, actual moods and spoon values, and report notes. A recipient you approve for both Calendar and Dagrapport can also see your monthly spoon totals. Display names and account IDs help identify the people involved. In **Account → Manage sharing**, you can revoke access or block future requests. Revocation ends future access through NineFold. A recipient may still have copies they previously made.
- **List editors.** The list owner can give specific NineFold accounts access to view and edit a list, including its text and completion status. The owner can remove access or delete the list.
- **Service providers and legal recipients.** Cloudflare hosts and protects NineFold and stores app data in Cloudflare D1. It processes information such as IP addresses and request metadata to deliver and secure the service. Google handles authorization and calendar access when you choose to import. Information may be disclosed where required by applicable law. Service processing can take place in other countries. Contact the operator for information about applicable transfer safeguards. [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/) · [Google Privacy Policy](https://policies.google.com/privacy)

## Optional agent access

Agent access is off by default. In **Settings → Agent access**, you can explicitly create a read-only credential and choose what data it can disclose. Available datasets can include Calendar appointment titles and timing, Dagrapport daily spoon totals, tasks in lists you own, and appearance preferences. The public agent manual describes the available requests. Authorized requests return data from your NineFold account to the credential holder.

A header key can cover multiple selected datasets and has the expiration you choose. A browsing link covers a single request and expires after 15 minutes. Treat both as secrets. NineFold stores a hash of the credential along with its name, scope, and expiration. You can revoke each credential in Settings. Revocation stops future authorized requests through that credential. Third parties may retain data they already received.

Agent access is **not leak-proof**. Anyone who obtains a working credential can use it within its scope. Browsing links contain the credential in the URL, which can be retained in browser history, chats, infrastructure logs, or by the service you send it to. External assistants may process and retain requests, credentials, and data under their own privacy policies. This can include information about your health or routine depending on the dataset. Choose what to share and with whom before creating a credential.

## Google Calendar import

You choose when to connect Google. NineFold asks for read-only permission to list calendars and read events. It reads calendar identifiers, names, and time zones so you can select calendars. For the calendars and date range you select, it reads event titles, dates and times, time zones, locations, descriptions, identifiers, and update, recurrence, and cancellation information. NineFold uses these details to create and update local copies in Calendar, show appointments in Spoon Planner, and display the applicable details to an account if you explicitly approve its read-only access.

The import uses a short-lived access token stored in encrypted form while needed. NineFold removes stored access credentials when the import completes, you disconnect through NineFold, or you sign out. Expired import records are cleaned up automatically. You can revoke permission in your Google account. To erase saved copies after disconnecting, remove the events in NineFold or contact the operator. [Google account connections](https://myaccount.google.com/connections)

NineFold’s use and transfer of information received from Google APIs to any other app will adhere to the Google API Services User Data Policy, including the Limited Use requirements. NineFold uses Google data to provide or improve the user-facing features described here. Human access is limited to the specific data you expressly allow someone to see, access necessary to investigate abuse or a security issue, access required by law, or internal work with aggregated and anonymized data as that policy permits. [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)

## Cookies

- **Sign-in session.** The session cookie keeps you signed in for up to 24 hours and is cleared on sign-out.
- **Passkey challenge.** A temporary cookie links a passkey request to your browser for up to five minutes.
- **Time zone.** The time-zone cookie lets Calendar and Spoon Planner show appointment times in your device’s zone. It lasts up to one year.

## How long information is kept

Monument Square shows up to 50 messages from the last 24 hours. A scheduled cleanup removes older messages and their reports. Removing a message also removes its reports. Work records, skills and session scores stay with your account across visits. Completed construction and shared materials remain in the world.

NineFold keeps account details, settings, app data, notification records, and sharing history for as long as needed to provide and manage your account and the service. An expired invitation or a dismissed notification can still have a stored record. You can remove individual events in Calendar. Removing an event also removes its linked Spoon Planner entry. Deleted data can remain in Cloudflare recovery copies until the recovery window expires. Records required for security or legal obligations may be kept for the relevant period. [Cloudflare D1 recovery windows](https://developers.cloudflare.com/d1/reference/time-travel/)

## Your choices and rights

Use **Settings** to update your display name, **Calendar** to manage events, and **Account → Manage sharing** to manage access to your apps. Use **Dagrapport → Export reports** to download your activities for selected dates. Email **[Contact email]** to request a copy or correction of your information, account closure, or deletion. The operator may verify your identity before acting on a request.

Depending on applicable law, you may also have rights to access, correct, erase, restrict, or receive a portable copy of your data, to object to processing, or to withdraw consent. You can lodge a complaint with the relevant data protection authority. Withdrawal applies to future uses that depend on your consent. [European Data Protection Board guidance on privacy rights](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en)

## Changes to this policy

NineFold will post updates here and provide notice or seek permission when required. If NineFold changes how it uses Google data in a material way, it will notify affected users and obtain consent before using that data for the new purpose.
