<script setup lang="ts">
import type { EntrySummary, NotebookRef, ProjectRef } from '../api'
import { formatDateTime, KIND_LABELS, shortNames, STATUS_LABELS, writtenBy } from '../format'
import { KIND_ICONS } from '../kinds'
import {
  badge,
  rowLink,
  table,
  tableCell,
  tableHead,
  tableHeader,
  tableRow,
  tableWrapper,
} from '../styles'
import RowDetails from './RowDetails.vue'

// A table of entries, each row linking to its entry. With `showPlace` (in the list of every
// entry), it also says which notebook and project each is in (as ProtoLIMS does for studies):
// in a column on wide screens, and under the title on narrower ones. An imported entry's author
// is whoever wrote it, not whoever imported it. "Imported" is said under its title, not in the
// Status column: where it came from, and where it is in the workflow, are separate facts.
defineProps<{
  entries: (EntrySummary & { notebook?: NotebookRef; project?: ProjectRef })[]
  showPlace?: boolean
}>()
</script>

<template>
  <div :class="tableWrapper">
    <table :class="table">
      <thead :class="tableHead">
        <tr>
          <th scope="col" :class="tableHeader">Code</th>
          <th scope="col" :class="tableHeader">Entry</th>
          <th v-if="showPlace" scope="col" :class="tableHeader" class="max-lg:hidden">Where</th>
          <th scope="col" :class="tableHeader" class="max-md:hidden">Kind</th>
          <th scope="col" :class="tableHeader" class="max-sm:hidden">Status</th>
          <th scope="col" :class="tableHeader" class="max-lg:hidden">Author</th>
          <th scope="col" :class="tableHeader" class="max-xl:hidden">Versions</th>
          <th scope="col" :class="tableHeader" class="max-xl:hidden">Last saved</th>
          <th :class="tableHeader" aria-hidden="true"></th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line">
        <tr v-for="entry in entries" :key="entry.code" :class="tableRow">
          <td :class="tableCell" class="font-mono whitespace-nowrap">{{ entry.code }}</td>
          <td :class="tableCell">
            <RouterLink :to="`/entries/${entry.code}`" :class="rowLink">
              {{ entry.title }}
            </RouterLink>
            <!-- That it came from elsewhere, with its original authors when there's no room for
                 the Author column -->
            <p v-if="entry.originalAuthors" class="mt-1 text-xs text-muted">
              Imported<span v-if="entry.originalAuthors.length > 0" class="lg:hidden"
                >, original authors: {{ shortNames(entry.originalAuthors) }}</span
              >
            </p>
            <!-- Where it is, under its title when there's no room for the Where column -->
            <p v-if="showPlace" class="mt-1 text-xs text-muted lg:hidden">
              {{ entry.notebook?.title }} ·
              <span class="font-mono">{{ entry.project?.code }}</span>
            </p>
          </td>
          <td v-if="showPlace" :class="tableCell" class="max-lg:hidden">
            {{ entry.notebook?.title }}
            <div class="mt-1 font-mono text-xs text-muted">{{ entry.project?.code }}</div>
          </td>
          <td :class="tableCell" class="max-md:hidden">
            <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
              <component
                :is="KIND_ICONS[entry.kind]"
                aria-hidden="true"
                class="size-4 shrink-0 text-primary"
              />
              {{ KIND_LABELS[entry.kind] }}
            </span>
          </td>
          <td :class="tableCell" class="max-sm:hidden">
            <span :class="badge">{{ STATUS_LABELS[entry.status] }}</span>
          </td>
          <td :class="tableCell" class="max-lg:hidden">{{ writtenBy(entry) }}</td>
          <td :class="tableCell" class="max-xl:hidden">{{ entry.latestVersion }}</td>
          <td :class="tableCell" class="whitespace-nowrap max-xl:hidden">
            {{ formatDateTime(entry.updatedAt) }}
          </td>
          <RowDetails />
        </tr>
      </tbody>
    </table>
  </div>
</template>
