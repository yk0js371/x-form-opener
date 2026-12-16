// ==UserScript==
// @name         X Form Opener & Auto Select (UI内蔵版)
// @namespace    https://github.com/yk0js371
// @version      1.0.2
// @description  指定時刻にXの最新ポストからフォームを開き、指定項目を自動選択する（PC/iOS両対応・SPA遷移対応）
// @match        https://x.com/*
// @match        https://mobile.x.com/*
// @match        https://twitter.com/*
// @match        https://docs.google.com/forms/*
// @updateURL    https://yk0js371.github.io/x-form-opener/x_opener.user.js
// @downloadURL  https://yk0js371.github.io/x-form-opener/x_opener.user.js
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    const host = window.location.hostname;
    const isX = host === 'x.com' || host === 'mobile.x.com' || host === 'twitter.com';
    const isForm = host === 'docs.google.com';

    const escapeAttr = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const loadJson = (key, fallback) => {
        try {
            return { ...fallback, ...JSON.parse(localStorage.getItem(key) || '{}') };
        } catch (e) {
            return { ...fallback };
        }
    };

    // document-start対応：head/bodyが準備でき次第スタイルを注入
    function injectStyle() {
        if (document.getElementById('xbot-style')) return;
        const targetNode = document.head || document.documentElement;
        if (!targetNode) return;
        const style = document.createElement('style');
        style.id = 'xbot-style';
        style.textContent = `
            #xbot-badge {
                position: fixed; top: 12px; right: 12px; z-index: 999998;
                display: inline-flex; align-items: center; gap: 6px;
                color: #fff; padding: 6px 8px 6px 12px; border-radius: 999px;
                font-size: 12px; font-weight: bold; font-family: -apple-system, sans-serif;
                box-shadow: 0 2px 10px rgba(0,0,0,0.35); cursor: pointer;
                user-select: none; -webkit-tap-highlight-color: transparent;
            }
            #xbot-badge .xbot-close {
                display: inline-flex; align-items: center; justify-content: center;
                width: 18px; height: 18px; border-radius: 50%;
                background: rgba(255,255,255,0.22); color: #fff;
                font-size: 12px; line-height: 1; margin-left: 2px;
            }
            #xbot-badge .xbot-close:hover,
            #xbot-badge .xbot-close:active { background: rgba(255,255,255,0.4); }
            #xbot-modal-bg {
                position: fixed; inset: 0; z-index: 999999;
                background: rgba(0,0,0,0.6); display: flex;
                align-items: center; justify-content: center; padding: 16px;
                font-family: -apple-system, sans-serif;
            }
            #xbot-modal {
                background: #fff; color: #111; width: 100%; max-width: 360px;
                border-radius: 16px; padding: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.3);
            }
            #xbot-modal h3 { margin: 0 0 14px; font-size: 17px; }
            #xbot-modal label { display: block; font-size: 12px; font-weight: bold; color: #444; margin: 10px 0 4px; }
            #xbot-modal input[type="text"], #xbot-modal input[type="number"] {
                width: 100%; box-sizing: border-box; padding: 10px; font-size: 16px;
                border: 1px solid #ccc; border-radius: 8px; background: #f9fafb; color: #111;
            }
            .xbot-time-row { display: flex; gap: 8px; align-items: center; }
            .xbot-time-row input { text-align: center; }
            .xbot-toggle { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13.5px; font-weight: bold; }
            .xbot-hint { font-size: 11.5px; color: #64748b; margin: 6px 0 0; line-height: 1.45; }
            .xbot-btns { display: flex; gap: 8px; margin-top: 18px; }
            .xbot-btns button {
                flex: 1; padding: 11px; border: none; border-radius: 10px;
                font-size: 14px; font-weight: bold; cursor: pointer;
            }
            .xbot-save { background: #1d9bf0; color: #fff; }
            .xbot-cancel { background: #e5e7eb; color: #374151; }
        `;
        targetNode.appendChild(style);
    }

    let badgeDismissed = false;

    function createBadge(text, bg = "rgba(0, 0, 0, 0.85)", onOpenSettings) {
        if (badgeDismissed) return null;
        injectStyle();
        const container = document.body || document.documentElement;
        if (!container) return null;

        let badge = document.getElementById("xbot-badge");
        if (!badge) {
            badge = document.createElement("div");
            badge.id = "xbot-badge";

            const labelEl = document.createElement("span");
            labelEl.className = "xbot-label";

            const closeEl = document.createElement("span");
            closeEl.className = "xbot-close";
            closeEl.textContent = "×";
            closeEl.title = "一時的に非表示";
            closeEl.addEventListener("click", (e) => {
                e.stopPropagation();
                badgeDismissed = true;
                badge.remove();
            });

            badge.appendChild(labelEl);
            badge.appendChild(closeEl);
            container.appendChild(badge);
        }
        badge.style.background = bg;
        badge.querySelector(".xbot-label").textContent = text;
        if (onOpenSettings) badge.onclick = onOpenSettings;
        return badge;
    }

    function removeBadge() {
        const b = document.getElementById("xbot-badge");
        if (b) b.remove();
    }

    function setupCornerTrigger(onTrigger) {
        let tapCount = 0;
        let firstTapTime = 0;
        window.addEventListener("pointerup", (e) => {
            if (document.getElementById("xbot-modal-bg")) return;
            const inTopRight = e.clientX >= window.innerWidth - 90 && e.clientY <= 90;
            if (!inTopRight) {
                tapCount = 0;
                return;
            }
            const now = Date.now();
            if (tapCount === 0 || now - firstTapTime > 1000) {
                tapCount = 1;
                firstTapTime = now;
            } else {
                tapCount++;
                if (tapCount >= 3) {
                    tapCount = 0;
                    badgeDismissed = false;
                    onTrigger();
                }
            }
        }, { passive: true });
    }

    // ==================== 1. X（Twitter）側処理 ====================
    if (isX) {
        if (window.__xBotInitialized) return;
        window.__xBotInitialized = true;

        const CFG_KEY = 'xbot_x_config_v1';
        const defaultCfg = { enabled: true, username: '', hour: 22, minute: 0, second: 0, hideBadge: false };
        let activeCleanup = null;

        function openXSettings() {
            if (document.getElementById('xbot-modal-bg')) return;
            injectStyle();
            const cfg = loadJson(CFG_KEY, defaultCfg);
            const bg = document.createElement('div');
            bg.id = 'xbot-modal-bg';
            bg.innerHTML = `
                <div id="xbot-modal">
                    <h3>⚙️ X 自動オープン設定</h3>
                    <label>狙うアカウントのID（@なし）</label>
                    <input type="text" id="xb-user" placeholder="例: noroshi_staff" value="${escapeAttr(cfg.username)}">
                    <label>狙う時刻（24時間表記：時 / 分 / 秒）</label>
                    <div class="xbot-time-row">
                        <input type="number" id="xb-hour" min="0" max="23" value="${cfg.hour}">
                        <span>:</span>
                        <input type="number" id="xb-min" min="0" max="59" value="${cfg.minute}">
                        <span>:</span>
                        <input type="number" id="xb-sec" min="0" max="59" value="${cfg.second}">
                    </div>
                    <label class="xbot-toggle">
                        <input type="checkbox" id="xb-en" ${cfg.enabled ? 'checked' : ''}>
                        <span>自動監視を有効にする</span>
                    </label>
                    <label class="xbot-toggle">
                        <input type="checkbox" id="xb-hide" ${cfg.hideBadge ? 'checked' : ''}>
                        <span>普段は右上のボタンを隠す（動作中のみ表示）</span>
                    </label>
                    <p class="xbot-hint">※ボタンを隠したあとに設定を開くには、画面の右上隅を素早く3回クリック/タップしてください。</p>
                    <div class="xbot-btns">
                        <button class="xbot-cancel" id="xb-cancel">閉じる</button>
                        <button class="xbot-save" id="xb-save">保存して反映</button>
                    </div>
                </div>
            `;
            (document.body || document.documentElement).appendChild(bg);

            document.getElementById('xb-cancel').onclick = () => bg.remove();
            document.getElementById('xb-save').onclick = () => {
                const newUser = document.getElementById('xb-user').value.trim().replace(/^@+/, '');
                const newCfg = {
                    enabled: document.getElementById('xb-en').checked,
                    username: newUser,
                    hour: Math.min(23, Math.max(0, parseInt(document.getElementById('xb-hour').value || '0', 10))),
                    minute: Math.min(59, Math.max(0, parseInt(document.getElementById('xb-min').value || '0', 10))),
                    second: Math.min(59, Math.max(0, parseInt(document.getElementById('xb-sec').value || '0', 10))),
                    hideBadge: document.getElementById('xb-hide').checked
                };
                localStorage.setItem(CFG_KEY, JSON.stringify(newCfg));
                bg.remove();
                if (newUser && window.location.pathname.replace(/\/$/, '').toLowerCase() !== `/${newUser.toLowerCase()}`) {
                    window.location.href = `https://x.com/${newUser}`;
                } else {
                    window.location.reload();
                }
            };
        }

        setupCornerTrigger(openXSettings);

        function startRouteController() {
            if (activeCleanup) {
                activeCleanup();
                activeCleanup = null;
            }

            const cfg = loadJson(CFG_KEY, defaultCfg);
            const cleanUser = (cfg.username || '').trim().replace(/^@+/, '');
            const currentPath = window.location.pathname.replace(/\/$/, '').toLowerCase();

            if (!cfg.enabled || !cleanUser || currentPath !== `/${cleanUser.toLowerCase()}`) {
                if (!cfg.hideBadge) {
                    const label = !cleanUser ? '⚙️ Bot未設定' : (!cfg.enabled ? '⚙️ Bot OFF' : '⚙️ Bot設定');
                    createBadge(label, 'rgba(30, 41, 59, 0.75)', openXSettings);
                } else {
                    removeBadge();
                }
                return;
            }

            const ACTIVE_DURATION_MS = 18000;
            const STORAGE_KEY = `xbot_posts_${cleanUser.toLowerCase()}`;
            const pad = (n) => String(n).padStart(2, '0');
            const targetLabel = `${pad(cfg.hour)}:${pad(cfg.minute)}:${pad(cfg.second)}`;

            const now = new Date();
            const target = new Date();
            target.setHours(cfg.hour, cfg.minute, cfg.second, 0);
            if (now.getHours() >= 21 && cfg.hour <= 4) {
                target.setDate(target.getDate() + 1);
            }
            const targetMs = target.getTime();
            const diff = now.getTime() - targetMs;

            function getPostCount() {
                const header = document.querySelector('[data-testid="primaryColumn"] h2')?.parentElement;
                if (!header) return null;
                const match = header.innerText.match(/(\d[\d,]*)\s*(?:posts|post|件のポスト)/i);
                return match ? parseInt(match[1].replace(/,/g, ''), 10) : null;
            }

            let isJumping = false;
            let disposed = false;

            function findTargetLink() {
                const articles = document.querySelectorAll('article');
                for (const article of articles) {
                    const timeEl = article.querySelector('time');
                    if (!timeEl) continue;
                    const postTimeMs = new Date(timeEl.getAttribute('datetime')).getTime();
                    if (postTimeMs >= targetMs - 15000) {
                        const links = article.querySelectorAll('a[href^="http"]');
                        for (const link of links) {
                            const href = link.href;
                            if (
                                !href.startsWith('https://x.com/') &&
                                !href.startsWith('https://mobile.x.com/') &&
                                !href.startsWith('https://twitter.com/') &&
                                !href.includes('twimg.com')
                            ) {
                                const rawText = (link.textContent || '').trim();
                                if (!rawText.includes('…') && !rawText.includes('...') && /^https?:\/\/(forms\.gle|docs\.google\.com)\//.test(rawText)) {
                                    return rawText;
                                }
                                return href;
                            }
                        }
                    }
                }
                return null;
            }

            function tryJump() {
                if (isJumping || disposed) return true;
                const url = findTargetLink();
                if (url) {
                    isJumping = true;
                    createBadge('発見！移動中...', '#16a34a', openXSettings);
                    window.location.href = url;
                    return true;
                }
                return false;
            }

            // パターンA：監視時間内
            if (diff >= 0 && diff <= ACTIVE_DURATION_MS + 4000) {
                createBadge('読み込み待ち...', '#2563eb', openXSettings);
                const savedRaw = sessionStorage.getItem(STORAGE_KEY);
                const initialCount = savedRaw !== null ? parseInt(savedRaw, 10) : null;
                let reloadTimer = null;
                let newPostLocked = false;

                const observer = new MutationObserver(() => {
                    if (tryJump()) {
                        observer.disconnect();
                        if (reloadTimer) clearTimeout(reloadTimer);
                    }
                });
                observer.observe(document.documentElement, { childList: true, subtree: true });

                const finishMonitor = () => {
                    disposed = true;
                    clearInterval(monitorTimer);
                    clearTimeout(fallbackTimer);
                    observer.disconnect();
                    if (cfg.hideBadge) {
                        removeBadge();
                    } else {
                        createBadge(`終了 [${targetLabel}] ⚙️`, '#6b7280', openXSettings);
                    }
                };

                const triggerReload = (labelText) => {
                    if (disposed || isJumping || tryJump() || newPostLocked) return;
                    if (Date.now() - targetMs <= ACTIVE_DURATION_MS) {
                        createBadge(labelText, '#ea580c', openXSettings);
                        window.location.reload();
                    } else {
                        finishMonitor();
                    }
                };

                const monitorTimer = setInterval(() => {
                    if (disposed) return;
                    if (tryJump()) {
                        finishMonitor();
                        return;
                    }

                    if (document.hidden) {
                        createBadge('⚠️ タブを最前面にしてください', '#dc2626', openXSettings);
                    }

                    const currentCount = getPostCount();
                    if (!newPostLocked && initialCount !== null && currentCount !== null && currentCount > initialCount) {
                        newPostLocked = true;
                        if (reloadTimer) { clearTimeout(reloadTimer); reloadTimer = null; }
                        createBadge('新着検知！表示待ち...', '#16a34a', openXSettings);
                        setTimeout(() => { if (!isJumping && !disposed) newPostLocked = false; }, 2500);
                        return;
                    }
                    if (newPostLocked) return;

                    // 投稿一覧の描画完了、または「投稿0件（emptyState）」の描画完了で次リロードを予約
                    const hasContent = document.querySelectorAll('article time').length > 0 ||
                                       document.querySelector('[data-testid="emptyState"]') !== null;
                    if (hasContent && !reloadTimer) {
                        reloadTimer = setTimeout(() => {
                            triggerReload('未反映→再更新...');
                        }, 220);
                    }
                }, 30);

                // 通信遅延・読み込み詰まり時も2.2秒で必ず再更新へ進む
                const fallbackTimer = setTimeout(() => {
                    if (!disposed && !isJumping && !newPostLocked && !reloadTimer) {
                        triggerReload('遅延→再更新...');
                    }
                }, 2200);

                activeCleanup = () => {
                    disposed = true;
                    clearInterval(monitorTimer);
                    clearTimeout(fallbackTimer);
                    if (reloadTimer) clearTimeout(reloadTimer);
                    observer.disconnect();
                };
                return;
            }

            // パターンB：開始前の待機中
            if (diff < 0) {
                const waitTimer = setInterval(() => {
                    if (disposed) return;
                    const remainingMs = targetMs - Date.now();
                    const currentCount = getPostCount();
                    if (currentCount !== null) sessionStorage.setItem(STORAGE_KEY, String(currentCount));

                    if (remainingMs <= 0) {
                        clearInterval(waitTimer);
                        createBadge('時間到達！更新実行', '#2563eb', openXSettings);
                        window.location.reload();
                    } else if (document.hidden) {
                        createBadge('⚠️ タブを最前面にしてください', '#dc2626', openXSettings);
                    } else {
                        const sec = Math.ceil(remainingMs / 1000);
                        createBadge(`待機中 [${targetLabel}] あと${sec}秒 ⚙️`, 'rgba(0,0,0,0.85)', openXSettings);
                    }
                }, 30);

                activeCleanup = () => {
                    disposed = true;
                    clearInterval(waitTimer);
                };
                return;
            }

            // パターンC：監視時間外
            if (!cfg.hideBadge) {
                createBadge(`時間外 [${targetLabel}] ⚙️`, '#6b7280', openXSettings);
            } else {
                removeBadge();
            }
        }

        // XのSPA画面遷移（リロードなしのURL変化）を検知してコントローラーを再起動
        let lastUrl = window.location.href;
        setInterval(() => {
            if (window.location.href !== lastUrl) {
                lastUrl = window.location.href;
                startRouteController();
            }
        }, 200);

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startRouteController, { once: true });
        } else {
            startRouteController();
        }
    }

    // ==================== 2. Googleフォーム側処理 ====================
    if (isForm) {
        function initFormBot() {
            const FORM_CFG_KEY = 'xbot_form_config_v1';
            const defaultFormCfg = { enabled: true, optionText: '', hideBadge: false };
            const fCfg = loadJson(FORM_CFG_KEY, defaultFormCfg);

            function openFormSettings() {
                if (document.getElementById('xbot-modal-bg')) return;
                injectStyle();
                const bg = document.createElement('div');
                bg.id = 'xbot-modal-bg';
                bg.innerHTML = `
                    <div id="xbot-modal">
                        <h3>⚙️ フォーム自動選択設定</h3>
                        <label>1問目で自動選択する選択肢（完全または部分一致）</label>
                        <input type="text" id="xb-opt" placeholder="例: 東京大学落語研究会" value="${escapeAttr(fCfg.optionText)}">
                        <label class="xbot-toggle">
                            <input type="checkbox" id="xb-fen" ${fCfg.enabled ? 'checked' : ''}>
                            <span>自動選択を有効にする</span>
                        </label>
                        <label class="xbot-toggle">
                            <input type="checkbox" id="xb-fhide" ${fCfg.hideBadge ? 'checked' : ''}>
                            <span>右上のボタンを非表示にする</span>
                        </label>
                        <p class="xbot-hint">※非表示にしたあとに設定を開くには、画面の右上隅を素早く3回クリック/タップしてください。</p>
                        <div class="xbot-btns">
                            <button class="xbot-cancel" id="xb-fcancel">閉じる</button>
                            <button class="xbot-save" id="xb-fsave">保存して反映</button>
                        </div>
                    </div>
                `;
                document.body.appendChild(bg);

                document.getElementById('xb-fcancel').onclick = () => bg.remove();
                document.getElementById('xb-fsave').onclick = () => {
                    const newCfg = {
                        enabled: document.getElementById('xb-fen').checked,
                        optionText: document.getElementById('xb-opt').value.trim(),
                        hideBadge: document.getElementById('xb-fhide').checked
                    };
                    localStorage.setItem(FORM_CFG_KEY, JSON.stringify(newCfg));
                    bg.remove();
                    window.location.reload();
                };
            }

            setupCornerTrigger(openFormSettings);

            if (!fCfg.enabled || !fCfg.optionText) {
                if (!fCfg.hideBadge) {
                    createBadge(!fCfg.optionText ? '⚙️ 選択未設定' : '⚙️ 自動選択 OFF', 'rgba(30, 41, 59, 0.75)', openFormSettings);
                }
                return;
            }

            if (!fCfg.hideBadge) {
                createBadge('選択待機中... ⚙️', '#2563eb', openFormSettings);
            }

            let isSelected = false;
            let dropdownOpened = false;
            let userTouched = false;
            const markTouched = () => { userTouched = true; };
            window.addEventListener('touchstart', markTouched, { passive: true, once: true });
            window.addEventListener('wheel', markTouched, { passive: true, once: true });

            function resetScrollAndFocus() {
                if (document.activeElement && document.activeElement !== document.body) {
                    document.activeElement.blur();
                }
                if (!userTouched) {
                    window.scrollTo(0, 0);
                    requestAnimationFrame(() => { if (!userTouched) window.scrollTo(0, 0); });
                }
            }

            function markSelectedDone() {
                isSelected = true;
                resetScrollAndFocus();
                setTimeout(resetScrollAndFocus, 50);
                if (!fCfg.hideBadge) {
                    createBadge('選択完了 ⚙️', '#16a34a', openFormSettings);
                }
            }

            function selectFirstOption() {
                if (isSelected) return true;
                const blocks = document.querySelectorAll('[role="listitem"]');
                let targetBlock = null;
                for (const b of blocks) {
                    if (b.querySelector('[role="radio"], [role="checkbox"], [role="listbox"]')) {
                        targetBlock = b;
                        break;
                    }
                }
                if (!targetBlock) return false;

                const choices = targetBlock.querySelectorAll('[role="radio"], [role="checkbox"]');
                if (choices.length > 0) {
                    for (const c of choices) {
                        const val = (c.getAttribute('data-value') || '') + ' ' + (c.innerText || c.getAttribute('aria-label') || '');
                        if (val.includes(fCfg.optionText)) {
                            if (c.getAttribute('aria-checked') === 'true') {
                                markSelectedDone();
                                return true;
                            }
                            c.click();
                            resetScrollAndFocus();
                            return false;
                        }
                    }
                    return false;
                }

                const listbox = targetBlock.querySelector('[role="listbox"]');
                if (listbox) {
                    if (listbox.innerText.includes(fCfg.optionText)) {
                        markSelectedDone();
                        return true;
                    }
                    if (!dropdownOpened) {
                        dropdownOpened = true;
                        listbox.click();
                        resetScrollAndFocus();
                        setTimeout(() => {
                            for (const opt of document.querySelectorAll('[role="option"]')) {
                                if ((opt.getAttribute('data-value') || opt.innerText || '').includes(fCfg.optionText)) {
                                    opt.click();
                                    markSelectedDone();
                                    break;
                                }
                            }
                        }, 120);
                    }
                }
                return false;
            }

            let elapsed = 0;
            const timer = setInterval(() => {
                elapsed += 150;
                selectFirstOption();
                if (elapsed >= 5000) clearInterval(timer);
            }, 150);
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initFormBot, { once: true });
        } else {
            initFormBot();
        }
    }
})();
