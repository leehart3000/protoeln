<script setup lang="ts">
import { computed } from 'vue'

import ExternalLink from '../components/ExternalLink.vue'
import PageTitle from '../components/PageTitle.vue'
import { SITE } from '../site'
import { siteDetailsApply } from '../siteDetails'
import { textLink } from '../styles'
import { useMe } from '../useMe'
import { usePageTitle } from '../usePageTitle'

// What ProtoELN is, and about this site (as ProtoLIMS's About page). Who runs it comes from
// site.ts, and is named only at the addresses its details are for.
usePageTitle('About')
const ownSite = siteDetailsApply(window.location)
const LICENCE_URL = 'https://www.gnu.org/licenses/agpl-3.0.html'
const runBy = `This site is run by ${SITE.operator}, ${SITE.operatorDetail}.`
const email = SITE.contactEmail
const sourceUrl = SITE.sourceUrl

// Who can read the site, and whether it can be changed, as it's set up now (shown once that's
// known)
const me = useMe()
const howItsUsed = computed(() => {
  const details = me.data.value
  if (details === undefined) return ''
  const reading = details.publicRead
    ? 'Anyone can read a public project without signing in; other projects can be seen only by their members.'
    : 'This site is private: its projects can be seen only by their members, once signed in.'
  const changing = details.readOnly
    ? "It's read-only at the moment, so nothing can be changed."
    : 'Members of a project can add and change its notebooks and entries, and every change is recorded.'
  return `${reading} ${changing}`
})
</script>

<template>
  <PageTitle>About ProtoELN</PageTitle>
  <div class="mt-6 max-w-3xl space-y-4">
    <p>
      <strong>ProtoELN</strong> is an electronic lab notebook (ELN) for research labs, and a
      companion to <ExternalLink href="https://protolims.org" text="ProtoLIMS" after="." /> Each
      <RouterLink to="/projects" :class="textLink">project</RouterLink> has notebooks, and each
      notebook has entries: what was planned, done and found. An entry can hold checklists of
      protocol steps, tables of materials, and links to records in ProtoLIMS or another LIMS. Each
      project's page says where its data came from, how it's licensed, and how to cite it.
    </p>
    <p>
      Every save of an entry is recorded, with who made it and when. When an entry is ready, it can
      be made into a numbered version, which can't be edited or deleted in ProtoELN.
    </p>
    <p v-if="howItsUsed">{{ howItsUsed }}</p>
    <p>
      ProtoELN is <strong>open source</strong>, under the
      <ExternalLink :href="LICENCE_URL" text="GNU Affero General Public License v3.0" after="." />
      This site's <ExternalLink :href="sourceUrl" text="source code" /> is available.
    </p>
    <p>
      <template v-if="ownSite">
        {{ runBy }} Contact: <a :href="`mailto:${email}`" :class="textLink">{{ email }}</a>.
      </template>
      <template v-else>
        The people who run this copy of ProtoELN haven't said who they are yet.
      </template>
      See also the <RouterLink to="/privacy" :class="textLink">privacy notice</RouterLink>.
    </p>
  </div>
</template>
