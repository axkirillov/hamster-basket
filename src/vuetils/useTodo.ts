/* eslint-disable @typescript-eslint/camelcase */
import { supabase } from '@/lib/supabase'
import { ref } from 'vue'
import { userSession } from '@/vuetils/useAuth'
import {
  enqueue,
  isOnline,
  isNetworkError,
  nextTempId,
  noteRequestError,
  noteRequestSuccess,
  pendingCount,
  requestRefresh,
} from '@/lib/offline'
import { removeTodoLabelsFromMap } from '@/vuetils/useLabels'

const allTodos = ref<Todo[]>([])
const allLists = ref<TodoList[]>([])
const currentList = ref<TodoList | null>(null)

/**
 * Retrieve all lists for the signed in user.
 * Skips network access while offline or while local mutations are pending
 * so cached/optimistic state is never clobbered.
 */
async function fetchLists() {
  try {
    if (!isOnline.value || pendingCount.value > 0) return

    const { data: lists, error } = await supabase.from('todo_lists').select('*').order('id')

    if (error) {
      noteRequestError(error)
      console.log('error', error)
      return
    }
    if (pendingCount.value > 0) return
    noteRequestSuccess()

    // handle for when no lists are returned
    if (lists === null || lists.length === 0) {
      // Create a default list if no lists exist
      if (userSession.value?.user.id) {
        const defaultList = await addList({
          user_id: userSession.value.user.id,
          name: 'Default List',
        })
        if (defaultList) {
          currentList.value = defaultList
        }
      }
      return
    }

    const previousListId = currentList.value?.id
    allLists.value = lists
    currentList.value = lists.find((l) => l.id === previousListId) ?? lists[0]
    console.log('got lists!', allLists.value)
  } catch (err) {
    if (!isNetworkError(err)) {
      console.error('Error retrieving lists from db', err)
    }
    noteRequestError(err)
  }
}

/**
 * Retrieve all todos for the signed in user.
 * The list filter is applied client-side in `filteredTodos` so switching
 * lists works offline from the cached data.
 */
async function fetchTodos(_listId?: number) {
  try {
    if (!isOnline.value || pendingCount.value > 0) return

    const { data: todos, error } = await supabase.from('todos').select('*').order('id')

    if (error) {
      noteRequestError(error)
      console.log('error', error)
      return
    }
    if (pendingCount.value > 0) return
    noteRequestSuccess()

    allTodos.value = todos ?? []
    console.log('got todos!', allTodos.value)
  } catch (err) {
    if (!isNetworkError(err)) {
      console.error('Error retrieving data from db', err)
    }
    noteRequestError(err)
  }
}

/**
 * Add a new list optimistically and queue the server insert.
 */
async function addList(list: TodoList): Promise<null | TodoList> {
  const tempId = nextTempId()
  const optimistic: TodoList = {
    ...list,
    id: tempId,
    created_at: new Date().toISOString(),
  }
  allLists.value.push(optimistic)
  enqueue({
    type: 'add_list',
    tempId,
    payload: { user_id: list.user_id, name: list.name },
  })
  return optimistic
}

/**
 * Delete a list locally right away and queue the server delete.
 */
async function deleteList(list: TodoList): Promise<boolean> {
  try {
    if (list.id == null) return false
    const listId = list.id

    // Remove todos belonging to this list and their label assignments locally
    const removedTodoIds = allTodos.value
      .filter((t) => t.list_id === listId && t.id != null)
      .map((t) => t.id as number)
    allTodos.value = allTodos.value.filter((t) => t.list_id !== listId)
    removedTodoIds.forEach((id) => removeTodoLabelsFromMap(id))

    allLists.value = allLists.value.filter((l) => l.id !== listId)

    enqueue({ type: 'delete_list', listId })

    // If the deleted list was the current list, switch to another list or create a default
    if (currentList.value?.id === listId) {
      if (allLists.value.length > 0) {
        currentList.value = allLists.value[0]
      } else if (userSession.value?.user.id) {
        const defaultList = await addList({
          user_id: userSession.value.user.id,
          name: 'Default List',
        })
        if (defaultList) {
          currentList.value = defaultList
        }
      } else {
        currentList.value = null
      }
    }

    return true
  } catch (err) {
    console.error('Unknown problem deleting list from db', err)
    return false
  }
}

/**
 * Add a new todo optimistically and queue the server insert.
 */
async function addTodo(todo: Todo): Promise<null | Todo> {
  const tempId = nextTempId()
  const optimistic: Todo = {
    id: tempId,
    user_id: todo.user_id,
    task: todo.task,
    is_complete: todo.is_complete ?? false,
    list_id: todo.list_id,
  }

  allTodos.value.push(optimistic)
  enqueue({
    type: 'add_todo',
    tempId,
    payload:
      todo.list_id === undefined
        ? { user_id: todo.user_id, task: todo.task }
        : { user_id: todo.user_id, task: todo.task, list_id: todo.list_id },
  })

  return optimistic
}

/**
 * Optimistically mark a todo complete/incomplete and queue the update.
 */
async function updateTaskCompletion(todo: Todo, isCompleted: boolean) {
  if (todo.id == null) return
  const target = allTodos.value.find((t) => t.id === todo.id)
  if (target) target.is_complete = isCompleted
  todo.is_complete = isCompleted
  enqueue({ type: 'update_todo_complete', todoId: todo.id, is_complete: isCompleted })
}

/**
 * Remove a todo locally right away and queue the server delete.
 */
async function deleteTodo(todo: Todo) {
  if (todo.id == null) return
  allTodos.value = allTodos.value.filter((t) => t.id !== todo.id)
  removeTodoLabelsFromMap(todo.id)
  enqueue({ type: 'delete_todo', todoId: todo.id })
}

const channel: any = supabase.channel('any')

channel
  .on('postgres_changes', { event: '*', schema: '*' }, (payload: any) => {
    console.log('Change received!', payload)
    requestRefresh()
  })
  .subscribe()

export {
  allTodos,
  fetchTodos,
  addTodo,
  updateTaskCompletion,
  deleteTodo,
  currentList,
  allLists,
  fetchLists,
  addList,
  deleteList,
}
