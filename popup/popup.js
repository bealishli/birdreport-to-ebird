/**
 * 观鸟记录转eBird - Popup 逻辑 v1.2
 *
 * 核心改动：用 chrome.scripting.executeScript({ allFrames: true }) 替代
 * chrome.tabs.sendMessage，彻底解决 iframe 通信不稳定问题。
 *
 * 原因：tabs.sendMessage 只能收到第一个帧的回复，如果顶层页面先回复
 * not_detail_page，详情 iframe 的响应就丢了。executeScript allFrames
 * 会收集所有帧的返回值，然后从中找到有数据的帧。
 */

document.addEventListener('DOMContentLoaded', () => {
  // DOM 引用
  const statusBar = document.getElementById('statusBar');
  const statusIcon = document.getElementById('statusIcon');
  const statusText = document.getElementById('statusText');
  const extractBtn = document.getElementById('extractBtn');
  const dataSection = document.getElementById('dataSection');
  const birdList = document.getElementById('birdList');
  const birdCount = document.getElementById('birdCount');
  const downloadBtn = document.getElementById('downloadBtn');
  const addBirdBtn = document.getElementById('addBirdBtn');

  // 表单字段
  const fields = {
    reportNo: document.getElementById('reportNo'),
    obsDate: document.getElementById('obsDate'),
    startTime: document.getElementById('startTime'),
    duration: document.getElementById('duration'),
    locationName: document.getElementById('locationName'),
    latitude: document.getElementById('latitude'),
    longitude: document.getElementById('longitude'),
    state: document.getElementById('state'),
    countryCode: document.getElementById('countryCode'),
    protocol: document.getElementById('protocol'),
    observerCount: document.getElementById('observerCount'),
    comments: document.getElementById('comments')
  };

  let birds = [];

  // ==================== 工具函数 ====================
  function setStatus(type, text) {
    statusBar.className = 'status-bar ' + type;
    statusIcon.textContent = type === 'ok' ? '✅' : type === 'error' ? '❌' : '⏳';
    statusText.textContent = text;
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
  }

  function formatDateForEBird(dateStr) {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${parseInt(month)}/${parseInt(day)}/${year}`;
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // ==================== 注入到每个帧的提取函数 ====================
  // 这个函数必须是完全自包含的：不能引用外部变量、闭包、或其他函数
  // Chrome 会将其序列化后注入到每个帧中执行
  function injectedExtractData() {
    // 省份缩写映射
    const PROVINCE_MAP = {
      '北京': 'BJ', '北京市': 'BJ',
      '天津': 'TJ', '天津市': 'TJ',
      '河北': 'HE', '河北省': 'HE',
      '山西': 'SX', '山西省': 'SX',
      '内蒙古': 'NM', '内蒙古自治区': 'NM',
      '辽宁': 'LN', '辽宁省': 'LN',
      '吉林': 'JL', '吉林省': 'JL',
      '黑龙江': 'HL', '黑龙江省': 'HL',
      '上海': 'SH', '上海市': 'SH',
      '江苏': 'JS', '江苏省': 'JS',
      '浙江': 'ZJ', '浙江省': 'ZJ',
      '安徽': 'AH', '安徽省': 'AH',
      '福建': 'FJ', '福建省': 'FJ',
      '江西': 'JX', '江西省': 'JX',
      '山东': 'SD', '山东省': 'SD',
      '河南': 'HA', '河南省': 'HA',
      '湖北': 'HB', '湖北省': 'HB',
      '湖南': 'HN', '湖南省': 'HN',
      '广东': 'GD', '广东省': 'GD',
      '广西': 'GX', '广西壮族自治区': 'GX',
      '海南': 'HI', '海南省': 'HI',
      '重庆': 'CQ', '重庆市': 'CQ',
      '四川': 'SC', '四川省': 'SC',
      '贵州': 'GZ', '贵州省': 'GZ',
      '云南': 'YN', '云南省': 'YN',
      '西藏': 'XZ', '西藏自治区': 'XZ',
      '陕西': 'SN', '陕西省': 'SN',
      '甘肃': 'GS', '甘肃省': 'GS',
      '青海': 'QH', '青海省': 'QH',
      '宁夏': 'NX', '宁夏回族自治区': 'NX',
      '新疆': 'XJ', '新疆维吾尔自治区': 'XJ',
      '台湾': 'TW', '台湾省': 'TW',
      '香港': 'HK', '香港特别行政区': 'HK',
      '澳门': 'MO', '澳门特别行政区': 'MO'
    };

    function inferProvince(locationText) {
      if (!locationText) return 'BJ';
      for (const [name, abbr] of Object.entries(PROVINCE_MAP)) {
        if (locationText.includes(name)) return abbr;
      }
      return 'BJ';
    }

    // ========== 检测是否是 detail 页面 ==========
    // 多重检测：任意一个特征元素存在即可
    const serialEl = document.getElementById('serial_id');
    const startTimeEl = document.getElementById('start_time');
    const layuiTable = document.querySelector('[lay-id="grid"]');

    if (!serialEl && !startTimeEl && !layuiTable) {
      return { success: false, error: 'not_detail_page' };
    }

    // ========== 提取观测信息 ==========
    const obsInfo = {
      reportNo: '',
      obsDate: '',
      startTime: '',
      duration: '60',
      locationName: '',
      latitude: '',
      longitude: '',
      province: '',
      country: 'CN'
    };

    // 报告编号
    if (serialEl) obsInfo.reportNo = serialEl.textContent.trim();

    // 观测时间
    if (startTimeEl) {
      const startText = startTimeEl.textContent.trim();
      const m = startText.match(/(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
      if (m) {
        obsInfo.obsDate = m[1];
        obsInfo.startTime = m[2];
      }
    }

    // 计算持续时间
    const endTimeEl = document.getElementById('end_time');
    if (startTimeEl && endTimeEl) {
      const startText = startTimeEl.textContent.trim();
      const endText = endTimeEl.textContent.trim();
      const start = new Date(startText.replace(/-/g, '/'));
      const end = new Date(endText.replace(/-/g, '/'));
      if (!isNaN(start) && !isNaN(end)) {
        const minutes = Math.round((end - start) / 60000);
        if (minutes > 0) obsInfo.duration = String(minutes);
      }
    }

    // 观测地点
    const provinceNameEl = document.getElementById('province_name');
    const cityNameEl = document.getElementById('city_name');
    const districtNameEl = document.getElementById('district_name');
    const pointNameEl = document.getElementById('point_name');

    const locationParts = [];
    if (provinceNameEl) locationParts.push(provinceNameEl.textContent.trim());
    if (cityNameEl) locationParts.push(cityNameEl.textContent.trim());
    if (districtNameEl) locationParts.push(districtNameEl.textContent.trim());
    if (pointNameEl) locationParts.push(pointNameEl.textContent.trim());

    obsInfo.locationName = locationParts.join(' ');
    obsInfo.province = inferProvince(obsInfo.locationName);

    // 坐标
    const lngEl = document.getElementById('longitude');
    const latEl = document.getElementById('latitude');
    if (lngEl) obsInfo.longitude = lngEl.textContent.trim();
    if (latEl) obsInfo.latitude = latEl.textContent.trim();

    // ========== 提取鸟种数据 ==========

    // 策略1：layui 表格
    let birds = [];
    const tableEl = layuiTable || document.querySelector('[lay-id="grid"]');
    if (tableEl) {
      const rows = tableEl.querySelectorAll('.layui-table-body tr');
      for (const row of rows) {
        let chineseName = '';
        let latinName = '';
        let count = '1';

        const nameCell = row.querySelector('td[data-field="taxon_name"]');
        if (nameCell) chineseName = nameCell.textContent.trim();

        const latinCell = row.querySelector('td[data-field="latinname"]');
        if (latinCell) latinName = latinCell.textContent.trim();

        const countCell = row.querySelector('td[data-field="taxon_count"]');
        if (countCell) {
          const c = countCell.textContent.trim();
          if (/^\d+$/.test(c)) count = c;
        }

        if (chineseName || latinName) {
          const parts = latinName.split(/\s+/).filter(Boolean);
          birds.push({
            commonName: chineseName,
            genus: parts[0] || '',
            species: parts[1] || '',
            count: count
          });
        }
      }
    }

    // 策略2：普通表格
    if (birds.length === 0) {
      const tables = document.querySelectorAll('table');
      for (const table of tables) {
        const headerRow = table.querySelector('thead tr, tr:first-child');
        if (!headerRow) continue;

        const headerCells = headerRow.querySelectorAll('th, td');
        const headerTexts = Array.from(headerCells).map(c => c.innerText.trim());

        const hasChinese = headerTexts.some(t => t.includes('中文名'));
        const hasLatin = headerTexts.some(t => t.includes('拉丁名'));

        if (!hasChinese && !hasLatin) continue;

        const chineseIdx = headerTexts.findIndex(t => t.includes('中文名'));
        const latinIdx = headerTexts.findIndex(t => t.includes('拉丁名'));
        const countIdx = headerTexts.findIndex(t => t.includes('汇总') || t.includes('数量'));

        const bodyRows = table.querySelectorAll('tbody tr, tr');
        for (const row of bodyRows) {
          if (row === headerRow || row.closest('thead')) continue;
          const cells = row.querySelectorAll('td');
          if (cells.length < 2) continue;

          let chineseName = chineseIdx >= 0 && cells[chineseIdx] ? cells[chineseIdx].textContent.trim() : '';
          let latinName = latinIdx >= 0 && cells[latinIdx] ? cells[latinIdx].textContent.trim() : '';
          let count = '1';
          if (countIdx >= 0 && cells[countIdx]) {
            const c = cells[countIdx].textContent.trim();
            if (/^\d+$/.test(c)) count = c;
          }

          if (chineseName || latinName) {
            const parts = latinName.split(/\s+/).filter(Boolean);
            birds.push({
              commonName: chineseName,
              genus: parts[0] || '',
              species: parts[1] || '',
              count: count
            });
          }
        }

        if (birds.length > 0) break;
      }
    }

    // 策略3：文本正则
    if (birds.length === 0) {
      const text = document.body.innerText || '';
      const lines = text.split(/\n/);

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.includes('中文名') || line.includes('拉丁名') ||
          line.includes('鸟种编号') || line.includes('英文名') ||
          line.includes('目') || line.includes('科') || line.includes('汇总')) {
          continue;
        }

        const match = line.match(/^([\u4e00-\u9fa5]+)\s+([A-Z][a-z]+)\s+([a-z]+)/);
        if (match) {
          birds.push({
            commonName: match[1],
            genus: match[2],
            species: match[3],
            count: '1'
          });
        }
      }
    }

    return {
      success: true,
      data: {
        reportNo: obsInfo.reportNo,
        obsDate: obsInfo.obsDate,
        startTime: obsInfo.startTime,
        duration: obsInfo.duration,
        locationName: obsInfo.locationName,
        latitude: obsInfo.latitude,
        longitude: obsInfo.longitude,
        province: obsInfo.province,
        country: obsInfo.country,
        birds: birds
      }
    };
  }

  // ==================== 从所有帧提取数据 ====================
  async function extractFromAllFrames(tabId, retryCount = 0) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tabId, allFrames: true },
        func: injectedExtractData
      });

      // results 是数组，每个元素对应一个帧的执行结果
      // 格式: [{ frameId: 0, result: {...} }, { frameId: 123, result: {...} }, ...]

      // 优先找有鸟种数据的帧
      const successWithBirds = results.find(r => r.result && r.result.success && r.result.data && r.result.data.birds && r.result.data.birds.length > 0);
      if (successWithBirds) {
        return successWithBirds.result;
      }

      // 检测到详情页但鸟种为0（layui可能还没渲染完），需要重试
      const detailButNoBirds = results.find(r => r.result && r.result.success && r.result.data && (!r.result.data.birds || r.result.data.birds.length === 0));

      // 没有鸟种数据且还有重试次数
      if (retryCount < 3) {
        // 等待 layui 表格渲染
        await new Promise(resolve => setTimeout(resolve, 1500));
        return extractFromAllFrames(tabId, retryCount + 1);
      }

      // 超过重试次数，如果有详情页结果就返回（哪怕鸟种为0）
      if (detailButNoBirds) {
        return detailButNoBirds.result;
      }

      // 所有帧都不是详情页
      return { success: false, error: 'not_detail_page' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // ==================== 初始化 ====================
  async function init() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) {
        setStatus('error', '无法获取当前标签页');
        return;
      }

      const url = tab.url || '';
      const isBirdReport = url.includes('birdreport.cn');

      if (!isBirdReport) {
        setStatus('error', '请先打开 birdreport.cn 的记录详情页');
        extractBtn.disabled = true;
        return;
      }

      setStatus('ok', '当前在观鸟记录中心，点击按钮提取数据');
      extractBtn.disabled = false;
    } catch (err) {
      setStatus('error', '初始化失败: ' + err.message);
    }
  }

  // ==================== 提取数据 ====================
  extractBtn.addEventListener('click', async () => {
    extractBtn.disabled = true;
    extractBtn.textContent = '⏳ 正在提取...';

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error('无法获取当前标签页');

      const response = await extractFromAllFrames(tab.id);

      if (response && response.success && response.data) {
        fillForm(response.data);
        setStatus('ok', `提取成功！找到 ${response.data.birds.length} 种鸟类`);
        showToast(`成功提取 ${response.data.birds.length} 种鸟类数据`, 'success');
      } else if (response && response.error === 'not_detail_page') {
        showToast('当前页面不是记录详情页，请打开定点记详情页', 'error');
        setStatus('error', '不是记录详情页');
      } else {
        showToast('提取失败: ' + (response?.error || '未检测到数据'), 'error');
        setStatus('error', '提取失败，请刷新页面后重试');
      }
    } catch (err) {
      showToast('提取失败: ' + err.message, 'error');
      setStatus('error', '提取出错');
    }

    extractBtn.disabled = false;
    extractBtn.textContent = '🔍 重新提取数据';
  });

  // ==================== 填充表单 ====================
  function fillForm(data) {
    if (!data) return;

    fields.reportNo.value = data.reportNo || '';
    fields.obsDate.value = data.obsDate || '';
    fields.startTime.value = data.startTime || '06:00';
    fields.duration.value = data.duration || '60';
    fields.locationName.value = data.locationName || '';
    fields.latitude.value = data.latitude || '';
    fields.longitude.value = data.longitude || '';
    fields.state.value = data.province || 'BJ';
    fields.countryCode.value = data.country || 'CN';
    fields.protocol.value = 'Stationary';
    fields.comments.value = data.reportNo ? `报告编号: ${data.reportNo}` : '';

    birds = data.birds || [];
    renderBirdList();

    dataSection.style.display = 'block';
  }

  // ==================== 渲染鸟种列表 ====================
  function renderBirdList() {
    birdList.innerHTML = '';
    birdCount.textContent = birds.length;

    birds.forEach((bird, idx) => {
      const item = document.createElement('div');
      item.className = 'bird-item';
      const latinDisplay = [bird.genus, bird.species].filter(Boolean).join(' ');
      item.innerHTML = `
        <span class="col-name" title="${escapeHtml(bird.commonName || '')}">${escapeHtml(bird.commonName) || '<i>未命名</i>'}</span>
        <span class="col-latin" title="${escapeHtml(latinDisplay)}">${escapeHtml(latinDisplay) || '<i>—</i>'}</span>
        <span class="col-count"><input type="number" value="${bird.count || 1}" min="1" data-idx="${idx}" class="bird-count-input"></span>
        <span class="col-action"><button class="btn-remove" data-idx="${idx}" title="删除">×</button></span>
      `;
      birdList.appendChild(item);
    });

    birdList.querySelectorAll('.bird-count-input').forEach(input => {
      input.addEventListener('change', (e) => {
        const idx = parseInt(e.target.dataset.idx);
        if (idx >= 0 && idx < birds.length) {
          birds[idx].count = e.target.value;
        }
      });
    });

    birdList.querySelectorAll('.btn-remove').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const idx = parseInt(e.target.dataset.idx);
        if (idx >= 0 && idx < birds.length) {
          birds.splice(idx, 1);
          renderBirdList();
        }
      });
    });
  }

  // ==================== 添加鸟种 ====================
  addBirdBtn.addEventListener('click', () => {
    birds.push({ commonName: '', genus: '', species: '', count: '1' });
    renderBirdList();
    birdList.scrollTop = birdList.scrollHeight;
  });

  // ==================== 生成并下载 eBird CSV ====================
  downloadBtn.addEventListener('click', () => {
    if (birds.length === 0) {
      showToast('没有鸟种数据！请先提取或添加', 'error');
      return;
    }

    if (!fields.obsDate.value) {
      showToast('请填写观测日期', 'error');
      fields.obsDate.focus();
      return;
    }

    const locationName = fields.locationName.value.trim() || 'Default Location';
    const lat = fields.latitude.value.trim();
    const lng = fields.longitude.value.trim();
    const dateInput = fields.obsDate.value;
    const ebirdDate = formatDateForEBird(dateInput);
    const startTime = fields.startTime.value;
    const duration = fields.duration.value;
    const state = fields.state.value.trim();
    const country = fields.countryCode.value.trim();
    const protocol = fields.protocol.value;
    const observers = fields.observerCount.value || '1';
    const comments = fields.comments.value.trim();

    let csvContent = '';

    birds.forEach(bird => {
      const row = [
        `"${bird.commonName || ''}"`,
        `"${bird.genus || ''}"`,
        `"${bird.species || ''}"`,
        bird.count || '1',
        '',
        `"${locationName}"`,
        lat,
        lng,
        ebirdDate,
        startTime,
        `"${state}"`,
        country,
        protocol,
        observers,
        duration,
        'Yes',
        '',
        '',
        `"${comments}"`
      ];
      csvContent += row.join(',') + '\n';
    });

    const bom = '\uFEFF';
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = dateInput || 'record';
    const locStr = locationName.replace(/[\s/（）\[\]()]/g, '_').substring(0, 30);
    link.download = `eBird_${dateStr}_${locStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`已下载 ${birds.length} 种鸟类的 eBird CSV`, 'success');
  });

  // ==================== 启动 ====================
  init();
});
