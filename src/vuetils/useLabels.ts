import { supabase } from '@/lib/supabase'
import { ref } from 'vue'
import {
  enqueue,
  isNetworkError,
  isOnline,
  nextTempId,
  noteRequestError,
  noteRequestSuccess,
  pendingCount,
  requestRefresh,
} from '@/lib/offline'

const allLabels = ref<Label[]>([])
// Maps todo_id -> array of label ids
const todoLabelMap = ref<Record<number, number[]>>({})

/**
 * Fetch all labels for the current user
 */
async function fetchLabels() {
  try {
    if (!isOnline.value || pendingCount.value > 0) return

    const { data: labels, error } = await supabase.from('labels').select('*').order('name')

    if (error) {
      noteRequestError(error)
      console.error('Error fetching labels', error)
      return
    }
    if (pendingCount.value > 0) return
    noteRequestSuccess()

    allLabels.value = labels ?? []
  } catch (err) {
    if (!isNetworkError(err)) {
      console.error('Unknown error fetching labels', err)
    }
    noteRequestError(err)
  }
}

/**
 * Create a new label optimistically and queue the server insert.
 */
async function addLabel(label: Omit<Label, 'id' | 'created_at'>): Promise<Label | null> {
  const tempId = nextTempId()
  const optimistic: Label = {
    ...label,
    id: tempId,
    created_at: new Date().toISOString(),
  }
  allLabels.value.push(optimistic)
  enqueue({
    type: 'add_label',
    tempId,
    payload: {
      user_id: label.user_id,
      name: label.name,
      color: label.color,
    },
  })
  return optimistic
}

/**
 * Delete a label locally right away and queue the server delete.
 */
async function deleteLabel(label: Label): Promise<boolean> {
  try {
    if (label.id == null) return false
    const labelId = label.id

    allLabels.value = allLabels.value.filter((l) => l.id !== labelId)
    Object.keys(todoLabelMap.value).forEach((todoIdStr) => {
      const todoId = Number(todoIdStr)
      const remaining = todoLabelMap.value[todoId].filter((lid) => lid !== labelId)
      if (remaining.length === 0) {
        delete todoLabelMap.value[todoId]
      } else {
        todoLabelMap.value[todoId] = remaining
      }
    })

    enqueue({ type: 'delete_label', labelId })
    return true
  } catch (err) {
    console.error('Unknown error deleting label', err)
    return false
  }
}

/**
 * Fetch all todo-label assignments
 */
async function fetchTodoLabels() {
  try {
    if (!isOnline.value || pendingCount.value > 0) return

    const { data, error } = await supabase.from('todo_labels').select('*')

    if (error) {
      noteRequestError(error)
      console.error('Error fetching todo labels', error)
      return
    }
    if (pendingCount.value > 0) return
    noteRequestSuccess()

    const map: Record<number, number[]> = {}
    ;(data ?? []).forEach((tl: TodoLabel) => {
      if (!map[tl.todo_id]) map[tl.todo_id] = []
      map[tl.todo_id].push(tl.label_id)
    })
    todoLabelMap.value = map
  } catch (err) {
    if (!isNetworkError(err)) {
      console.error('Unknown error fetching todo labels', err)
    }
    noteRequestError(err)
  }
}

/**
 * Assign a label to a todo optimistically and queue the insert.
 */
async function addLabelToTodo(todoId: number, labelId: number): Promise<boolean> {
  if (!todoLabelMap.value[todoId]) {
    todoLabelMap.value[todoId] = []
  }
  if (!todoLabelMap.value[todoId].includes(labelId)) {
    todoLabelMap.value[todoId].push(labelId)
  }
  enqueue({ type: 'add_todo_label', todoId, labelId })
  return true
}

/**
 * Remove a label from a todo optimistically and queue the delete.
 */
async function removeLabelFromTodo(todoId: number, labelId: number): Promise<boolean> {
  if (todoLabelMap.value[todoId]) {
    const remaining = todoLabelMap.value[todoId].filter((lid) => lid !== labelId)
    if (remaining.length === 0) {
      delete todoLabelMap.value[todoId]
    } else {
      todoLabelMap.value[todoId] = remaining
    }
  }
  enqueue({ type: 'delete_todo_label', todoId, labelId })
  return true
}

/**
 * Remove all in-memory label assignments for a todo (used when a todo is deleted).
 */
function removeTodoLabelsFromMap(todoId: number) {
  if (todoLabelMap.value[todoId]) {
    delete todoLabelMap.value[todoId]
  }
}

/**
 * Get labels assigned to a specific todo
 */
function getTodoLabels(todoId: number): Label[] {
  const labelIds = todoLabelMap.value[todoId] ?? []
  return allLabels.value.filter((l) => labelIds.includes(l.id!))
}

/**
 * Check if a todo has a specific label
 */
function hasLabel(todoId: number, labelId: number): boolean {
  return (todoLabelMap.value[todoId] ?? []).includes(labelId)
}

// Realtime subscription for labels and todo_labels changes
const labelChannel = supabase
  .channel('label-changes')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'labels' }, () => {
    console.log('Labels changed, refreshing...')
    requestRefresh()
  })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'todo_labels' }, () => {
    console.log('Todo labels changed, refreshing...')
    requestRefresh()
  })
  .subscribe()

export {
  allLabels,
  todoLabelMap,
  fetchLabels,
  addLabel,
  deleteLabel,
  fetchTodoLabels,
  addLabelToTodo,
  removeLabelFromTodo,
  removeTodoLabelsFromMap,
  getTodoLabels,
  hasLabel,
}
