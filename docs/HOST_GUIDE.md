# Sarion Stays — host guide

The workspace is set up for one host. It shows five sections: **Dashboard, Calendar, Guests, Properties and Settings**.

Reservations, enquiries, payments, reminders, housekeeping, reports and staff are hidden but not deleted. To bring one back, set its flag to `true` in `src/config/features.ts`.

## Open and close dates on every portal (Calendar)

1. **Properties:** add each property and its units (rooms).
2. **Calendar → Add iCal feed**, once per portal per property or unit. Paste that portal's iCal *export* link:
   - **Airbnb:** Listing → Availability → Connect calendars → Export calendar.
   - **Booking.com:** Rates & Availability → Sync calendars → Export.
   - **Agoda, MakeMyTrip, VRBO and others:** look for "iCal" or "Sync calendar".
3. **Sync** imports that portal's closed dates. The calendar labels each one "Closed on Airbnb", "Closed on Booking.com" and so on.
4. **Close dates yourself:** use **Block dates** for maintenance or personal use. **Reopen** lifts the block.
5. **Push your closures to every portal:** on each feed press **Export**. The full link is copied to your clipboard. Paste it into that portal's **Import calendar** setting.

   This link contains your own blocks plus dates closed by the *other* portals. A portal's own bookings are not echoed back to it. Together, a booking on one portal closes the dates on all the others.

Portals re-read your export link every few hours (they control the timing). Your app refreshes the portals' calendars when you press Sync. It also refreshes them automatically if the scheduled job is set up; see `CRON_SECRET` in `docs/MODULE_3_GO_LIVE.md` §4.

## Previous guests (Guests → Import CSV)

1. Save your guest list from Excel or Google Sheets as **CSV**. The **Template** button shows the ideal layout, but any column names work.
2. Common headings are recognised automatically, for example Name, Guest name, First/Last name, Mobile, Phone, E-mail, City, Country, Address, ID type, ID number, DOB and Notes. You can change any match.
3. Columns that aren't recognised are kept in the guest's **notes** as "Column: value", so past-stay details such as room, dates or amount are not lost. Choose **Ignore** to leave a column out.
4. Nothing is saved until you press **Import**. Rows without a name are skipped and listed with their row number.
5. Existing guests are matched by email or phone, so importing the same file twice is safe. For a matched guest only empty fields are filled, and new notes are appended. Nothing you have edited is overwritten.

**Guests → Export CSV** downloads all guests in the same layout, for backup or for editing and re-importing.

Limits: 10 MB and 10,000 rows per file. Split larger lists into several files.
