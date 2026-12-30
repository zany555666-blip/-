// ==UserScript==
// @name         cqooc 视频播完自动下一个
// @namespace    local.cqooc.autonext
// @version      1.8.2
// @description  视频自动以 2 倍速播放，播完自动打开下一个未完成的课件；阅读倒计时结束后自动到下一项；遇到讨论、测验、弹窗时停下
// @match        https://www.cqooc.com/*
// @match        https://cqooc.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  if (window.__cqoocAutoNext) return;
  window.__cqoocAutoNext = true;

  const DELAY_MS = 3000; // 播完后等待，让平台先保存进度
  const SPEED = '2'; // 播放倍速，可选 '1'、'1.5'、'2'
  let enabled = true;
  let pending = false;

  const button = document.createElement('button');
  button.id = 'cqooc-auto-next';
  button.style.cssText =
    'position:fixed;left:12px;bottom:12px;z-index:99999;padding:8px 12px;border:0;' +
    'border-radius:6px;background:#0958d9;color:#fff;font-size:13px;cursor:pointer';
  document.body.appendChild(button);

  const show = (text) => {
    button.textContent = '自动下一个 v1.8.2：' + (enabled ? '开' : '关') + (text ? ' · ' + text : '');
  };
  button.addEventListener('click', () => {
    enabled = !enabled;
    show('');
  });
  show('');

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const onStudyPage = () => location.pathname.includes('/course/detail/courseStudy');
  const activeRow = () => document.querySelector('.courseware-row.active');
  const currentVideo = () => document.querySelector('video.dplayer-video-current');
  const hasDialog = () =>
    [...document.querySelectorAll('[role="dialog"], .ant-modal')].some(
      (el) => el.getClientRects().length > 0
    );

  // 目录里打绿勾的图标；平台换图标后只会认不出、不略过，不会误跳
  const DONE_ICON_END = 'ZsgvSIhcecicecAAAAABJRU5ErkJggg==';
  const isDone = (row) =>
    (row.querySelector('.courseware-status img')?.src || '').endsWith(DONE_ICON_END);

  // 打开目录里下一个没完成的内容；是视频就开始播放
  async function openNext(from, finishedVideo) {
    if (hasDialog()) return show('有弹窗，请手动处理');

    const rows = [...document.querySelectorAll('.courseware-row')];
    const index = rows.indexOf(from);
    if (index < 0) return show('目录已更新，等待重试');
    const next = rows.slice(index + 1).find((row) => !isDone(row));
    if (!next || next.getClientRects().length === 0) {
      return show('已到末尾，请展开下一章');
    }
    const type = (next.querySelector('.file-icon')?.textContent || '').trim();
    if (type !== '课件') return show('下一项是' + (type || '其他内容') + '，请自己完成');

    (next.querySelector('.courseware-name') || next).click();
    show('已跳转');

    let failed = false;
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      if (!enabled || !onStudyPage() || activeRow() !== next) return;
      const video = currentVideo();
      if (video && !video.ended && (video !== finishedVideo || video.readyState > 0)) {
        try {
          await video.play();
          show('播放中');
          return;
        } catch (e) {
          // 浏览器禁止自动播放时重试也没用；其他情况多半是视频还在加载，稍后再试
          if (e.name === 'NotAllowedError') return show('请手动点播放');
          failed = true;
        }
      }
    }
    show(failed ? '请手动点播放' : '阅读中，倒计时结束后自动跳转');
  }

  async function goNext(finishedVideo) {
    const from = activeRow();
    if (!from) return show('找不到当前课件，请手动点击');

    show('即将跳转');
    await sleep(DELAY_MS);

    // 等待期间用户关闭了开关、自己换了课件或重播，就不再跳转
    if (!enabled || !onStudyPage()) return;
    if (activeRow() !== from || !finishedVideo.ended) return show('');
    await openNext(from, finishedVideo);
  }

  // 阅读完成后等待平台保存进度，再自动进入下一项。
  const readButton = document.createElement('button');
  readButton.id = 'cqooc-read-next';
  readButton.style.cssText =
    'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;display:none;' +
    'padding:14px 28px;border:0;border-radius:8px;color:#fff;font-size:18px;cursor:pointer';
  document.body.appendChild(readButton);
  readButton.addEventListener('click', () => {
    const from = activeRow();
    if (readButton.disabled || pending || !from || !onStudyPage()) return;
    advanceReading(from);
  });

  let readingRow = null;
  let readingSince = 0;
  let readingReadySince = null;
  let readingAttempted = false;
  let readingRetryAt = 0;
  let readingDeadline = null;
  let readingCountdownFinished = false;

  async function advanceReading(from) {
    pending = true;
    readingAttempted = true;
    readButton.disabled = true;
    try {
      await openNext(from, null);
    } catch (error) {
      show('跳转失败，请手动重试');
    } finally {
      pending = false;
      // 未切换课件时保留重试机会，例如用户随后展开了下一章。
      if (readingRow === from && activeRow() === from) {
        readingAttempted = false;
        readingRetryAt = Date.now() + 5000;
      }
    }
  }

  const syncReading = () => {
    const row = activeRow();
    const reading =
      onStudyPage() && row && !currentVideo() && document.querySelector('.main-content .ifrema iframe');
    readButton.style.display = reading ? '' : 'none';
    if (!reading) {
      readingRow = null;
      return;
    }
    if (row !== readingRow) {
      readingRow = row;
      readingSince = Date.now();
      readingReadySince = null;
      readingAttempted = false;
      readingRetryAt = 0;
      readingDeadline = null;
      readingCountdownFinished = false;
    }
    const tip = document.querySelector('.main-content .countdown-tip');
    const tipText = tip?.textContent.trim() || '';
    const digits = tipText.match(/\d+/);
    const left = digits ? Number(digits[0]) : null;
    const loading = Date.now() - readingSince < 4000;
    if (left > 0) {
      readingDeadline = Date.now() + left * 1000;
      readingCountdownFinished = false;
    } else if (left === 0) {
      readingCountdownFinished = true;
    }
    // 只对已观察到的倒计时处理结束后提示消失的情况。
    const countdownDisappeared = !tipText && readingDeadline !== null && Date.now() >= readingDeadline;
    const completionText = /^(?:阅读完成|已完成阅读|已阅读完成|已读完|已完成|学习完成)[！!。\s]*$/.test(tipText);
    const complete = !loading && (isDone(row) || readingCountdownFinished || completionText || countdownDisappeared);
    if (!complete) readingReadySince = null;
    else if (readingReadySince === null) readingReadySince = Date.now();

    readButton.disabled = !complete || pending;
    readButton.style.background = readButton.disabled ? '#8c8c8c' : '#389e0d';
    readButton.textContent = loading ? '正在打开阅读'
      : left > 0 ? '阅读中，还剩 ' + left + ' 秒'
      : !complete ? '等待平台确认阅读完成'
      : enabled && Date.now() < readingRetryAt ? '跳转受阻，请查看左下角提示'
      : enabled && !readingAttempted ? '阅读完成，即将自动跳转'
      : '读完了，下一项 →';

    if (!complete || !enabled || pending || readingAttempted || Date.now() < readingRetryAt) return;
    if (hasDialog()) return show('有弹窗，请手动处理');
    if (Date.now() - readingReadySince < DELAY_MS) return;
    advanceReading(row);
  };

  const speedSet = new WeakSet();
  const autoPlayed = new WeakSet();
  document.addEventListener(
    'loadstart',
    (e) => {
      speedSet.delete(e.target);
      autoPlayed.delete(e.target);
    },
    true
  );

  // 刚打开网页时停在已完成的视频上就直接略过；你自己点开的已完成内容照常播放
  let justOpened = true;
  document.addEventListener(
    'click',
    (e) => {
      if (e.isTrusted && e.target.closest?.('.courseware-row')) justOpened = false;
    },
    true
  );

  // 视频加载好就自动播放，每个视频只触发一次；之后手动暂停不会被恢复
  const autoPlay = async (video) => {
    if (!onStudyPage() || !(video instanceof HTMLVideoElement)) return;
    if (!video.matches('.dplayer-video-current') || autoPlayed.has(video)) return;
    autoPlayed.add(video);
    const skip = justOpened && enabled;
    justOpened = false;
    const row = activeRow();
    if (skip && row && isDone(row)) return openNext(row, video);
    for (let i = 0; i < 10; i++) {
      if (!onStudyPage() || currentVideo() !== video) return;
      if (!video.paused || video.ended) return;
      if (hasDialog()) return show('有弹窗，请手动处理');
      try {
        await video.play();
        return show('播放中');
      } catch (err) {
        if (err.name === 'NotAllowedError') return show('请手动点播放');
        await sleep(500);
      }
    }
    show('请手动点播放');
  };
  document.addEventListener('canplay', (e) => autoPlay(e.target), true);

  // 每个视频开始播放时，用播放器自带菜单切到指定倍速，只设一次；之后手动改速不会被覆盖
  const setSpeed = (video) => {
    if (!onStudyPage() || !(video instanceof HTMLVideoElement)) return; // 倍速不受“自动下一个”开关影响
    if (!video.matches('.dplayer-video-current') || speedSet.has(video)) return;
    speedSet.add(video);
    const player = video.closest('.dplayer') || document;
    player.querySelector('.dplayer-setting-speed-item[data-speed="' + SPEED + '"]')?.click();
  };
  document.addEventListener('playing', (e) => setSpeed(e.target), true);

  // ended 不冒泡，用捕获阶段监听，换视频后也有效
  document.addEventListener(
    'ended',
    async (e) => {
      if (!enabled || pending || !onStudyPage()) return;
      if (!(e.target instanceof HTMLVideoElement)) return;
      if (!e.target.matches('.dplayer-video-current')) return;
      pending = true;
      try {
        await goNext(e.target);
      } finally {
        pending = false;
      }
    },
    true
  );

  // 各标签页独立运行，进入学习页时处理已经加载的视频。
  let wasStudyPage = false;
  const syncPage = () => {
    const studying = onStudyPage();
    button.style.display = studying ? '' : 'none';
    const entering = studying && !wasStudyPage;
    wasStudyPage = studying;
    if (!entering) return;
    show('');
    const video = currentVideo();
    if (video && video.readyState >= 3 && !video.ended) {
      if (video.paused) autoPlay(video);
      else setSpeed(video);
    }
  };

  const tick = () => {
    syncPage();
    syncReading();
  };
  tick();
  setInterval(tick, 1000);
})();
