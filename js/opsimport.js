    // ===================== 운영 불러오기 (운영 게시판 → TimeLog) =====================
    // ① 즐겨찾기 「운영→TimeLog」를 운영 게시판 목록 화면에서 누르면, 화면의 목록을 읽어 클립보드에 복사한다.
    // ② TimeLog 「운영 불러오기」 창에 붙여 넣으면 이미 있는 운영번호는 빼고 새 운영만 골라 추가한다.
    // 게시판 칸은 머리글 글자(운영본부작업 · 제목 · 작업번호 …)로 찾으므로 칸 순서가 바뀌어도 된다.

    const OPS_IMPORT_PREFIX = 'TIMELOG_OPS:';

    // ---------- 게시판 표 읽기 (즐겨찾기 · 붙여넣은 표 공용) ----------
    // docs: 문서 목록. 머리글 글자로 칸을 찾고, 운영번호가 숫자인 줄만 모은다.
    function TIMELOG_OPS_EXTRACT(docs) {
        var HEAD = { ops: '운영본부작업', date: '일자', status: '진행상태', title: '제목', taskCode: '작업번호', taskName: '작업명', writer: '작성자명', pic: '담당자명', due: '작업완료 요청일', end: '작업완료일' };
        var clean = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
        var rows = [], seen = {};
        docs.forEach(function (d) {
            var idx = null;
            d.querySelectorAll('tr').forEach(function (tr) {
                if (idx) return;
                var cells = tr.children, map = {};
                for (var i = 0; i < cells.length; i++) {
                    var t = clean(cells[i].textContent);
                    Object.keys(HEAD).forEach(function (k) { if (t === HEAD[k] && map[k] == null) map[k] = i; });
                }
                if (map.ops != null && map.title != null) idx = map;
            });
            if (!idx) return;
            d.querySelectorAll('tr').forEach(function (tr) {
                var cells = tr.children;
                if (cells.length <= idx.title) return;
                var cell = function (k) { return idx[k] == null ? '' : clean(cells[idx[k]] && cells[idx[k]].textContent); };
                var ops = cell('ops');
                if (!/^\d+$/.test(ops) || seen[ops]) return;
                seen[ops] = 1;
                // 제목: 앞의 분류 라벨과 끝의 댓글 수 [n] 는 뺀다
                var tc = cells[idx.title], title = '', labels = [];
                if (tc) {
                    var parts = [];
                    tc.querySelectorAll('span').forEach(function (sp) {
                        if (/\blabel\b/.test(sp.className)) { labels.push(clean(sp.textContent)); return; }
                        if (sp.children.length || /\btext-bold\b/.test(sp.className)) return;
                        parts.push(sp.textContent);
                    });
                    title = clean(parts.join(' ')) || clean(tc.textContent);
                }
                title = title.replace(/\s*\[\d+\]\s*$/, '');
                rows.push({ ops: ops, date: cell('date'), status: cell('status'), title: title, labels: labels, taskCode: cell('taskCode'), taskName: cell('taskName'), writer: cell('writer'), pic: cell('pic'), due: cell('due'), end: cell('end') });
            });
        });
        return rows;
    }

    // ---------- 게시판 화면에서 실행되는 코드 (즐겨찾기) ----------
    // 즐겨찾기를 누른 순간에는 클립보드 쓰기가 막히는 경우가 많아서, 안내창의 「복사하기」 버튼을 한 번 더 누르게 한다.
    function TIMELOG_OPS_GRAB(extract) {
        var PREFIX = 'TIMELOG_OPS:';
        var docs = [];
        (function walk(w) { try { docs.push(w.document); for (var i = 0; i < w.frames.length; i++) walk(w.frames[i]); } catch (e) { } })(window);
        var rows = extract(docs);
        var old = document.getElementById('__timelog_ops_box'); if (old) old.remove();
        var box = document.createElement('div');
        box.id = '__timelog_ops_box';
        box.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;width:300px;background:#fff;color:#0f172a;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.2);padding:16px;font:13px/1.5 sans-serif';
        document.body.appendChild(box);
        var close = function () { box.remove(); };
        if (!rows.length) {
            box.innerHTML = '<b style="font-size:14px">운영→TimeLog</b><div style="margin:6px 0 10px;color:#b91c1c">운영 목록을 찾지 못했어요. 운영 게시판의 목록 화면에서 눌러 주세요.</div><div style="text-align:right"><a href="#" style="color:#888;font-size:12px">닫기</a></div>';
            box.querySelector('a').onclick = function (e) { e.preventDefault(); close(); };
            return;
        }
        // 게시판 페이지가 Array.prototype.toJSON을 바꿔 두면 배열이 문자열로 한 번 더 감싸지므로 잠시 치워 둔다
        var ap = Array.prototype, hadToJSON = Object.prototype.hasOwnProperty.call(ap, 'toJSON'), toJSON = ap.toJSON;
        if (hadToJSON) delete ap.toJSON;
        var text;
        try { text = PREFIX + JSON.stringify({ v: 1, rows: rows }); } finally { if (hadToJSON) ap.toJSON = toJSON; }
        box.innerHTML = '<b style="font-size:14px">운영→TimeLog</b><div data-m style="margin:6px 0 10px">운영 ' + rows.length + '건을 찾았어요. 아래 버튼을 눌러 복사하세요.</div><button data-b style="width:100%;padding:9px;border:0;border-radius:6px;background:#0f172a;color:#fff;font:inherit;font-weight:700;cursor:pointer">복사하기</button><textarea data-t readonly style="display:none;width:100%;height:42px;margin-top:8px;box-sizing:border-box;font:inherit;font-size:11px;border:1px solid #ccc;border-radius:6px;padding:6px;resize:none"></textarea><div style="text-align:right;margin-top:4px"><a data-x href="#" style="color:#888;font-size:12px">닫기</a></div>';
        var msg = box.querySelector('[data-m]'), btn = box.querySelector('[data-b]'), ta = box.querySelector('[data-t]');
        box.querySelector('[data-x]').onclick = function (e) { e.preventDefault(); close(); };
        var done = function () {
            msg.innerHTML = '<b style="color:#15803d">복사했어요 ✓</b><br>TimeLog 「운영 불러오기」에서 붙여 넣으세요.';
            btn.style.display = 'none'; ta.style.display = 'none';
            setTimeout(close, 4000);
        };
        var manual = function () {
            // 마지막 방법: 글을 선택해 두고 직접 Ctrl+C
            ta.value = text; ta.style.display = 'block'; ta.focus(); ta.select();
            var ok = false; try { ok = document.execCommand('copy'); } catch (e) { }
            if (ok) { done(); return; }
            msg.innerHTML = '자동 복사가 막혔어요. 아래 칸이 선택된 상태에서 <b>Ctrl+C</b>를 눌러 주세요.';
            ta.oncopy = function () { setTimeout(done, 0); };
        };
        btn.onclick = function () {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, manual);
            else manual();
        };
    }

    function buildOpsBookmarklet() {
        return 'javascript:' + encodeURIComponent(`(${TIMELOG_OPS_GRAB.toString()})(${TIMELOG_OPS_EXTRACT.toString()});void 0;`);
    }

    // ---------- TimeLog 쪽 ----------
    let opsImportRows = [];      // 붙여 넣은 게시판 행
    let opsImportPicked = {};    // 운영번호 → 추가할지

    const toIsoDate = (s) => { const m = String(s || '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
    const opsImportStatus = (s) => /완료/.test(s) ? 'completed' : /중단/.test(s) ? 'suspended' : 'active';

    function getOpsImportOwner() {
        const el = document.getElementById('opsImportOwner');
        return el ? el.value.trim() : '';
    }

    function openOpsImport() {
        document.getElementById('opsBookmarkLink').setAttribute('href', buildOpsBookmarklet());
        document.getElementById('opsImportOwner').value = getWeeklyExportSettings().owner || '';
        opsImportRows = []; opsImportPicked = {};
        document.getElementById('opsImportPaste').value = '';
        renderOpsImportList();
        openModal('opsImportModal');
    }

    // 붙여 넣은 글 → 행 목록
    function parseOpsImport(text) {
        const s = String(text || '').trim();
        const i = s.indexOf(OPS_IMPORT_PREFIX);
        if (i < 0) return null;
        try {
            const data = JSON.parse(s.slice(i + OPS_IMPORT_PREFIX.length));
            // rows가 문자열로 한 번 더 감싸져 온 경우(게시판 페이지의 toJSON 영향)도 풀어서 읽는다
            let rows = data.rows;
            if (typeof rows === 'string') rows = JSON.parse(rows);
            return Array.isArray(rows) ? rows.filter(r => r && /^\d+$/.test(String(r.ops))) : null;
        } catch (e) { return null; }
    }

    // 게시판 표를 직접 드래그해 복사한 경우 (HTML 표 또는 탭으로 나뉜 글)
    function parseOpsTable(html, text) {
        if (html && /<t[dh][\s>]/i.test(html)) {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const rows = TIMELOG_OPS_EXTRACT([doc]);
            if (rows.length) return rows;
        }
        if (text && text.includes('\t')) {
            const table = '<table>' + text.split(/\r?\n/).map(line => '<tr>' + line.split('\t').map(c => `<td>${escapeHtml(c)}</td>`).join('') + '</tr>').join('') + '</table>';
            const rows = TIMELOG_OPS_EXTRACT([new DOMParser().parseFromString(table, 'text/html')]);
            if (rows.length) return rows;
        }
        return null;
    }

    function pasteOpsImportEvent(e) {
        const cd = e.clipboardData;
        if (!cd) return;
        e.preventDefault();
        const text = cd.getData('text/plain'), html = cd.getData('text/html');
        const rows = parseOpsImport(text) || parseOpsTable(html, text);
        if (rows) applyOpsImportRows(rows); else showOpsImportError(text);
    }

    function showOpsImportError(text) {
        const head = String(text || '').trim().slice(0, 30);
        showToast(head ? `운영 목록이 아니에요 (붙여 넣은 내용: ${head}…). 게시판 안내창의 「복사하기」를 눌렀는지 확인해 주세요` : '클립보드가 비어 있어요. 게시판 안내창의 「복사하기」를 눌러 주세요');
    }

    function loadOpsImportText(text) {
        const rows = parseOpsImport(text) || parseOpsTable('', text);
        if (!rows) { showOpsImportError(text); return; }
        applyOpsImportRows(rows);
    }

    function applyOpsImportRows(rows) {
        opsImportRows = rows;
        const have = new Set(getPresets().filter(p => p.status !== 'deleted').map(p => String(p.opsCode || '').trim()));
        opsImportPicked = {};
        rows.forEach(r => { opsImportPicked[r.ops] = !have.has(String(r.ops)); });
        renderOpsImportList();
    }

    async function pasteOpsImport() {
        try {
            let text = '', html = '';
            if (navigator.clipboard.read) {
                try {
                    for (const item of await navigator.clipboard.read()) {
                        if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
                        if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
                    }
                } catch (e) { text = await navigator.clipboard.readText(); }
            } else text = await navigator.clipboard.readText();
            const rows = parseOpsImport(text) || parseOpsTable(html, text);
            if (rows) applyOpsImportRows(rows); else showOpsImportError(text);
        }
        catch (e) { showToast('클립보드를 읽지 못했어요. 아래 칸을 누르고 Ctrl+V 해 주세요'); document.getElementById('opsImportPaste').focus(); }
    }

    function renderOpsImportList() {
        const list = document.getElementById('opsImportList');
        const btn = document.getElementById('opsImportBtn');
        if (!opsImportRows.length) {
            list.innerHTML = '<div class="ops-import-empty">아직 붙여 넣은 목록이 없어요</div>';
            btn.disabled = true; btn.textContent = '추가';
            return;
        }
        const owner = getOpsImportOwner();
        const have = new Set(getPresets().filter(p => p.status !== 'deleted').map(p => String(p.opsCode || '').trim()));
        const mine = opsImportRows.filter(r => !owner || r.pic === owner);
        const hiddenCount = opsImportRows.length - mine.length;
        const fresh = mine.filter(r => !have.has(String(r.ops)));
        const dup = mine.filter(r => have.has(String(r.ops)));
        const rowHtml = (r, exists) => `
            <label class="ops-import-row ${exists ? 'is-dup' : ''}">
                <input type="checkbox" ${exists ? 'disabled' : (opsImportPicked[r.ops] ? 'checked' : '')} onchange="opsImportPicked['${r.ops}'] = this.checked; updateOpsImportBtn()">
                <span class="ops-import-main">
                    <span class="ops-import-title"><b>${escapeHtml(r.ops)}</b> ${escapeHtml(r.title)}</span>
                    <span class="ops-import-meta">${escapeHtml(r.status || '')}${r.taskCode ? ` · 작업 ${escapeHtml(r.taskCode)} ${escapeHtml(r.taskName || '')}` : ''}${exists ? ' · <em>이미 있음</em>' : ''}</span>
                </span>
            </label>`;
        list.innerHTML =
            `<div class="ops-import-summary">새 운영 ${fresh.length}개 · 이미 있음 ${dup.length}개${hiddenCount ? ` · 담당자가 다른 글 ${hiddenCount}개 숨김` : ''}</div>` +
            fresh.map(r => rowHtml(r, false)).join('') + dup.map(r => rowHtml(r, true)).join('');
        updateOpsImportBtn();
    }

    function opsImportTargets() {
        const owner = getOpsImportOwner();
        const have = new Set(getPresets().filter(p => p.status !== 'deleted').map(p => String(p.opsCode || '').trim()));
        return opsImportRows.filter(r => (!owner || r.pic === owner) && !have.has(String(r.ops)) && opsImportPicked[r.ops]);
    }

    function updateOpsImportBtn() {
        const n = opsImportTargets().length;
        const btn = document.getElementById('opsImportBtn');
        btn.disabled = !n; btn.textContent = n ? `${n}개 추가` : '추가';
    }

    function runOpsImport() {
        const targets = opsImportTargets();
        if (!targets.length) return;
        const presets = getPresets();
        const history = getHistory();
        let id = Date.now();
        targets.forEach(r => {
            const status = opsImportStatus(r.status);
            const nid = id++;
            presets.push({
                id: nid, status, color: getRandomColor(), isCustomColor: false,
                opsCode: String(r.ops), opsName: r.title || '', taskCode: r.taskCode || '', taskName: r.taskName || '', erpBizz: '',
                startDate: '', // 첫 기록일로 자동 표시
                endDate: status === 'completed' ? (toIsoDate(r.end) || getLastRecordDate(nid, history) || toIsoDate(r.date) || getTodayIso()) : '',
            });
        });
        savePresets(presets);
        // 담당자 이름은 주간보고 내보내기와 같이 쓴다
        const owner = getOpsImportOwner();
        if (owner) {
            const s = getWeeklyExportSettings();
            if (s.owner !== owner) localStorage.setItem(STORAGE_KEY_WEEKLY_EXPORT, JSON.stringify({ ...s, owner }));
        }
        closeModal('opsImportModal');
        renderAll();
        showToast(`운영 ${targets.length}개를 추가했습니다`);
    }

    async function copyOpsBookmarklet() {
        try {
            await copyTextToClipboard(buildOpsBookmarklet());
            showToast('주소를 복사했습니다. 새 즐겨찾기의 URL 칸에 붙여 넣으세요');
        } catch (e) { showToast('복사하지 못했습니다'); }
    }
