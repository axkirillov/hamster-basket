import { watch } from 'vue'
import {
  addRemapHandler,
  attachNetworkListeners,
  flushQueue,
  isNetworkError,
  isOnline,
  isReachable,
  loadCache,
  noteRequestError,
  pendingCount,
  saveCache,
  setRefreshHandler,
} from '@/lib/offline'
import {
  allLists,
  allTodos,
  currentList,
  fetchLists,
  fetchTodos,
} from '@/vuetils/useTodo'
import {
  allLabels,
  fetchLabels,
  fetchTodoLabels,
  todoLabelMap,
} from '@/vuetils/useLabels'

let currentUserId: string | null = null
let hydratedFor: string | null = null
let watchersRegistered = false

/** Write the current in-memory state to the local cache. */
function persistCache() {
  if (!currentUserId) return
  saveCache({
    userId: currentUserId,
    todos: allTodos.value,
    lists: allLists.value,
    currentListId: currentList.value?.id ?? null,
    labels: allLabels.value,
    todoLabelMap: { ...todoLabelMap.value },
    savedAt: Date.now(),
  })
}

function hydrateCache(userId: string) {
  const cache = loadCache(userId)
  if (!cache) return false
  allTodos.value = cache.todos
  allLists.value = cache.lists
  allLabels.value = cache.labels
  todoLabelMap.value = cache.todoLabelMap
  currentList.value =
    cache.lists.find((l) => l.id === cache.currentListId) ?? cache.lists[0] ?? null
  return true
}

/** Pull fresh data from the server without clobbering pending local changes. */
async function refreshAll() {
  if (pendingCount.value > 0) return
  if (!isOnline.value) return
  try {
    await fetchLists()
    if (pendingCount.value > 0) return
    await fetchTodos()
    if (pendingCount.value > 0) return
    await fetchLabels()
    await fetchTodoLabels()
  } catch (err) {
    if (!isNetworkError(err)) console.error('Refresh failed', err)
    noteRequestError(err)
  }
}

function registerHandlersOnce() {
  if (watchersRegistered) return
  watchersRegistered = true

  setRefreshHandler(refreshAll)

  addRemapHandler((oldId, newId) => {
    allTodos.value.forEach((t) => {
      if (t.id === oldId) t.id = newId
      if (t.list_id === oldId) t.list_id = newId
    })
    allLists.value.forEach((l) => {
      if (l.id === oldId) l.id = newId
    })
    if (currentList.value && currentList.value.id === oldId) {
      currentList.value.id = newId
    }
    allLabels.value.forEach((l) => {
      if (l.id === oldId) l.id = newId
    })

    // Remap todo_ids (keys) and label_ids (values) in the junction map
    const nextMap: Record<number, number[]> = {}
    Object.entries(todoLabelMap.value).forEach(([key, ids]) => {
      const todoId = Number(key) === oldId ? newId : Number(key)
      const remapped = ids.map((id) => (id === oldId ? newId : id))
      const existing = nextMap[todoId]
      nextMap[todoId] = existing
        ? Array.from(new Set([...existing, ...remapped]))
        : remapped
    })
    todoLabelMap.value = nextMap
  })

  watch([allTodos, allLists, currentList, allLabels, todoLabelMap], persistCache, {
    deep: true,
  })
}

/**
 * Prepare offline support for the signed-in user: load cached data instantly,
 * persist future changes, and flush any queued mutations.
 */
export function initSync(userId: string) {
  attachNetworkListeners()
  registerHandlersOnce()

  if (hydratedFor === userId) {
    void flushQueue()
    return
  }

  currentUserId = userId
  hydratedFor = userId

  const hadCache = hydrateCache(userId)
  if (!hadCache) {
    allTodos.value = []
    allLists.value = []
    allLabels.value = []
    todoLabelMap.value = {}
    currentList.value = null
  }

  void flushQueue()
}

/** Clear in-memory state on logout. Cached data and pending ops stay on disk. */
export function resetSync() {
  currentUserId = null
  hydratedFor = null
  allTodos.value = []
  allLists.value = []
  allLabels.value = []
  todoLabelMap.value = {}
  currentList.value = null
}

/**
 * Flush pending mutations and refresh from the server when possible.
 * Used on startup and by the manual retry/status button.
 */
export async function syncNow() {
  isReachable.value = true
  const drained = await flushQueue()
  // flushQueue refreshes after a successful drain; if there was nothing to
  // sync (or it was blocked), refresh here while online.
  if (!drained && pendingCount.value === 0 && isOnline.value) {
    await refreshAll()
  }
}

export { refreshAll }
