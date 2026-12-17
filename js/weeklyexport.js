    // ===================== 주간보고 엑셀 내보내기 =====================
    // 주간보고 탭에서 보고 있는 주의 운영별 기록을 보고서 형식의 .xlsx 한 장으로 저장한다.
    // 칸: 파트 · 대분류(그 주 기준 상태) · 담당자 · 운영 · 내용 · 시작 · 종료 · 소요시간(분) · 비고(날짜별 메모)
    // 라이브러리 없이 xlsx(=XML 파일 몇 개를 묶은 zip)를 직접 만든다.

    const STORAGE_KEY_WEEKLY_EXPORT = 'wt_minimal_weekly_export_v1'; // { part, owner }

    function getWeeklyExportSettings() {
        try { return { part: '', owner: '', ...(JSON.parse(localStorage.getItem(STORAGE_KEY_WEEKLY_EXPORT)) || {}) }; }
        catch (e) { return { part: '', owner: '' }; }
    }

    // 주간보고 탭에서 보고 있는 주 (월~일)
    function currentWeekRange() {
        const d = new Date(currentWeekDate); d.setHours(0, 0, 0, 0);
        const day = d.getDay() || 7;
        const mon = new Date(d); mon.setDate(d.getDate() - day + 1);
        const sun = new Date(d); sun.setDate(d.getDate() - day + 7);
        return { from: dateToIso(mon), to: dateToIso(sun), label: getWeekOfMonthStr(d) };
    }

    // 비고: 날짜 한 줄 + 그날 메모. 하위 항목은 「- 」, 그 아래는 「  - 」. 날짜 사이는 빈 줄
    function weeklyNoteText(logs) {
        const byDate = {};
        logs.forEach(l => { (byDate[l.date] || (byDate[l.date] = [])).push(...(l.bullets || [])); });
        return Object.keys(byDate).sort().map(date => {
            const seen = new Set();
            const lines = byDate[date].filter(b => {
                const key = String(b).trim();
                if (!key || seen.has(key)) return false;
                seen.add(key); return true;
            }).map(b => {
                const level = (String(b).match(/^\t*/) || [''])[0].length;
                const text = String(b).replace(/^\t+/, '').trim();
                return level === 0 ? text : `${'  '.repeat(level - 1)}- ${text}`;
            });
            return [date, ...lines].join('\n');
        }).join('\n\n');
    }

    // 내보낼 행: 주간보고 화면과 같은 운영 · 같은 순서
    function buildWeeklyExportRows(range, settings) {
        const presets = getPresets().filter(p => p.status !== 'deleted');
        const history = getHistory();
        const weekHistory = history.filter(h => h.date >= range.from && h.date <= range.to);
        const jobs = sortJobsForWeekly(presets.map(p => ({ ...p, status: getStatusAsOfDate(p, range.to) })), range.from);
        return jobs.map(job => {
            const logs = weekHistory.filter(h => h.jobId === job.id);
            const ms = logs.reduce((a, h) => a + (h.durationMs || 0), 0);
            if (!ms) return null;
            const original = presets.find(p => p.id === job.id) || job;
            const isAdmin = job.status === 'admin';
            const isDone = job.status === 'completed';
            return {
                part: settings.part, status: (STATUS_PILL_INFO[job.status] || STATUS_PILL_INFO.active).label, done: isDone,
                owner: settings.owner, opsCode: job.opsCode || '', opsName: job.opsName || '',
                start: isAdmin ? '-' : (getEffectiveStartDate(original, history) || '-'),
                end: isDone ? (original.endDate || getLastRecordDate(job.id, history) || '-') : '-',
                minutes: Math.round(ms / 60000),
                note: weeklyNoteText(logs),
            };
        }).filter(Boolean);
    }

    // ---------- 창 ----------
    function openWeeklyExport() {
        const range = currentWeekRange();
        const s = getWeeklyExportSettings();
        document.getElementById('weeklyExportPart').value = s.part;
        document.getElementById('weeklyExportOwner').value = s.owner;
        const rows = buildWeeklyExportRows(range, s);
        document.getElementById('weeklyExportSummary').textContent =
            `${range.label} (${range.from} ~ ${range.to}) · 운영 ${rows.length}개 · ${rows.reduce((a, r) => a + r.minutes, 0)}분`;
        document.getElementById('weeklyExportBtn').disabled = !rows.length;
        openModal('weeklyExportModal');
    }

    function runWeeklyExport() {
        const settings = {
            part: document.getElementById('weeklyExportPart').value.trim(),
            owner: document.getElementById('weeklyExportOwner').value.trim(),
        };
        localStorage.setItem(STORAGE_KEY_WEEKLY_EXPORT, JSON.stringify(settings));
        const range = currentWeekRange();
        const rows = buildWeeklyExportRows(range, settings);
        if (!rows.length) { showToast('이 주에는 내보낼 기록이 없습니다'); return; }
        const blob = buildWeeklyXlsx(rows, range.label);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = `주간보고_${range.from}_${range.to}.xlsx`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        closeModal('weeklyExportModal');
        showToast('엑셀 파일로 내보냈습니다');
    }

    // ---------- xlsx 만들기 ----------
    const xmlEsc = (s) => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

    // 셀 서식 번호 (styles.xml의 cellXfs 순서)
    const XF = { header: 1, center: 2, text: 3, note: 4, done: 5 };
    const WEEKLY_COLUMNS = [
        { title: '파트', width: 9, key: 'part', xf: XF.center },
        { title: '대분류', width: 9, key: 'status', xf: XF.center },
        { title: '담당자', width: 9, key: 'owner', xf: XF.center },
        { title: '운영', width: 9, key: 'opsCode', xf: XF.center },
        { title: '내용', width: 60, key: 'opsName', xf: XF.text },
        { title: '시작', width: 12, key: 'start', xf: XF.center },
        { title: '종료', width: 12, key: 'end', xf: XF.center },
        { title: '소요시간', width: 10, key: 'minutes', xf: XF.center, num: true },
        { title: '비고', width: 80, key: 'note', xf: XF.note },
    ];

    // 줄바꿈 칸이 잘리지 않게 행 높이를 대략 계산 (한글은 두 칸 폭으로 셈)
    function estimateLines(text, width) {
        const cap = Math.max(1, width * 1.1);
        return String(text).split('\n').reduce((n, line) => {
            let w = 0; for (const ch of line) w += ch.charCodeAt(0) > 0x2E80 ? 2 : 1;
            return n + Math.max(1, Math.ceil(w / cap));
        }, 0);
    }

    function buildWeeklyXlsx(rows, sheetLabel) {
        const colLetter = (i) => String.fromCharCode(65 + i);
        const cell = (ref, value, xf, num) => num
            ? `<c r="${ref}" s="${xf}"><v>${Number(value) || 0}</v></c>`
            : `<c r="${ref}" s="${xf}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(value)}</t></is></c>`;

        const header = `<row r="1" ht="20" customHeight="1">${WEEKLY_COLUMNS.map((c, i) => cell(`${colLetter(i)}1`, c.title, XF.header)).join('')}</row>`;
        const body = rows.map((r, ri) => {
            const n = ri + 2;
            const lines = Math.max(...WEEKLY_COLUMNS.map(c => (c.xf === XF.text || c.xf === XF.note) ? estimateLines(r[c.key], c.width) : 1));
            const ht = Math.max(20, lines * 15 + 4);
            return `<row r="${n}" ht="${ht}" customHeight="1">${WEEKLY_COLUMNS.map((c, i) =>
                cell(`${colLetter(i)}${n}`, r[c.key], c.key === 'status' && r.done ? XF.done : c.xf, c.num)).join('')}</row>`;
        }).join('');

        const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="16.5"/>
<cols>${WEEKLY_COLUMNS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join('')}</cols>
<sheetData>${header}${body}</sheetData>
<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;

        const font = (extra) => `<font>${extra}<sz val="10"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>`;
        const thin = '<left style="thin"><color rgb="FF000000"/></left><right style="thin"><color rgb="FF000000"/></right><top style="thin"><color rgb="FF000000"/></top><bottom style="thin"><color rgb="FF000000"/></bottom><diagonal/>';
        const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3">${font('')}${font('<b/>')}${font('<color rgb="FFFF0000"/>')}</fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${thin}</border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

        // 시트 이름에 쓸 수 없는 글자 제거 (31자 제한)
        const sheetName = xmlEsc(String(sheetLabel || '주간보고').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
        const files = {
            '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
            '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
            'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
            'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
            'xl/styles.xml': styles,
            'xl/worksheets/sheet1.xml': sheet,
        };
        return new Blob([buildZip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }

    // ---------- zip (압축 없이 묶기) ----------
    const CRC_TABLE = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
        return t;
    })();
    function crc32(bytes) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function buildZip(files) {
        const enc = new TextEncoder();
        const now = new Date();
        const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
        const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        const parts = []; const central = []; let offset = 0;
        Object.entries(files).forEach(([name, text]) => {
            const nameBytes = enc.encode(name); const data = enc.encode(text); const crc = crc32(data);
            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(8, 0, true);
            local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true); local.setUint32(14, crc, true);
            local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, nameBytes.length, true); local.setUint16(28, 0, true);
            const cen = new DataView(new ArrayBuffer(46));
            cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
            cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true); cen.setUint32(16, crc, true);
            cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, nameBytes.length, true);
            cen.setUint16(30, 0, true); cen.setUint16(32, 0, true); cen.setUint16(34, 0, true); cen.setUint16(36, 0, true); cen.setUint32(38, 0, true); cen.setUint32(42, offset, true);
            parts.push(new Uint8Array(local.buffer), nameBytes, data);
            central.push(new Uint8Array(cen.buffer), nameBytes);
            offset += 30 + nameBytes.length + data.length;
        });
        const centralSize = central.reduce((a, b) => a + b.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
        end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
        return new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
    }
