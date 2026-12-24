import { createRouter, createWebHistory } from 'vue-router'
import ScreenView from '../views/ScreenView.vue'
import ListView from '../views/ListView.vue'

const routes = [
  { path: '/', name: 'screen', component: ScreenView },
  { path: '/screen', redirect: '/' },
  { path: '/list', name: 'list', component: ListView }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior() {
    return { top: 0 }
  }
})

export default router
