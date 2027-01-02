<template>
	<div class="w-full">
		<div class="flex items-center justify-center mb-4 relative">
			<div class="logos flex-grow flex justify-center">
				<a href="" class="logo">
					<img src="/logo.svg" alt="Hamster in basket">
				</a>
			</div>
			<!-- Labels menu button -->
			<button
				@click="toggleLabelMenu"
				class="flex-shrink-0 hover:bg-gray-100 rounded-md px-2 py-1 transition duration-200"
				title="Manage Labels"
			>
				<font-awesome-icon :icon="['fas', 'tags']" class="w-4 h-4 text-gray-600" />
			</button>
		</div>
		<h1 class="m-2 font-semibold text-2xl text-center whitespace-pre-wrap break-all w-full overflow-wrap-anywhere">Hamster's Basket 2.0</h1>

		<!-- Offline / pending sync indicator -->
		<div v-if="syncStatus" class="flex justify-center mb-2">
			<button
				type="button"
				@click="retrySync"
				:class="syncStatusClass"
				class="text-xs px-3 py-1 rounded-full transition duration-200"
				title="Tap to sync now"
			>
				{{ syncStatus }}
			</button>
		</div>

		<!-- Label Menu Overlay -->
		<div
			v-if="showLabelMenu"
			class="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center"
			@click.self="showLabelMenu = false"
		>
			<div class="bg-white rounded-lg p-6 max-w-md w-full max-h-[80vh] overflow-y-auto">
				<h2 class="text-xl font-semibold mb-4">Manage Labels</h2>

				<!-- Create new label -->
				<div class="flex gap-2 mb-4">
					<input
						v-model="newLabelName"
						class="rounded w-full p-2 border border-gray-300"
						type="text"
						placeholder="New label name..."
						@keyup.enter="createLabel"
					/>
					<input
						v-model="newLabelColor"
						type="color"
						class="w-10 h-10 rounded border border-gray-300 cursor-pointer"
						title="Label color"
					/>
					<button @click="createLabel" class="btn-black px-3 py-2 rounded">
						Add
					</button>
				</div>

				<!-- Existing labels -->
				<div v-if="allLabels.length > 0" class="space-y-2">
					<div
						v-for="label in allLabels"
						:key="label.id"
						class="flex items-center justify-between p-2 bg-gray-50 rounded-md"
					>
						<div class="flex items-center gap-2">
							<span
								:style="{ backgroundColor: label.color || '#3B82F6' }"
								class="w-4 h-4 rounded-full"
							></span>
							<span class="text-sm font-medium">{{ label.name }}</span>
						</div>
						<button
							@click="removeLabel(label)"
							class="text-red-500 hover:text-red-700 p-1"
							title="Delete label"
						>
							<font-awesome-icon :icon="['fas', 'trash']" class="w-4 h-4" />
						</button>
					</div>
				</div>
				<p v-else class="text-sm text-gray-400 text-center py-4">
					No labels created yet. Add one above.
				</p>

				<button
					@click="showLabelMenu = false"
					class="mt-4 w-full py-2 bg-gray-200 hover:bg-gray-300 rounded-md text-sm font-medium transition duration-200"
				>
					Close
				</button>
			</div>
		</div>

		<nav v-if="allLists.length > 0" class="flex items-center justify-center space-x-2 text-sm text-gray-600 mb-2">
			<div class="relative">
				<button 
					@click="toggleListDropdown" 
					class="flex items-center space-x-1 hover:bg-gray-100 rounded-md px-2 py-1 transition duration-200"
				>
					<span>Lists</span>
					<font-awesome-icon :icon="['fas', 'chevron-right']" class="w-3 h-3" />
					<span class="font-semibold">{{ currentList?.name }}</span>
					<font-awesome-icon 
						:icon="['fas', 'caret-down']" 
						class="w-3 h-3 ml-1 text-gray-500" 
					/>
				</button>
				
				<!-- List Dropdown -->
				<div 
					v-if="listDropdownOpen" 
					class="absolute left-0 mt-2 w-56 origin-top-left bg-white divide-y divide-gray-100 rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50"
				>
					<div class="py-1">
						<button 
							v-for="list in allLists" 
							:key="list.id"
							@click="selectList(list); listDropdownOpen = false"
							:class="{
								'bg-blue-500 text-white': currentList?.id === list.id,
								'hover:bg-gray-100': currentList?.id !== list.id
							}"
							class="
								text-left 
								w-full 
								px-4 
								py-2 
								text-sm 
								transition 
								duration-200 
								flex 
								items-center 
								justify-between
							"
						>
							<span>{{ list.name }}</span>
							<font-awesome-icon 
								v-if="currentList?.id === list.id" 
								:icon="['fas', 'check']" 
								class="w-4 h-4" 
							/>
						</button>
						<div class="border-t border-gray-200 py-1">
							<button 
								@click="createListPrompt(); listDropdownOpen = false" 
								class="
									text-gray-900 
									group 
									flex 
									rounded-md 
									items-center 
									w-full 
									px-4 
									py-2 
									text-sm 
									hover:bg-gray-100
								"
							>
								<font-awesome-icon 
									:icon="['fas', 'plus']" 
									class="mr-2 h-5 w-5 text-gray-500"
								/>
								Create New List
							</button>
							<button 
								v-if="currentList && currentList.name !== 'Default List'"
								@click="deleteCurrentList(); listDropdownOpen = false"
								class="
									text-red-600 
									group 
									flex 
									rounded-md 
									items-center 
									w-full 
									px-4 
									py-2 
									text-sm 
									hover:bg-gray-100
								"
							>
								<font-awesome-icon 
									:icon="['fas', 'trash']" 
									class="mr-2 h-5 w-5 text-red-500"
								/>
								Delete Current List
							</button>
						</div>
					</div>
				</div>
			</div>
			<!-- Flyout Menu -->
			<div 
				v-if="sideMenuOpen" 
				class="absolute left-0 mt-2 w-56 origin-top-left bg-white divide-y divide-gray-100 rounded-md shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none z-50"
			>
				<div class="py-1">
					<button 
						@click="createListPrompt(); sideMenuOpen = false" 
						class="text-gray-900 group flex rounded-md items-center w-full px-4 py-2 text-sm hover:bg-gray-100"
					>
						<font-awesome-icon 
							:icon="['fas', 'plus']" 
							class="mr-2 h-5 w-5 text-gray-500"
						/>
						Create New List
					</button>
					<button 
						@click="toggleListSelection"
						class="text-gray-900 group flex rounded-md items-center w-full px-4 py-2 text-sm hover:bg-gray-100"
					>
						<font-awesome-icon 
							:icon="['fas', 'list']" 
							class="mr-2 h-5 w-5 text-gray-500"
						/>
						Select List
					</button>
					<button 
						@click="deleteCurrentList(); sideMenuOpen = false"
						class="text-red-600 group flex rounded-md items-center w-full px-4 py-2 text-sm hover:bg-gray-100"
					>
						<font-awesome-icon 
							:icon="['fas', 'trash']" 
							class="mr-2 h-5 w-5 text-red-500"
						/>
						Delete Current List
					</button>
				</div>
			</div>
		</nav>

		<!-- List Selection Overlay -->
		<div 
			v-if="showListSelection" 
			class="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center"
			@click.self="showListSelection = false"
		>
			<div class="bg-white rounded-lg p-6 max-w-md w-full max-h-[80vh] overflow-y-auto">
				<h2 class="text-xl font-semibold mb-4">Select a List</h2>
				<div class="space-y-2">
					<button 
						v-for="list in allLists" 
						:key="list.id"
						@click="selectList(list); showListSelection = false"
						:class="{
							'bg-blue-500 text-white': currentList?.id === list.id,
							'bg-gray-200 hover:bg-gray-300': currentList?.id !== list.id
						}"
						class="w-full text-left px-4 py-2 rounded-md transition duration-200"
					>
						{{ list.name }}
					</button>
				</div>
			</div>
		</div>

		<div class="bg-white shadow overflow-visible rounded-md py-2">
			<ul v-if="currentList">
				<Todo v-for="(todo, index) in filteredTodos" :key="index" :todo="todo" />
			</ul>
			<p v-else class="text-center text-gray-500">
				Create a list to get started!
			</p>
		</div>
		<div class="flex gap-2 my-4">
			<input
				ref="taskInput"
				v-model="task"
				@focus="keepTaskInputVisible"
				class="
					rounded 
					w-full 
					p-2 
					whitespace-pre-wrap 
					break-all 
					overflow-wrap-anywhere
				"
				type="text"
				placeholder="What do you need to do?"
				@keyup.enter="insertTask"
			/>
			<button @click="insertTask" class="btn-black">
				Add
			</button>
		</div>
	</div>
</template>

<script lang="ts">
/* eslint-disable @typescript-eslint/camelcase */
import { defineComponent, ref, onMounted, onBeforeUnmount, nextTick, computed } from 'vue'
import Todo from '@/components/Todo.vue'
import { supabase } from '@/lib/supabase'
import { allTodos, allLists, addTodo, addList, currentList, deleteList } from '@/vuetils/useTodo'
import { allLabels, addLabel, deleteLabel } from '@/vuetils/useLabels'
import { userSession } from '@/vuetils/useAuth'
import { syncNow } from '@/vuetils/useSync'
import { isOnline, isReachable, pendingCount, syncing } from '@/lib/offline'

// Ensure existing todos are migrated to the default list
async function migrateExistingTodos(defaultListId: number) {
  if (!isOnline.value || pendingCount.value > 0) return
  try {
    const existingTodos = await supabase.from('todos').select('*').is('list_id', null)

    if (existingTodos.data && existingTodos.data.length > 0) {
      const updatePromises = existingTodos.data.map(todo =>
        supabase.from('todos').update({ list_id: defaultListId }).eq('id', todo.id)
      )

      await Promise.all(updatePromises)
    }
  } catch (err) {
    console.error('Failed to migrate todos to default list', err)
  }
}

export default defineComponent({
	name: 'TodoList',
	components: {
		Todo,
	},

	async setup() {
		const task = ref('')
		const listName = ref('')
		const taskInput = ref<HTMLInputElement | null>(null)

		function scrollTaskInputIntoView() {
			const input = taskInput.value
			if (!input) return
			// Keep the input and the most recent entries visible above the on-screen keyboard.
			input.scrollIntoView({ block: 'end', inline: 'nearest' })
		}

		function keepTaskInputVisible() {
			nextTick(() => {
				scrollTaskInputIntoView()
				// The WebView resizes after the keyboard animation; scroll again once it settled.
				window.setTimeout(scrollTaskInputIntoView, 150)
			})
		}

		function onViewportResize() {
			if (document.activeElement === taskInput.value) scrollTaskInputIntoView()
		}

		onMounted(async () => {
			// Flush any queued offline changes, then refresh from the server.
			// Cached data is already on screen from initSync().
			await syncNow()

			// Migrate existing todos to the default list if needed
			if (currentList.value && currentList.value.id && currentList.value.name === 'Default List') {
				await migrateExistingTodos(currentList.value.id)
			}
		})

		async function createList() {
			if (!listName.value.trim()) {
				alert('Please provide a list name')
				return
			}

			if (userSession?.value === null) {
				alert('Please log in again')
				return
			}

			const newList = await addList({ 
				user_id: userSession.value.user.id, 
				name: listName.value 
			})

			if (newList) {
				listName.value = ''
			}
		}

		function selectList(list: TodoList) {
			currentList.value = list
		}

		/**
		 * Wrapper function adding a new todo for additional client-side error handling.
		 */
		async function insertTask() {
			// Guard for short task descriptions which will fail db policy.
			if (!task.value.trim()) {
				alert('Please enter a task')
				return
			}
			// Type check to ensure user is still logged in.
			if (userSession?.value === null) {
				alert('Please log in again')
				return
			}
			try {
				// Try and write the data to the database.
				const todo = await addTodo({ 
				  user_id: userSession.value.user.id, 
				  task: task.value, 
				  list_id: currentList.value?.id ?? undefined 
				})

				// addTodo has already added the todo optimistically.
				if (!todo) {
					return
				}

				// Reset input field.
				task.value = ''
				keepTaskInputVisible()
			} catch (err) {
				console.error('Unknown error when adding todo', err)
			}
		}

		const filteredTodos = computed(() => 
			allTodos.value.filter(todo => todo.list_id === currentList.value?.id)
		)

		async function confirmDeleteList(list: TodoList) {
			const confirmDelete = confirm(`Are you sure you want to delete the list "${list.name}"? All todos in this list will be permanently deleted.`)
			
			if (confirmDelete) {
				await deleteList(list)
			}
		}

		const sideMenuOpen = ref(false)
		const showListSelection = ref(false)
		const listDropdownOpen = ref(false)
		const tabContainer = ref<HTMLDivElement | null>(null)
		const tabScrollPosition = ref(0)
		const tabNavContainer = ref<HTMLDivElement | null>(null)
		const visibleLists = computed(() => {
			// If refs are not ready, return all lists
			if (!tabContainer.value || !tabNavContainer.value) return allLists.value

			const containerWidth = tabContainer.value.clientWidth
			const visibleListsArray = []

			// If no lists, return empty array
			if (allLists.value.length === 0) return []

			// Fallback to all lists if container width is very small
			if (containerWidth < 100) return allLists.value

			for (const list of allLists.value) {
				visibleListsArray.push(list)
				// Optional: Add a break condition if needed
				if (visibleListsArray.length >= 5) break
			}

			return visibleListsArray
		})

		const isMaxScrollReached = computed(() => {
			if (!tabContainer.value) return true
			return tabScrollPosition.value >= tabContainer.value.scrollWidth - tabContainer.value.clientWidth
		})

		function scrollTabs(direction: 'left' | 'right') {
			if (!tabContainer.value) return

			const scrollAmount = tabContainer.value.clientWidth / 2
			tabScrollPosition.value = direction === 'left' 
				? Math.max(0, tabScrollPosition.value - scrollAmount)
				: Math.min(
					tabContainer.value.scrollWidth - tabContainer.value.clientWidth, 
					tabScrollPosition.value + scrollAmount
				)
		}

		function toggleSideMenu() {
			sideMenuOpen.value = !sideMenuOpen.value
		}

		function toggleListSelection() {
			showListSelection.value = !showListSelection.value
			sideMenuOpen.value = false
		}

		function toggleListDropdown() {
			listDropdownOpen.value = !listDropdownOpen.value
		}

		// Click outside handler for side menu and list dropdown
		onMounted(() => {
			const handleClickOutside = (event: MouseEvent) => {
				const menuButton = event.target as HTMLElement
				const sideMenu = document.querySelector('.absolute.left-0.mt-2')
				const listDropdown = document.querySelector('.absolute.left-0.mt-2 + div')
				
				if (sideMenu && !sideMenu.contains(menuButton) && !menuButton.closest('button')) {
					sideMenuOpen.value = false
				}

				if (listDropdown && !listDropdown.contains(menuButton) && !menuButton.closest('button[data-list-dropdown]')) {
					listDropdownOpen.value = false
				}
			}

			document.addEventListener('click', handleClickOutside)

			return () => {
				document.removeEventListener('click', handleClickOutside)
			}
		})

		function deleteCurrentList() {
			if (currentList.value && currentList.value.name !== 'Default List') {
				confirmDeleteList(currentList.value)
			} else {
				alert('Cannot delete the default list')
			}
		}

		// --- Label management ---
		const showLabelMenu = ref(false)
		const newLabelName = ref('')
		const newLabelColor = ref('#3B82F6')

		function toggleLabelMenu() {
			showLabelMenu.value = !showLabelMenu.value
		}

		async function createLabel() {
			if (!newLabelName.value.trim()) {
				alert('Please enter a label name')
				return
			}
			if (!userSession?.value) {
				alert('Please log in again')
				return
			}
			await addLabel({
				user_id: userSession.value.user.id,
				name: newLabelName.value.trim(),
				color: newLabelColor.value,
			})
			newLabelName.value = ''
			newLabelColor.value = '#3B82F6'
		}

		async function removeLabel(label: Label) {
			if (confirm(`Delete label "${label.name}"? It will be removed from all todos.`)) {
				await deleteLabel(label)
			}
		}

		function createListPrompt() {
			const newListName = prompt('Enter a name for the new list:')
			if (newListName) {
				listName.value = newListName
				createList()
			}
		}

		const syncStatus = computed(() => {
			const pending = pendingCount.value
			const offline = !isOnline.value || !isReachable.value
			if (syncing.value) return 'Syncing…'
			if (pending > 0 && offline) {
				return `Offline · ${pending} change${pending === 1 ? '' : 's'} waiting to sync`
			}
			if (pending > 0) {
				return `${pending} change${pending === 1 ? '' : 's'} pending — tap to retry`
			}
			if (offline) return 'Offline — showing saved data'
			return ''
		})

		const syncStatusClass = computed(() => {
			const pending = pendingCount.value
			const offline = !isOnline.value || !isReachable.value
			if (syncing.value) return 'bg-gray-200 text-gray-600'
			if (offline || pending > 0) return 'bg-amber-100 text-amber-800'
			return 'bg-gray-100 text-gray-500'
		})

		function retrySync() {
			void syncNow()
		}

		onMounted(() => {
			window.addEventListener('resize', onViewportResize)
			window.visualViewport?.addEventListener('resize', onViewportResize)
		})

		onBeforeUnmount(() => {
			window.removeEventListener('resize', onViewportResize)
			window.visualViewport?.removeEventListener('resize', onViewportResize)
		})

		return {
			task,
			taskInput,
			keepTaskInputVisible,
			listName,
			syncStatus,
			syncStatusClass,
			retrySync,
			allTodos,
			filteredTodos,
			allLists,
			currentList,
			insertTask,
			createList,
			createListPrompt,
			selectList,
			confirmDeleteList,
			userSession,
			sideMenuOpen,
			toggleSideMenu,
			deleteCurrentList,
			showListSelection,
			toggleListSelection,
			tabContainer,
			tabNavContainer,
			tabScrollPosition,
			scrollTabs,
			isMaxScrollReached,
			visibleLists,
			listDropdownOpen,
			toggleListDropdown,
			// Labels
			showLabelMenu,
			toggleLabelMenu,
			newLabelName,
			newLabelColor,
			createLabel,
			removeLabel,
			allLabels,
		}
	},
})
</script>
