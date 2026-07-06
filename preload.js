/**
 * moyu-reader（摸鱼阅读器）— 预加载脚本
 *
 * 注入顶栏拖动条 + 全局 no-drag CSS，解决两个问题：
 * 1. 拖动区域集中在窗口顶栏，且仅在非摸鱼模式下可拖动
 * 2. 正文区域全部 no-drag，滚轮事件不再被 drag 区域拦截
 */

const { ipcRenderer } = require('electron');

(function () {
  'use strict';

  /** @type {HTMLDivElement|null} 顶栏拖动条 */
  let dragBar = null;

  /** 当前是否处于摸鱼模式（由主进程同步） */
  let ghostMode = false;

  // 顶栏拖动条内联样式（高 z-index 置顶，透明背景）
  const DRAG_BAR_STYLE = [
    'position:fixed',
    'top:0',
    'left:0',
    'width:100%',
    'height:30px',
    'z-index:2147483647',
    'background:transparent',
    'pointer-events:auto'
  ].join(';');

  /**
   * 注入全局 no-drag CSS：所有元素默认 no-drag（滚轮灵敏），
   * 仅 #moyu-drag-bar 为 drag（顶栏可拖动）
   */
  function injectNoDragCss() {
    if (document.getElementById('moyu-nodrag-style')) return;
    const style = document.createElement('style');
    style.id = 'moyu-nodrag-style';
    style.textContent = `
      /* 所有元素默认 no-drag，确保滚轮和点击正常响应 */
      html, body, * {
        -webkit-app-region: no-drag !important;
      }
      /* 仅顶栏拖动条可拖动窗口 */
      #moyu-drag-bar {
        -webkit-app-region: drag !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  /**
   * 创建顶栏拖动条
   */
  function createDragBar() {
    if (document.getElementById('moyu-drag-bar')) {
      dragBar = document.getElementById('moyu-drag-bar');
      updateDragBar();
      return;
    }
    dragBar = document.createElement('div');
    dragBar.id = 'moyu-drag-bar';
    dragBar.setAttribute('style', DRAG_BAR_STYLE);
    (document.body || document.documentElement).appendChild(dragBar);
    updateDragBar();
  }

  /**
   * 根据摸鱼模式更新拖动条显示
   * 摸鱼模式开启 → 隐藏拖动条（整个窗口响应鼠标用于阅读/滚动）
   * 摸鱼模式关闭 → 显示拖动条（顶栏可拖动窗口）
   */
  function updateDragBar() {
    if (!dragBar) return;
    dragBar.style.display = ghostMode ? 'none' : 'block';
  }

  /**
   * 监听主进程的摸鱼模式状态变化
   */
  ipcRenderer.on('ghost-mode-changed', (_event, enabled) => {
    ghostMode = enabled;
    updateDragBar();
  });

  /**
   * 初始化：注入 CSS + 创建拖动条
   */
  function init() {
    injectNoDragCss();
    createDragBar();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
