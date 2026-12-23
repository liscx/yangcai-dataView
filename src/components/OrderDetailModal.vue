<script setup>
import { computed, ref, watch, onUnmounted } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  kind: { type: String, default: 'buyer' },
  name: { type: String, default: '' },
  supplierType: { type: String, default: '' },
  month: { type: String, default: '' }
})
const emit = defineEmits(['close'])

const PAGE_SIZES = [10, 20, 50]
const keyword = ref('')
const zoneFilter = ref('all')
const statusFilter = ref('all')
const page = ref(1)
const pageSize = ref(10)
const expanded = ref(new Set())
const loading = ref(false)
const loadError = ref('')
const orderDetails = ref({ dataEndDate: '', orders: [] })
let detailsPromise = null

const isBuyer = computed(() => props.kind === 'buyer')
const title = computed(() => props.name || (isBuyer.value ? '采购企业订单明细' : '供应商订单明细'))
const counterpartLabel = computed(() => isBuyer.value ? '供应商' : '采购企业')
const scopeHint = computed(() => {
  const parts = []
  if (props.supplierType) parts.push(props.supplierType)
  if (props.month) parts.push(`${props.month} 当月`)
  return parts.join(' · ')
})

function buyerName(order) {
  return (order.buyer || order.department || '').trim()
}

async function ensureDetails() {
  if (orderDetails.value.orders.length) return
  if (!detailsPromise) {
    loading.value = true
    loadError.value = ''
    detailsPromise = import('../data/order-details.json')
      .then(mod => {
        orderDetails.value = mod.default || { dataEndDate: '', orders: [] }
      })
      .catch(err => {
        detailsPromise = null
        loadError.value = '订单明细加载失败'
        console.warn('[order-detail]', err)
      })
      .finally(() => {
        loading.value = false
      })
  }
  await detailsPromise
}

const matchedOrders = computed(() => {
  const target = (props.name || '').trim()
  if (!target) return []
  return (orderDetails.value.orders || []).filter(order => {
    if (props.month && !(order.createdAt || '').startsWith(props.month)) return false
    if (isBuyer.value) return (order.buyer || '').trim() === target
    if (order.supplier !== target) return false
    if (props.supplierType && order.supplierType !== props.supplierType) return false
    return true
  })
})

const zoneOptions = computed(() => {
  const names = [...new Set(matchedOrders.value.map(order => order.zone).filter(Boolean))]
  return names.sort((a, b) => a.localeCompare(b, 'zh-CN'))
})

const statusOptions = computed(() => {
  const names = [...new Set(matchedOrders.value.map(order => order.status).filter(Boolean))]
  return names.sort((a, b) => a.localeCompare(b, 'zh-CN'))
})

const filteredOrders = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  return matchedOrders.value.filter(order => {
    if (zoneFilter.value !== 'all' && order.zone !== zoneFilter.value) return false
    if (statusFilter.value !== 'all' && order.status !== statusFilter.value) return false
    if (!q) return true
    const haystack = [
      order.orderNo,
      order.zone,
      order.buyer,
      order.department,
      order.supplier,
      order.purchaser,
      order.status,
      ...(order.items || []).map(item => item.name)
    ].join(' ').toLowerCase()
    return haystack.includes(q)
  })
})

const summary = computed(() => {
  const rows = filteredOrders.value
  const amount = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0)
  return {
    count: rows.length,
    amount,
    counterpartCount: new Set(rows.map(row => isBuyer.value ? row.supplier : buyerName(row)).filter(Boolean)).size
  }
})

const totalPages = computed(() => Math.max(1, Math.ceil(filteredOrders.value.length / pageSize.value)))

const pagedOrders = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filteredOrders.value.slice(start, start + pageSize.value)
})

const pageRangeText = computed(() => {
  const total = filteredOrders.value.length
  if (!total) return '0 笔'
  const start = (page.value - 1) * pageSize.value + 1
  const end = Math.min(page.value * pageSize.value, total)
  return `${start}-${end} / ${total} 笔`
})

const pageItems = computed(() => {
  const total = totalPages.value
  const current = page.value
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const items = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) items.push('…')
  for (let n = start; n <= end; n++) items.push(n)
  if (end < total - 1) items.push('…')
  items.push(total)
  return items
})

function money(v) {
  return '¥' + Number(v || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

function statusClass(status) {
  const text = status || ''
  if (/取消|关闭|作废/.test(text)) return 'st-cancel'
  if (/完成|收货|妥投|结算/.test(text)) return 'st-done'
  if (/发货|配送|在途/.test(text)) return 'st-ship'
  return 'st-wait'
}

function toggleOrder(orderNo) {
  const next = new Set(expanded.value)
  next.has(orderNo) ? next.delete(orderNo) : next.add(orderNo)
  expanded.value = next
}

function goPage(next) {
  const target = Math.min(totalPages.value, Math.max(1, next))
  if (target === page.value) return
  page.value = target
  expanded.value = new Set()
}

function onKey(e) {
  if (e.key === 'Escape') emit('close')
}

watch([keyword, zoneFilter, statusFilter, pageSize], () => {
  page.value = 1
  expanded.value = new Set()
})

watch(totalPages, total => {
  if (page.value > total) page.value = total
})

watch(() => props.open, async v => {
  if (v) {
    keyword.value = ''
    zoneFilter.value = 'all'
    statusFilter.value = 'all'
    page.value = 1
    pageSize.value = 10
    expanded.value = new Set()
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    window.__ygycTrack?.('view', 'order-detail-modal', '订单明细', props.name)
    await ensureDetails()
  } else {
    document.body.style.overflow = ''
    document.removeEventListener('keydown', onKey)
  }
})

onUnmounted(() => {
  document.body.style.overflow = ''
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="modal-overlay"
      data-track-id="order-detail-modal"
      data-track="订单明细"
      @click.self="emit('close')"
    >
      <div class="modal-card" role="dialog" aria-modal="true" :aria-label="title">
        <div class="modal-head">
          <div>
            <h2>{{ title }}</h2>
            <span class="modal-sub">
              {{ isBuyer ? '采购企业' : '供应商' }}订单明细
              <template v-if="scopeHint"> · {{ scopeHint }}</template>
              · 数据截至 {{ orderDetails.dataEndDate || '—' }}
            </span>
          </div>
          <button class="close-btn" aria-label="关闭" @click="emit('close')">×</button>
        </div>

        <div class="modal-metrics">
          <div class="mini-metric metric-count">
            <span>订单数</span>
            <b>{{ summary.count }}</b>
          </div>
          <div class="mini-metric metric-amount">
            <span>订单金额</span>
            <b>{{ money(summary.amount) }}</b>
          </div>
          <div class="mini-metric metric-party">
            <span>{{ isBuyer ? '合作供应商' : '服务采购企业' }}</span>
            <b>{{ summary.counterpartCount }}</b>
          </div>
        </div>

        <div class="table-toolbar">
          <span class="toolbar-hint">点击订单行可展开商品明细</span>
          <select v-model="zoneFilter" class="filter-select" aria-label="专区名称筛选">
            <option value="all">专区名称：全部</option>
            <option v-for="zone in zoneOptions" :key="zone" :value="zone">{{ zone }}</option>
          </select>
          <select v-model="statusFilter" class="filter-select status-select" aria-label="订单状态筛选">
            <option value="all">订单状态：全部</option>
            <option v-for="status in statusOptions" :key="status" :value="status">{{ status }}</option>
          </select>
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input v-model="keyword" type="text" placeholder="搜索订单号 / 专区 / 商品 / 对方单位" />
          </div>
          <span class="hit-count">{{ filteredOrders.length }} 笔</span>
        </div>

        <div class="modal-table-wrap">
          <table>
            <thead>
              <tr>
                <th class="col-order">订单号</th>
                <th class="col-date">创建时间</th>
                <th>专区</th>
                <th>{{ counterpartLabel }}</th>
                <th class="col-user">采购人</th>
                <th class="col-status">状态</th>
                <th class="num col-amount">金额</th>
              </tr>
            </thead>
            <tbody v-for="(order, idx) in pagedOrders" :key="order.orderNo">
              <tr class="order-row" :class="{ alt: idx % 2 === 1 }" @click="toggleOrder(order.orderNo)">
                <td :title="order.orderNo">
                  <span class="arrow">{{ expanded.has(order.orderNo) ? '▾' : '▸' }}</span>
                  {{ order.orderNo }}
                </td>
                <td>{{ order.createdAt || '—' }}</td>
                <td :title="order.zone">{{ order.zone || '—' }}</td>
                <td :title="isBuyer ? order.supplier : buyerName(order)">
                  {{ (isBuyer ? order.supplier : buyerName(order)) || '—' }}
                </td>
                <td>{{ order.purchaser || '—' }}</td>
                <td>
                  <span class="status-tag" :class="statusClass(order.status)">{{ order.status || '—' }}</span>
                </td>
                <td class="num strong">{{ money(order.amount) }}</td>
              </tr>
              <tr v-if="expanded.has(order.orderNo)" class="item-wrap-row">
                <td colspan="7">
                  <div v-if="order.address" class="address-line">收货地址：{{ order.address }}</div>
                  <table class="item-table">
                    <thead>
                      <tr>
                        <th>商品名称</th>
                        <th>类目</th>
                        <th class="num">数量</th>
                        <th class="num">单价</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(item, idx) in order.items" :key="idx">
                        <td :title="item.name">{{ item.name || '—' }}</td>
                        <td :title="item.category">{{ item.category || '—' }}</td>
                        <td class="num">{{ item.qty }}</td>
                        <td class="num">{{ money(item.price) }}</td>
                      </tr>
                      <tr v-if="!order.items || !order.items.length">
                        <td colspan="4" class="empty-row">暂无商品明细</td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
            <tbody v-if="loading">
              <tr>
                <td colspan="7" class="empty-row">正在加载订单明细…</td>
              </tr>
            </tbody>
            <tbody v-else-if="loadError">
              <tr>
                <td colspan="7" class="empty-row">{{ loadError }}</td>
              </tr>
            </tbody>
            <tbody v-else-if="!filteredOrders.length">
              <tr>
                <td colspan="7" class="empty-row">未找到匹配的订单</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="pager">
          <span class="pager-range">{{ pageRangeText }}</span>
          <div class="pager-controls">
            <button class="pager-btn" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
            <button
              v-for="(item, idx) in pageItems"
              :key="`${item}-${idx}`"
              class="pager-btn"
              :class="{ active: item === page, ellipsis: item === '…' }"
              :disabled="item === '…'"
              @click="item !== '…' && goPage(item)"
            >{{ item }}</button>
            <button class="pager-btn" :disabled="page >= totalPages" @click="goPage(page + 1)">下一页</button>
          </div>
          <label class="pager-size">
            每页
            <select v-model.number="pageSize" aria-label="每页条数">
              <option v-for="size in PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
            </select>
            条
          </label>
        </div>

        <div class="modal-foot">
          <span>点击遮罩或按 Esc 关闭</span>
          <button class="ok-btn" @click="emit('close')">知道了</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  background: rgba(15, 35, 68, 0.52);
  backdrop-filter: blur(4px);
}

.modal-card {
  width: 1280px;
  max-width: calc(100vw - 24px);
  height: 86vh;
  max-height: 86vh;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #f7faff 0%, #ffffff 88px);
  border: 1px solid #d7e3f4;
  border-radius: 16px;
  box-shadow: 0 28px 80px rgba(15, 35, 68, 0.28);
  padding: 0 0 16px;
  color: var(--ink);
  overflow: hidden;
}

.modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 22px 16px;
  background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 52%, #0f766e 100%);
  color: #fff;
}

.modal-head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
}

.modal-sub {
  display: block;
  margin-top: 4px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.82);
}

.close-btn {
  width: 28px;
  height: 28px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.22);
}

.modal-metrics {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin: 14px 22px 12px;
}

.mini-metric {
  border-radius: 10px;
  padding: 10px 12px 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid transparent;
}

.metric-count {
  background: #eff6ff;
  border-color: #dbeafe;
  box-shadow: inset 3px 0 0 #2563eb;
}

.metric-amount {
  background: #f0fdfa;
  border-color: #ccfbf1;
  box-shadow: inset 3px 0 0 #0d9488;
}

.metric-party {
  background: #f5f3ff;
  border-color: #ede9fe;
  box-shadow: inset 3px 0 0 #7c3aed;
}

.mini-metric span {
  font-size: 12px;
  color: var(--muted);
}

.mini-metric b {
  font-size: 19px;
  font-weight: 700;
}

.metric-count b { color: #1d4ed8; }
.metric-amount b { color: #0f766e; }
.metric-party b { color: #6d28d9; }

.table-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 22px 10px;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--muted);
  background: #f4f7fb;
  border: 1px solid #e4ebf5;
  border-radius: 10px;
}

.toolbar-hint {
  flex: 1;
  min-width: 0;
}

.filter-select,
.search-box,
.hit-count,
.pager-size select {
  flex-shrink: 0;
}

.status-select {
  max-width: 150px;
}

.filter-select {
  max-width: 240px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid #d5deea;
  border-radius: 7px;
  background: #fff;
  color: var(--ink);
  font-size: 12px;
  cursor: pointer;
  outline: none;
}

.filter-select:hover,
.filter-select:focus {
  border-color: var(--blue);
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
}

.search-box svg {
  position: absolute;
  left: 8px;
  width: 13px;
  height: 13px;
  color: var(--muted);
  pointer-events: none;
}

.search-box input {
  width: 250px;
  height: 30px;
  padding: 0 8px 0 26px;
  border: 1px solid #d5deea;
  border-radius: 7px;
  background: #fff;
  color: var(--ink);
  font-size: 12px;
  outline: none;
  box-sizing: border-box;
}

.search-box input:focus {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.12);
}

.hit-count {
  white-space: nowrap;
  color: #1d4ed8;
  font-weight: 600;
}

.modal-table-wrap {
  flex: 1;
  min-height: 0;
  margin: 0 22px;
  overflow-x: hidden;
  overflow-y: auto;
  border: 1px solid #e4ebf5;
  border-radius: 10px;
  background: #fff;
}

table {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 12px;
}

th {
  text-align: left;
  color: #3b4d66;
  font-weight: 600;
  padding: 10px 8px;
  border-bottom: 1px solid #dbe5f2;
  position: sticky;
  top: 0;
  background: #eef4fc;
  white-space: nowrap;
  z-index: 2;
}

th.num, td.num {
  text-align: right;
}

td {
  padding: 9px 8px;
  border-bottom: 1px solid #edf1f7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 240px;
}

.col-order { width: 20%; }
.col-date { width: 11%; }
.col-user { width: 9%; }
.col-status { width: 10%; }
.col-amount { width: 12%; }

.order-row {
  cursor: pointer;
}

.order-row.alt td {
  background: #f7faff;
}

.order-row:hover td {
  background: #eaf2ff;
}

.arrow {
  color: var(--blue);
  display: inline-block;
  width: 14px;
}

.strong {
  font-weight: 700;
  color: #1e3a5f;
}

.status-tag {
  display: inline-block;
  max-width: 100%;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
}

.st-wait { background: #fff7ed; color: #c2410c; }
.st-ship { background: #eff6ff; color: #1d4ed8; }
.st-done { background: #ecfdf5; color: #047857; }
.st-cancel { background: #fef2f2; color: #b91c1c; }

.item-wrap-row td {
  background: #f4f8fd;
  white-space: normal;
  max-width: none;
  padding: 10px 12px 12px;
}

.address-line {
  margin-bottom: 8px;
  color: var(--muted);
  font-size: 12px;
}

.item-table th {
  position: static;
  background: transparent;
}

.empty-row {
  text-align: center;
  color: var(--muted);
  padding: 24px 0;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 10px 22px 0;
  font-size: 12px;
  color: var(--muted);
}

.pager-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pager-btn {
  min-width: 28px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid #d5deea;
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font-size: 12px;
  cursor: pointer;
}

.pager-btn:hover:not(:disabled):not(.ellipsis) {
  border-color: var(--blue);
  color: var(--blue);
}

.pager-btn.active {
  background: var(--blue);
  border-color: var(--blue);
  color: #fff;
}

.pager-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.pager-btn.ellipsis {
  border-color: transparent;
  background: transparent;
  opacity: 1;
}

.pager-size {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.pager-size select {
  height: 28px;
  padding: 0 6px;
  border: 1px solid #d5deea;
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
}

.modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 22px 0;
  font-size: 12px;
  color: var(--muted);
}

.ok-btn {
  border: 0;
  border-radius: 7px;
  padding: 8px 18px;
  background: linear-gradient(135deg, #1d4ed8, #2563eb);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.ok-btn:hover {
  opacity: 0.92;
}
</style>
