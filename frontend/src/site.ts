// Who runs this ProtoELN site, and where it's hosted, for its About and Privacy pages and its
// footer (as site.ts in ProtoLIMS). These are protoeln.org's; anyone running ProtoELN elsewhere
// sets their own here (the pages' wording otherwise fits any site).
export const SITE = {
  // The addresses these details are for, the main one first. At any other address, the About
  // and Privacy pages don't show them (see siteDetails.ts).
  addresses: ['https://protoeln.org', 'https://staging.protoeln.org'],
  // What a shared link shows, on any of the site's pages (vite.config.ts adds it to index.html).
  // The picture is public/brand/link-preview.png.
  preview: {
    title: 'ProtoELN | Electronic lab notebook',
    description:
      'A prototype electronic lab notebook. This demo is read-only, and shows published open lab notebooks.',
    pictureDescription:
      'The ProtoELN logo, and the words "A prototype open-source electronic lab notebook"',
  },
  // Who runs the site, and decides how personal data here is used (the data controller).
  operator: 'Lee Hart',
  // How they run it, completing "This site is run by Lee Hart, …".
  operatorDetail: 'personally, as a non-commercial project in the UK',
  // Where to send privacy questions and requests.
  contactEmail: 'privacy@protoeln.org',
  // Where the site's source code is (the AGPL asks for it to be offered).
  sourceUrl: 'https://gitlab.com/leehart3000/protoeln',
  // Who processes personal data for the site, and what for. (ORCID isn't one of them: it acts for
  // itself, so the privacy notice names it separately.)
  processors: [
    {
      name: 'Cloudflare',
      role: 'serves the website and runs the application, from its global network, keeps files such as images in entries (in the EU), and forwards email',
    },
    { name: 'MongoDB Atlas', role: 'hosts the database, on AWS in Ireland' },
  ],
  // What happens to email sent to the contact address, completing "Email to … is …".
  emailHandling: 'forwarded to a Gmail mailbox, so Cloudflare and Google handle it too',
  // Who provides the mailbox it ends up in.
  mailboxProvider: 'Google',
  // What the hosts record for their own purposes, if anything.
  hostsOwnRecords:
    'Cloudflare also keeps some records of traffic for its own purposes, such as protecting its network, under its own privacy policy.',
  // How long the hosts' logs are kept.
  logsKept:
    "Cloudflare's logs of requests to the application: up to 7 days. Its other records of traffic and forwarded email that this site can see: about a month.",
  // Where to complain about how personal data is handled.
  regulator: {
    name: "the Information Commission (ICO), the UK's data protection regulator",
    url: 'https://ico.org.uk',
  },
  // How many days a session lasts. It must match the API's PROTOELN_SESSION_DAYS.
  sessionDays: 14,
  // How long emails are kept, completing "Emails: …".
  emailsKept: 'up to a year after the matter is settled',
  // Whether the site has entries imported from others' notebooks, which the privacy notice then
  // says more about.
  importedEntries: true,
  // When the privacy notice last changed.
  privacyUpdated: '26 December 2026',
}
