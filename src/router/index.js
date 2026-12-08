import { createRouter, createWebHistory } from 'vue-router'
import ScreenView from '../views/ScreenView.vue'
import ListView from '../views/ListView.vue'

const routes = [
  { path: '/', redirect: '/screen' },
  { path: '/screen', name: 'screen', component: ScreenView },
  { path: '/list', name: 'list', component: ListView }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  }
})

export default router
