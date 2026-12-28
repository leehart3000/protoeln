<script setup lang="ts">
import ExternalLink from '../components/ExternalLink.vue'
import PageTitle from '../components/PageTitle.vue'
import { SITE } from '../site'
import { siteDetailsApply } from '../siteDetails'
import { sectionHeading, textLink } from '../styles'
import { usePageTitle } from '../usePageTitle'

// The site's privacy notice (as ProtoLIMS's). What the software keeps is the same everywhere;
// who runs the site, and where it's hosted, come from site.ts. At any other address, none of the
// notice shows, as part of one could mislead.
usePageTitle('Privacy notice')
const ownSite = siteDetailsApply(window.location)
const GUIDE_URL = 'https://gitlab.com/leehart3000/protoeln/-/blob/main/docs/deployment.md'
const section = 'mt-8 max-w-3xl'
const sectionBody = 'mt-3 space-y-3'
const list = 'list-disc space-y-1 pl-6'
const email = `mailto:${SITE.contactEmail}`
</script>

<template>
  <PageTitle>Privacy notice</PageTitle>

  <div v-if="!ownSite" class="mt-6 max-w-3xl space-y-4">
    <p>
      The people who run this copy of ProtoELN haven't added their privacy notice yet. Please ask
      them how your personal data is used here.
    </p>
    <p>The authors of ProtoELN don't run this site, and don't hold its data.</p>
    <p>
      If you run it, <ExternalLink :href="GUIDE_URL" text="the deployment guide" /> says how to add
      your details.
    </p>
  </div>

  <template v-else>
    <section :class="section">
      <h2 :class="sectionHeading">Who runs this site</h2>
      <div :class="sectionBody">
        <p>
          This site is run by {{ SITE.operator }}, {{ SITE.operatorDetail }}. {{ SITE.operator }}
          decides how personal data here is used, and is the data controller. Contact:
          <a :href="email" :class="textLink">{{ SITE.contactEmail }}</a>.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">What the site doesn't do</h2>
      <div :class="sectionBody">
        <p>
          There are no adverts, no analytics or tracking scripts, and nothing is sold or shared for
          marketing. You don't need to sign in to read the projects this site makes public.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">If you sign in with ORCID</h2>
      <div :class="sectionBody">
        <p>Signing in is for members of projects here, to add or change records. The site keeps:</p>
        <ul :class="list">
          <li>
            your <strong>ORCID iD</strong>, and your <strong>name</strong> as your ORCID record
            shares it (updated each time you sign in);
          </li>
          <li><strong>when you first and last signed in</strong>;</li>
          <li>
            a record of each <strong>signed-in browser</strong> (only a scrambled copy of its
            cookie), until you sign out or it expires;
          </li>
          <li>the <strong>projects</strong> you're a member of, and your role in each.</li>
        </ul>
        <p>
          A project's admins, or the site's administrators, may also add your ORCID iD to it before
          you've signed in.
        </p>
        <p>
          <strong>Changes you make</strong> (saving an entry, making a version, ticking a step, or
          changing a project's members) are recorded with your name or ORCID iD and the time. This
          is part of the scientific record of who did what, and when.
        </p>
      </div>
    </section>

    <section v-if="SITE.importedEntries" :class="section">
      <h2 :class="sectionHeading">If your work was imported here</h2>
      <div :class="sectionBody">
        <p>
          Some entries here were copied from lab notebooks that others had already published openly,
          under licences that allow it. For these, the site keeps and shows the names of the
          original authors, how to cite them, and whatever the notebook itself says, which may name
          other people. Each entry says where it was published, and links to it.
        </p>
        <p>
          If you're named in one, you can ask for it to be corrected, or for your name to be
          removed. Email <a :href="email" :class="textLink">{{ SITE.contactEmail }}</a>.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">If you email</h2>
      <div :class="sectionBody">
        <p>
          Email to <a :href="email" :class="textLink">{{ SITE.contactEmail }}</a> is
          {{ SITE.emailHandling }}. It's used only to deal with what you've written about.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Cookies and your browser</h2>
      <div :class="sectionBody">
        <p>
          The site sets only two cookies, both needed for signing in: one lasting 10 minutes while
          ORCID checks who you are, and your session, lasting up to {{ SITE.sessionDays }} days. If
          you choose light or dark mode, that choice is saved in your own browser, not sent to the
          site. While you browse, your browser also keeps the addresses of the pages you've opened
          in that tab and how far down you were, usually until you close the tab. This isn't sent to
          the site either.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">What the hosts record</h2>
      <div :class="sectionBody">
        <p>
          Like any website, each request passes through services that keep short-term logs of it.
          Those logs include your IP address, the page asked for, and your browser's description.
          {{ SITE.hostsOwnRecords }}
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Why (lawful basis)</h2>
      <div :class="sectionBody">
        <p>Legitimate interests, which are:</p>
        <ul :class="list">
          <li>running the site and keeping it secure;</li>
          <li>keeping an accurate record of who recorded what in lab notebooks;</li>
          <li v-if="SITE.importedEntries">
            showing how the software works with real, openly published science, and crediting the
            people who did it;
          </li>
          <li>answering emails.</li>
        </ul>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Who processes it for this site</h2>
      <div :class="sectionBody">
        <ul :class="list">
          <li v-for="{ name, role } in SITE.processors" :key="name">
            <strong>{{ name }}</strong> {{ role }}.
          </li>
        </ul>
        <p>
          ORCID confirms who you are when you sign in, and {{ SITE.mailboxProvider }} provides the
          mailbox for email. Each also uses data under its own privacy policy.
        </p>
        <p>
          Where data leaves the country, it's under those providers' published safeguards for
          international transfers.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">How long it's kept</h2>
      <div :class="sectionBody">
        <ul :class="list">
          <li>Your account details: while you have an account.</li>
          <li>Sign-ins in progress: 10 minutes at most.</li>
          <li>Sessions: {{ SITE.sessionDays }} days at most.</li>
          <li>{{ SITE.logsKept }}</li>
          <li>The record of changes: kept as part of the scientific record.</li>
          <template v-if="SITE.importedEntries">
            <li>Imported entries, with their authors' names: while they're on the site.</li>
          </template>
          <li>Emails: {{ SITE.emailsKept }}.</li>
        </ul>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Your rights</h2>
      <div :class="sectionBody">
        <p>
          <strong>You can object at any time to how your personal data is used here.</strong>
        </p>
        <p>
          You can also ask to see the personal data held about you, have it corrected or deleted, or
          have its use limited while a question about it is settled. Email
          <a :href="email" :class="textLink">{{ SITE.contactEmail }}</a>. You'll have an answer
          within a month.
        </p>
        <p>
          If you have signed in, your name stays attached to the changes you made, as part of the
          record. Your account and memberships can be removed, and your name taken out where that
          doesn't break the record.
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Complaints</h2>
      <div :class="sectionBody">
        <p>
          If you're unhappy with how your personal data has been handled, email
          <a :href="email" :class="textLink">{{ SITE.contactEmail }}</a>. Your complaint will be
          acknowledged within 30 days, looked into, and you'll be told the outcome.
        </p>
        <p>
          You can also complain to {{ SITE.regulator.name }}, at
          <ExternalLink :href="SITE.regulator.url" :text="SITE.regulator.url" after="." />
        </p>
      </div>
    </section>

    <section :class="section">
      <h2 :class="sectionHeading">Changes to this notice</h2>
      <div :class="sectionBody">
        <p>Changes will be shown here, with the date. Last updated: {{ SITE.privacyUpdated }}.</p>
      </div>
    </section>
  </template>
</template>
