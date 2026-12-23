<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import DASHBOARD from '../data/dashboard.json'
import OrderDetailModal from '../components/OrderDetailModal.vue'

const router = useRouter()
const sections = DASHBOARD.reportSections || []
const copiedKey = ref('')
const loaded = ref(false)
const orderDrill = ref(null)

function openSupplierDrill(name) {
  if (!name) return
  orderDrill.value = {
    kind: 'supplier',
    name,
    month: supplierTop10.month || ''
  }
}
const openMap = ref(sections.map(() => true))

// 顶部标签页：专区销售明细（现有报表）+ 供应商统计（本月 Top10）
const activeTab = ref('detail')

// 本月供应商 Top10（gys_count.py 口径，由 process_data.py 生成）
const supplierTop10 = DASHBOARD.supplierTop10 || {}
const monthLabel = (supplierTop10.month || '').replace('-', '年') + '月'
const top10Tabs = [
  {
    key: 'top10Buyer',
    title: `${monthLabel}供应商服务采购人数量统计 Top10`,
    headers: [
      { title: '供应商', key: '供应商', align: 'start' },
      { title: '服务采购人数', key: '服务采购人数', align: 'end' },
      { title: '订单总额（元）', key: '订单总额', align: 'end' },
      { title: '订单数量', key: '订单数量', align: 'end' }
    ]
  },
  {
    key: 'top10Amount',
    title: `${monthLabel}供应商总销售额统计 Top10`,
    headers: [
      { title: '供应商', key: '供应商', align: 'start' },
      { title: '订单总额（元）', key: '订单总额', align: 'end' },
      { title: '订单数量', key: '订单数量', align: 'end' }
    ]
  },
  {
    key: 'top10Order',
    title: `${monthLabel}供应商总销售订单统计 Top10`,
    headers: [
      { title: '供应商', key: '供应商', align: 'start' },
      { title: '订单数量', key: '订单数量', align: 'end' },
      { title: '订单总额（元）', key: '订单总额', align: 'end' }
    ]
  }
]

function top10Value(item, key) {
  const v = item[key]
  if (key === '订单总额') return Number(v).toFixed(2)
  return String(v)
}

function toggleBlock(idx) {
  openMap.value[idx] = !openMap.value[idx]
}

function fmtInt(n) {
  return Number(n || 0).toLocaleString('zh-CN')
}

function fmtMoney(n) {
  return '¥' + Number(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })
}

function itemProps({ item }) {
  return item.isTotal ? { class: 'total-row' } : {}
}

function tableItems(group) {
  if (!group) return []
  const rows = (group.rows || []).map(r => ({
    name: r.name,
    orders: r.orders,
    amount: r.amount,
    isTotal: false
  }))
  if (group.total) {
    rows.push({
      name: '合计',
      orders: group.total.orders,
      amount: group.total.amount,
      isTotal: true
    })
  }
  return rows
}

// 复刻源 xlsx 的样式（内联样式，Excel 从 HTML 剪贴板粘贴时识别）
const XL_STYLE = {
  title: 'font-family:SimSun,宋体;font-size:12pt;font-weight:bold;text-align:center;vertical-align:middle;',
  head: 'font-family:SimSun,宋体;font-size:10pt;font-weight:bold;text-align:center;vertical-align:middle;background-color:#FFF9C4;border:0.5px solid #C8D1DE;',
  data: 'font-family:SimSun,宋体;font-size:10pt;text-align:right;vertical-align:middle;background-color:#FFFFFF;border:0.5px solid #C8D1DE;',
  total: 'font-family:SimSun,宋体;font-size:11pt;font-weight:bold;color:#FF0000;text-align:right;vertical-align:middle;background-color:#FFFFFF;border:0.5px solid #C8D1DE;',
  money: "mso-number-format:'\\#\\,\\##0\\.00';"
}

function escHtml(s) {
  return String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
}

function buildClipboardHtml(section, group) {
  const items = tableItems(group)
  let html = '<table style="border-collapse:collapse;">'
  html += `<tr><td colspan="3" style="${XL_STYLE.title}">${escHtml(section.title)}</td></tr>`
  html += '<tr>'
  ;[group.dimHeader, '订单数', '销售金额（元）'].forEach(h => {
    html += `<td style="${XL_STYLE.head}">${escHtml(h)}</td>`
  })
  html += '</tr>'
  items.forEach(r => {
    const sty = r.isTotal ? XL_STYLE.total : XL_STYLE.data
    html += `<tr>`
    html += `<td style="${sty}">${escHtml(r.name)}</td>`
    html += `<td style="${sty}">${r.orders}</td>`
    html += `<td style="${sty}${XL_STYLE.money}">${r.amount}</td>`
    html += `</tr>`
  })
  html += '</table>'
  return html
}

function legacyHtmlCopy(html) {
  const div = document.createElement('div')
  div.contentEditable = 'true'
  div.style.position = 'fixed'
  div.style.left = '-9999px'
  div.style.top = '0'
  div.innerHTML = html
  document.body.appendChild(div)
  const range = document.createRange()
  range.selectNodeContents(div)
  const sel = window.getSelection()
  sel.removeAllRanges()
  sel.addRange(range)
  let ok = false
  try { ok = document.execCommand('copy') } catch (e) { ok = false }
  sel.removeAllRanges()
  document.body.removeChild(div)
  return ok
}

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try { document.execCommand('copy'); done() } catch (e) { /* 剪贴板不可用则静默 */ }
  document.body.removeChild(ta)
}

async function copyTable(sectionIdx, groupKey) {
  const section = sections[sectionIdx]
  const group = section?.groups.find(g => g.key === groupKey)
  if (!group) return
  const items = tableItems(group)
  // 纯文本兜底（粘到记事本等）
  const lines = [[group.dimHeader, '订单数', '销售金额（元）'].join('\t')]
  items.forEach(r => {
    lines.push([r.name, r.orders, Number(r.amount).toFixed(2)].join('\t'))
  })
  const text = section.title + '\n' + lines.join('\n')
  // 带格式的 HTML（Excel 粘贴时优先读它）
  const html = buildClipboardHtml(section, group)
  const key = sectionIdx + '-' + groupKey
  const done = () => {
    copiedKey.value = key
    setTimeout(() => { if (copiedKey.value === key) copiedKey.value = '' }, 1800)
  }

  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' })
      })
      await navigator.clipboard.write([item])
      done()
      return
    } catch (e) { /* 降级到 execCommand */ }
  }
  if (legacyHtmlCopy(html)) done()
  else fallbackCopy(text, done)
}

function buildTop10Html(tab) {
  const rows = supplierTop10[tab.key] || []
  let html = '<table style="border-collapse:collapse;">'
  html += `<tr><td colspan="${tab.headers.length}" style="${XL_STYLE.title}">${escHtml(tab.title)}</td></tr>`
  html += '<tr>'
  tab.headers.forEach(h => { html += `<td style="${XL_STYLE.head}">${escHtml(h.title)}</td>` })
  html += '</tr>'
  rows.forEach(r => {
    html += '<tr>'
    tab.headers.forEach((h, i) => {
      const isMoney = h.key === '订单总额'
      const sty = XL_STYLE.data + (isMoney ? XL_STYLE.money : '')
      html += `<td style="${sty}">${escHtml(top10Value(r, h.key))}</td>`
    })
    html += '</tr>'
  })
  html += '</table>'
  return html
}

async function copyTop10(tab) {
  const rows = supplierTop10[tab.key] || []
  const lines = [tab.headers.map(h => h.title).join('\t')]
  rows.forEach(r => lines.push(tab.headers.map(h => top10Value(r, h.key)).join('\t')))
  const text = tab.title + '\n' + lines.join('\n')
  const html = buildTop10Html(tab)
  const key = 'top10-' + tab.key
  const done = () => {
    copiedKey.value = key
    setTimeout(() => { if (copiedKey.value === key) copiedKey.value = '' }, 1800)
  }
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' })
      })
      await navigator.clipboard.write([item])
      done()
      return
    } catch (e) { /* 降级 */ }
  }
  if (legacyHtmlCopy(html)) done()
  else fallbackCopy(text, done)
}

function goScreen() {
  // 一次性令牌：让 ScreenView 本次挂载免密；直接访问 /screen 仍要密码
  sessionStorage.setItem('screenFromList', '1')
  router.push('/screen')
}

const supplierHeaders = [
  { title: '供应商类型', key: 'name', align: 'start', sortable: false },
  { title: '订单数', key: 'orders', align: 'end', sortable: false },
  { title: '销售金额（元）', key: 'amount', align: 'end', sortable: false }
]

const zoneHeaders = [
  { title: '专区', key: 'name', align: 'start', sortable: false },
  { title: '订单数', key: 'orders', align: 'end', sortable: false },
  { title: '销售金额（元）', key: 'amount', align: 'end', sortable: false }
]

onMounted(() => {
  requestAnimationFrame(() => { loaded.value = true })
})
</script>

<template>
  <div class="list-page" :class="{ loaded }">
    <header class="list-header">
      <div class="head-left">
        <div class="head-mark"><span></span><span></span><span></span></div>
        <div>
          <h1>专区销售明细</h1>
          <p class="subtitle">阳光优采 · 周度统计报表</p>
        </div>
      </div>
      <div class="head-right">
        <span class="source-tag">数据源 {{ DASHBOARD.source }} · 截至 {{ DASHBOARD.dataEndDate }}</span>
        <button class="back-btn" @click="goScreen">
          <span class="back-arrow">‹</span> 返回大屏
        </button>
      </div>
    </header>

    <!-- 标签页：专区销售明细 + 统计概览（空白待补） -->
    <v-tabs v-model="activeTab" class="list-tabs" color="primary" density="compact" align-tabs="start">
      <v-tab value="detail">
        <span class="mdi mdi-table-large"></span> 专区销售明细
      </v-tab>
      <v-tab value="stats">
        <span class="mdi mdi-chart-box-outline"></span> 统计概览
      </v-tab>
    </v-tabs>

    <v-window v-model="activeTab">
      <v-window-item value="detail">
        <div class="report">
          <section v-for="(section, idx) in sections" :key="section.title" class="report-block">
        <div class="block-head" @click="toggleBlock(idx)">
          <span class="block-bar"></span>
          <h2>{{ section.title }}</h2>
          <span class="block-toggle mdi" :class="openMap[idx] ? 'mdi-chevron-up' : 'mdi-chevron-down'"></span>
        </div>

        <div class="table-grid" v-show="openMap[idx]">
          <div v-for="group in section.groups" :key="group.key" class="panel-card">
            <div class="card-head">
              <div class="card-title">
                <span class="card-icon mdi" :class="group.key === 'supplier' ? 'mdi-view-list-outline' : 'mdi-grid-outline'"></span>
                <h3>{{ group.label }}</h3>
                <span class="card-note">{{ group.dimHeader }}</span>
              </div>
              <button
                class="copy-btn"
                :class="{ copied: copiedKey === idx + '-' + group.key }"
                @click="copyTable(idx, group.key)"
              >
                <span class="mdi" :class="copiedKey === idx + '-' + group.key ? 'mdi-check' : 'mdi-content-copy'"></span>
                {{ copiedKey === idx + '-' + group.key ? '已复制' : '复制' }}
              </button>
            </div>
            <v-data-table
              :headers="group.key === 'supplier' ? supplierHeaders : zoneHeaders"
              :items="tableItems(group)"
              :item-props="itemProps"
              item-value="name"
              density="compact"
              class="report-table"
              :height="group.key === 'zone' ? 360 : undefined"
              items-per-page="-1"
              hide-default-footer
            >
              <template #[`item.name`]="{ item }">
                <span :class="{ 'total-label': item.isTotal }">{{ item.name }}</span>
              </template>
              <template #[`item.orders`]="{ item }">
                <span class="num" :class="{ 'total-num': item.isTotal }">{{ fmtInt(item.orders) }}</span>
              </template>
              <template #[`item.amount`]="{ item }">
                <span class="num money" :class="{ 'total-num': item.isTotal }">{{ fmtMoney(item.amount) }}</span>
              </template>
            </v-data-table>
          </div>
        </div>
          </section>
        </div>
      </v-window-item>

      <!-- 供应商统计：本月 Top10 三张表 -->
      <v-window-item value="stats">
        <div class="stats-panel">
          <div class="top10-grid">
            <div v-for="tab in top10Tabs" :key="tab.key" class="panel-card top10-card">
              <div class="card-head">
                <div class="card-title">
                  <span class="card-icon mdi mdi-trophy-outline"></span>
                  <h3>{{ tab.title }}</h3>
                </div>
                <button
                  class="copy-btn"
                  :class="{ copied: copiedKey === 'top10-' + tab.key }"
                  @click="copyTop10(tab)"
                >
                  <span class="mdi" :class="copiedKey === 'top10-' + tab.key ? 'mdi-check' : 'mdi-content-copy'"></span>
                  {{ copiedKey === 'top10-' + tab.key ? '已复制' : '复制' }}
                </button>
              </div>
              <v-data-table
                :headers="tab.headers"
                :items="supplierTop10[tab.key] || []"
                item-value="供应商"
                density="compact"
                class="report-table"
                height="470"
                items-per-page="-1"
                hide-default-footer
              >
                <template #[`item.供应商`]="{ item }">
                  <button
                    class="drill-link"
                    type="button"
                    :title="`查看 ${item['供应商']} 的当月订单`"
                    @click="openSupplierDrill(item['供应商'])"
                  >{{ item['供应商'] }}</button>
                </template>
                <template #[`item.服务采购人数`]="{ item }">
                  <span class="num">{{ fmtInt(item['服务采购人数']) }}</span>
                </template>
                <template #[`item.订单数量`]="{ item }">
                  <span class="num">{{ fmtInt(item['订单数量']) }}</span>
                </template>
                <template #[`item.订单总额`]="{ item }">
                  <span class="num money">{{ fmtMoney(item['订单总额']) }}</span>
                </template>
              </v-data-table>
            </div>
          </div>
        </div>
      </v-window-item>
    </v-window>

    <footer class="list-footer">阳光优采经营驾驶舱 · 数据统计报表</footer>
    <OrderDetailModal
      :open="!!orderDrill"
      :kind="orderDrill?.kind || 'supplier'"
      :name="orderDrill?.name || ''"
      :month="orderDrill?.month || ''"
      @close="orderDrill = null"
    />
  </div>
</template>

<style scoped>
.list-page {
  width: 100%;
  max-width: 1800px;
  box-sizing: border-box;
  margin: 0 auto;
  padding: 30px 36px 44px;
  transform: translateY(6px);
  transition: transform 0.4s ease;
}
.list-page.loaded { transform: none; }

.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 24px;
  padding-bottom: 20px;
  border-bottom: 1px solid #dbe4f0;
}
.head-left { display: flex; align-items: center; gap: 16px; }
.head-mark { display: flex; gap: 3px; align-items: flex-end; height: 40px; }
.head-mark span { width: 5px; border-radius: 3px; background: #2563eb; }
.head-mark span:nth-child(1) { height: 22px; opacity: 0.55; }
.head-mark span:nth-child(2) { height: 34px; opacity: 0.8; }
.head-mark span:nth-child(3) { height: 40px; background: #0d9488; }
.list-header h1 { margin: 0; font-size: 25px; font-weight: 700; color: #16233b; letter-spacing: 1px; }
.subtitle { margin: 3px 0 0; font-size: 12px; color: #7c8a9e; letter-spacing: 0.5px; }
.head-right { display: flex; align-items: center; gap: 16px; }
.source-tag { font-size: 11px; color: #7c8a9e; background: #eef2f7; padding: 6px 12px; border-radius: 6px; font-family: var(--font-mono, monospace); }
.back-btn {
  border: 1px solid #d7e0ec;
  background: #fff;
  color: #2563eb;
  border-radius: 8px;
  padding: 9px 16px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}
.back-btn:hover { background: #2563eb; color: #fff; border-color: #2563eb; }
.back-arrow { font-size: 18px; line-height: 0; vertical-align: -2px; margin-right: 2px; }

/* 顶部标签页 */
.list-tabs { margin-top: 18px; border-bottom: 1px solid #dbe4f0; }
.list-tabs :deep(.v-tab) {
  min-width: 170px;
  padding: 0 28px;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.3px;
  text-transform: none;
}
.list-tabs :deep(.v-tab .mdi) { margin-right: 8px; font-size: 18px; }

/* 两个 tab 内容区共用同一套面板背景 */
.stats-panel,
.report {
  margin-top: 24px;
  background: #f7faff;
  border: 1px solid #e4eaf2;
  border-radius: 12px;
  box-shadow: 0 2px 14px rgba(26, 35, 50, 0.04);
  padding: 18px 20px;
}
.stats-panel { min-height: 420px; padding-bottom: 20px; }
.drill-link {
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: left;
}
.drill-link:hover { color: #2563eb; }
.top10-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: start; }
.top10-card { padding: 16px 16px 8px; }
.top10-card .card-head { align-items: flex-start; }
.top10-card .card-title { min-width: 0; }
.top10-card .card-title h3 {
  font-size: 13px;
  line-height: 1.4;
  white-space: normal;
}
.top10-card :deep(.report-table td:first-child) {
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.report-block { margin-bottom: 28px; }
.report-block:last-child { margin-bottom: 16px; }
/* 外层加底色后，区块标题改用白底以形成层次 */
.report .block-head { background: #fff; }
.block-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
  padding: 8px 12px 8px 10px;
  background: #f7faff;
  border: 1px solid #e4eaf2;
  border-radius: 8px;
  cursor: pointer;
  user-select: none;
  transition: background 0.2s;
}
.block-head:hover { background: #eef4ff; }
.block-bar { width: 4px; height: 20px; border-radius: 2px; background: linear-gradient(180deg, #2563eb, #0d9488); }
.block-head h2 { margin: 0; font-size: 17px; font-weight: 700; color: #16233b; flex: 1; }
.block-toggle { font-size: 20px; color: #7c8a9e; }

.table-grid { display: grid; grid-template-columns: minmax(320px, 1fr) minmax(0, 2fr); gap: 18px; align-items: start; }
.panel-card {
  background: #fff;
  border: 1px solid #e4eaf2;
  border-radius: 12px;
  box-shadow: 0 2px 14px rgba(26, 35, 50, 0.04);
  padding: 18px 20px 10px;
  min-width: 0;
  overflow: hidden;
}
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; }
.card-title { display: flex; align-items: center; gap: 9px; }
.card-icon { font-size: 18px; color: #2563eb; }
.card-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #16233b; }
.card-note { font-size: 11px; color: #a0adbd; }
.copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 1px solid #d7e0ec;
  background: #fff;
  color: #64748b;
  border-radius: 7px;
  padding: 5px 11px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}
.copy-btn:hover { border-color: #2563eb; color: #2563eb; background: #f5f9ff; }
.copy-btn.copied { border-color: #0d9488; color: #0d9488; background: #f0fdfa; }

.report-table { background: transparent; }
.report-table :deep(table) { width: 100%; }
.report-table :deep(th) {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  background: #f5f8fc;
  border-bottom: 1px solid #dbe4f0 !important;
  white-space: nowrap;
  height: 38px;
  padding-left: 12px;
  padding-right: 12px;
}
.report-table :deep(td) {
  font-size: 13px;
  color: #263149;
  border-bottom: 1px solid #eef2f7 !important;
  height: 40px;
  padding-left: 12px;
  padding-right: 12px;
}
/* 最后一列与表体右边缘留出间距 */
.report-table :deep(th:last-child),
.report-table :deep(td:last-child) { padding-right: 16px; }
.report-table :deep(tbody tr:hover) { background: #f9fbfe !important; }
.report-table :deep(.total-row) { background: #eff5ff !important; }
.report-table :deep(.total-row td) { border-top: 1px solid #c7d8f5 !important; }
.total-label { font-weight: 700; color: #1d4ed8; }
.num { font-variant-numeric: tabular-nums; }
.money { font-weight: 600; color: #263149; }
.total-num { font-weight: 700; color: #1d4ed8; }

.list-footer { margin-top: 20px; text-align: center; font-size: 11px; color: #a8b4c4; }

@media (max-width: 1500px) {
  .top10-grid { grid-template-columns: 1fr; }
}
@media (max-width: 1100px) {
  .table-grid { grid-template-columns: 1fr; }
}
</style>
