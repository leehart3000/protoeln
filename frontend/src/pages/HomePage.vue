<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { computed, type Component } from 'vue'

import { fetchAllEntries, fetchAllNotebooks, fetchProjects } from '../api'
import { EntryIcon, NotebookIcon, ProjectIcon } from '../icons'
import { useHomeTitle } from '../usePageTitle'

useHomeTitle()

// The home page: what ProtoELN is, and a card for each kind of record with how many the
// visitor can see, each linking to the list of them (as on protolims.org). The cards share
// their lists' queries, so going on to a list is instant.
const KINDS: {
  label: string
  one: string
  to: string
  icon: Component
  queryKey: string
  fetchAll: () => Promise<unknown[]>
}[] = [
  {
    label: 'Projects',
    one: 'Project',
    to: '/projects',
    icon: ProjectIcon,
    queryKey: 'projects',
    fetchAll: fetchProjects,
  },
  {
    label: 'Notebooks',
    one: 'Notebook',
    to: '/notebooks',
    icon: NotebookIcon,
    queryKey: 'notebooks',
    fetchAll: fetchAllNotebooks,
  },
  {
    label: 'Entries',
    one: 'Entry',
    to: '/entries',
    icon: EntryIcon,
    queryKey: 'entries',
    fetchAll: fetchAllEntries,
  },
]

const lists = KINDS.map((kind) => useQuery({ queryKey: [kind.queryKey], queryFn: kind.fetchAll }))

// Each card's count, as in "3 Entries" or "1 Entry". Until the count arrives, a grey bar stands
// in for it. If it can't be loaded, the card has only its label: the list it links to explains
// the problem. A count that has loaded stays, even if a later refresh fails.
const cards = computed(() =>
  KINDS.map((kind, index) => {
    const list = lists[index]
    const count = list?.data.value?.length
    return {
      ...kind,
      count: count?.toLocaleString('en-GB'),
      // Counts past failures, so the bar doesn't come back while a failed list is tried again
      failed: count === undefined && (list?.errorUpdateCount.value ?? 0) > 0,
      name: count === 1 ? kind.one : kind.label,
    }
  }),
)
</script>

<template>
  <h1 class="font-brand text-2xl tracking-tight sm:text-3xl">
    <span class="text-fg">Welcome to Proto</span><span class="font-bold">ELN</span>
  </h1>
  <p class="mt-3 max-w-2xl text-lg text-muted">
    A prototype electronic lab notebook: write up experiments and protocols, keep the data with
    them, and keep numbered versions as they change.
  </p>
  <ul aria-label="What's here" class="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
    <li v-for="card in cards" :key="card.to" class="flex">
      <!-- min-w-0 keeps a card to its column, so it's the same size with a bar or a count; the
           tighter sides leave room for both on phones -->
      <RouterLink
        :to="card.to"
        class="flex min-w-0 flex-1 items-start gap-2 rounded-lg border border-line bg-panel px-3 py-4 font-medium hover:border-gold hover:bg-gold/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-link sm:gap-3 sm:px-4 sm:text-lg"
      >
        <component :is="card.icon" aria-hidden="true" class="size-6 shrink-0 text-primary" />
        <!-- The space is inside the {{ }}, so Vue keeps it however the lines are wrapped -->
        <span class="whitespace-nowrap">
          <span v-if="card.count !== undefined" class="tabular-nums">{{ card.count }}</span>
          <!-- Two digits wide and as tall as one, so it can't be taken for a dash -->
          <span
            v-else-if="!card.failed"
            aria-hidden="true"
            class="inline-block h-[0.7em] w-[2ch] rounded-sm bg-line tabular-nums motion-safe:animate-pulse"
          ></span
          >{{ card.failed ? card.name : ` ${card.name}` }}
        </span>
      </RouterLink>
    </li>
  </ul>
</template>
