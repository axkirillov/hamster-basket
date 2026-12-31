import { ref } from 'vue'
import { supabase } from '@/lib/supabase'

/**
 * Offline-first support:
 * - Caches lists/todos/labels in localStorage (written from useSync).
 * - Queues mutations while offline (or when the server is unreachable).
 * - Applies queued mutations in order and remaps temporary negative ids
 *   to the real database ids once inserts succeed.
 */

const QUEUE_KEY = 'hamster-basket:queue:v1'
const TEMP_ID_KEY = 'hamster-basket:temp-id:v1'
const CACHE_KEY = 'hamster-basket:cache:v1'

export interface CachedState {
  userId: string
  todos: Todo[]
  lists: TodoList[]
  currentListId: number | null
  labels: Label[]
  todoLabelMap: Record<number, number[]>
  savedAt: number
}

export type NewOp =
  | { type: 'add_list'; tempId: number; payload: { user_id: string; name: string } }
  | { type: 'delete_list'; listId: number }
  | {
      type: 'add_todo'
      tempId: number
      payload: { user_id: string; task: string; list_id?: number }
    }
  | { type: 'update_todo_complete'; todoId: number; is_complete: boolean }
  | { type: 'delete_todo'; todoId: number }
  | {
      type: 'add_label'
      tempId: number
      payload: { user_id: string; name: string; color?: string }
    }
  | { type: 'delete_label'; labelId: number }
  | { type: 'add_todo_label'; todoId: number; labelId: number }
  | { type: 'delete_todo_label'; todoId: number; labelId: number }

export type PendingOp = NewOp & { id: string }

export const isOnline = ref(
  typeof navigator === 'undefined' ? true : navigator.onLine
)
export const isReachable = ref(true)
export const syncing = ref(false)
export const pendingCount = ref(0)
export const lastSyncError = ref<string | null>(null)

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch (err) {
    console.error('Failed to write localStorage', key, err)
  }
}

function makeOpId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function readQueue(): PendingOp[] {
  const raw = safeGet(QUEUE_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

let queue: PendingOp[] = readQueue()
pendingCount.value = queue.length

function persistQueue() {
  safeSet(QUEUE_KEY, JSON.stringify(queue))
  pendingCount.value = queue.length
}

/** Negative ids used locally until the server assigns real ones. */
export function nextTempId(): number {
  let current = Number(safeGet(TEMP_ID_KEY) ?? '0')
  if (!Number.isFinite(current)) current = 0
  if (current > 0) current = 0
  current -= 1
  safeSet(TEMP_ID_KEY, String(current))
  return current
}

// --- Cache ---------------------------------------------------------------

export function saveCache(state: CachedState) {
  safeSet(CACHE_KEY, JSON.stringify(state))
}

export function loadCache(userId: string): CachedState | null {
  const raw = safeGet(CACHE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as CachedState
    if (!parsed || parsed.userId !== userId) return null
    return {
      userId: parsed.userId,
      todos: Array.isArray(parsed.todos) ? parsed.todos : [],
      lists: Array.isArray(parsed.lists) ? parsed.lists : [],
      currentListId: parsed.currentListId ?? null,
      labels: Array.isArray(parsed.labels) ? parsed.labels : [],
      todoLabelMap: parsed.todoLabelMap ?? {},
      savedAt: parsed.savedAt ?? 0,
    }
  } catch {
    return null
  }
}

// --- Callbacks registered by useSync --------------------------------------

let refreshHandler: (() => Promise<void>) | null = null
const remapHandlers: Array<(oldId: number, newId: number) => void> = []

export function setRefreshHandler(fn: () => Promise<void>) {
  refreshHandler = fn
}

export function addRemapHandler(fn: (oldId: number, newId: number) => void) {
  remapHandlers.push(fn)
}

// --- Network helpers ------------------------------------------------------

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const anyErr = err as any
  const message = String(anyErr?.message ?? anyErr ?? '').toLowerCase()
  if (
    /failed to fetch|networkerror|network error|load failed|fetch failed|timeout|offline|err_internet_disconnected|econnrefused|enotfound/.test(
      message
    )
  ) {
    return true
  }
  if (anyErr && typeof anyErr === 'object' && !anyErr.code && anyErr.status === 0) {
    return true
  }
  return false
}

export function noteRequestError(err: unknown) {
  if (isNetworkError(err)) {
    isReachable.value = false
  }
}

export function noteRequestSuccess() {
  isReachable.value = true
}

// --- Queue ----------------------------------------------------------------

export function enqueue(op: NewOp) {
  queue.push({ ...op, id: makeOpId() })
  persistQueue()
  void flushQueue()
}

function remapOp(op: PendingOp, oldId: number, newId: number) {
  const anyOp = op as any
  if (anyOp.todoId === oldId) anyOp.todoId = newId
  if (anyOp.labelId === oldId) anyOp.labelId = newId
  if (anyOp.listId === oldId) anyOp.listId = newId
  if (anyOp.payload && anyOp.payload.list_id === oldId) {
    anyOp.payload.list_id = newId
  }
}

function remapLocalId(oldId: number, newId: number) {
  if (oldId === newId) return
  queue.forEach((op) => remapOp(op, oldId, newId))
  persistQueue()
  remapHandlers.forEach((fn) => fn(oldId, newId))
}

type ExecResult =
  | { status: 'ok'; realId?: number }
  | { status: 'retry' }
  | { status: 'drop'; error?: unknown }

async function executeOp(op: PendingOp): Promise<ExecResult> {
  try {
    let error: any = null
    let realId: number | undefined

    switch (op.type) {
      case 'add_list': {
        const { data, error: err } = await supabase
          .from('todo_lists')
          .insert(op.payload)
          .select()
          .single()
        error = err
        if (data) realId = data.id
        break
      }
      case 'delete_list': {
        const todosRes = await supabase
          .from('todos')
          .delete()
          .eq('list_id', op.listId)
        if (todosRes.error) {
          error = todosRes.error
          break
        }
        const { error: err } = await supabase
          .from('todo_lists')
          .delete()
          .eq('id', op.listId)
        error = err
        break
      }
      case 'add_todo': {
        const { data, error: err } = await supabase
          .from('todos')
          .insert(op.payload)
          .select()
          .single()
        error = err
        if (data) realId = data.id
        break
      }
      case 'update_todo_complete': {
        const { error: err } = await supabase
          .from('todos')
          .update({ is_complete: op.is_complete })
          .eq('id', op.todoId)
        error = err
        break
      }
      case 'delete_todo': {
        const { error: err } = await supabase
          .from('todos')
          .delete()
          .eq('id', op.todoId)
        error = err
        break
      }
      case 'add_label': {
        const { data, error: err } = await supabase
          .from('labels')
          .insert(op.payload)
          .select()
          .single()
        error = err
        if (data) realId = data.id
        break
      }
      case 'delete_label': {
        const { error: err } = await supabase
          .from('labels')
          .delete()
          .eq('id', op.labelId)
        error = err
        break
      }
      case 'add_todo_label': {
        const { error: err } = await supabase
          .from('todo_labels')
          .insert({ todo_id: op.todoId, label_id: op.labelId })
        error = err
        break
      }
      case 'delete_todo_label': {
        const { error: err } = await supabase
          .from('todo_labels')
          .delete()
          .eq('todo_id', op.todoId)
          .eq('label_id', op.labelId)
        error = err
        break
      }
    }

    if (error) {
      if (isNetworkError(error)) return { status: 'retry' }
      console.error(`Offline queue: dropping ${op.type} after server error`, error)
      return { status: 'drop', error }
    }
    return { status: 'ok', realId }
  } catch (err) {
    if (isNetworkError(err)) return { status: 'retry' }
    console.error(`Offline queue: dropping ${op.type} after exception`, err)
    return { status: 'drop', error: err }
  }
}

let flushing = false
let retryTimer: number | undefined

function scheduleRetry() {
  if (retryTimer !== undefined || typeof window === 'undefined') return
  retryTimer = window.setTimeout(() => {
    retryTimer = undefined
    if (queue.length > 0) void flushQueue()
  }, 5000)
}

/**
 * Flush queued mutations in order. Returns true when the queue was drained
 * (and a server refresh was requested), false when there was nothing to do
 * or syncing had to wait for connectivity.
 */
export async function flushQueue(): Promise<boolean> {
  if (flushing) return false
  if (queue.length === 0) {
    pendingCount.value = 0
    return false
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    isOnline.value = false
    return false
  }

  flushing = true
  syncing.value = true
  lastSyncError.value = null
  let drained = false

  try {
    while (queue.length > 0) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        isOnline.value = false
        break
      }
      const op = queue[0]
      const result = await executeOp(op)
      if (result.status === 'retry') {
        isReachable.value = false
        break
      }
      isReachable.value = true
      if (result.status === 'ok' && result.realId != null && 'tempId' in op) {
        remapLocalId(op.tempId, result.realId)
      }
      queue.shift()
      persistQueue()
    }
    if (queue.length === 0) drained = true
  } finally {
    flushing = false
    syncing.value = false
    pendingCount.value = queue.length
  }

  if (drained) {
    if (refreshHandler) {
      try {
        await refreshHandler()
      } catch (err) {
        console.error('Refresh after sync failed', err)
      }
    }
    return true
  }

  if (queue.length > 0 && isOnline.value) {
    scheduleRetry()
  }
  return false
}

// --- Realtime refresh debouncing -----------------------------------------

let refreshTimer: number | undefined

export function requestRefresh() {
  if (pendingCount.value > 0 || !isOnline.value) return
  if (typeof window === 'undefined') return
  if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
  refreshTimer = window.setTimeout(() => {
    refreshTimer = undefined
    if (pendingCount.value > 0) return
    void refreshHandler?.()
  }, 300)
}

// --- Network listeners ----------------------------------------------------

let listenersAttached = false

export function attachNetworkListeners() {
  if (listenersAttached || typeof window === 'undefined') return
  listenersAttached = true

  window.addEventListener('online', () => {
    isOnline.value = true
    isReachable.value = true
    if (queue.length > 0) {
      void flushQueue()
    } else {
      requestRefresh()
    }
  })
  window.addEventListener('offline', () => {
    isOnline.value = false
  })
  window.addEventListener('focus', () => {
    if (queue.length > 0) void flushQueue()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && queue.length > 0) void flushQueue()
  })
}
