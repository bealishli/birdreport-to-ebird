/**
 * 中国观鸟记录中心 → eBird Content Script v1.2
 *
 * v1.2 变更：提取功能已迁移到 popup.js 的 executeScript 注入方式，
 * 本脚本仅保留轻量级页面检测功能（供 popup 初始化时判断页面类型）。
 *
 * 旧版问题：chrome.tabs.sendMessage 只能收到第一个帧的回复，
 * 顶层帧回复 not_detail_page 后详情 iframe 的数据就丢了。
 * 新版用 executeScript({ allFrames: true }) 收集所有帧结果，彻底解决。
 */

(function () {
  'use strict';

  // 仅响应页面检测消息（供 popup 初始化状态栏用）
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'checkPage') {
      const serialEl = document.getElementById('serial_id');
      const startTimeEl = document.getElementById('start_time');
      const layuiTable = document.querySelector('[lay-id="grid"]');
      sendResponse({
        isDetailPage: !!(serialEl || startTimeEl || layuiTable),
        url: window.location.href
      });
      return true;
    }
  });
})();
