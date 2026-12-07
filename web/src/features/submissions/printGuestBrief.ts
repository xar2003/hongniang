import { MEMBER_TIER_LABELS, type SubmissionItem } from '@/types';

function escapeHtml(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getDesensitizedName(detail: SubmissionItem): string {
  const surname = (detail.fullName || '').trim().slice(0, 1) || '某';
  const honorific =
    detail.guestHonorific?.trim() || (detail.gender === 'male' ? '先生' : '女士');
  const base = `${surname}${honorific}`;
  const nickname = detail.guestNickname?.trim();
  if (nickname && nickname !== base) {
    return `${base}（${nickname}）`;
  }
  return base;
}

function formatPrintDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function printDesensitizedGuestBrief(
  detail: SubmissionItem,
  photoUrl?: string,
  orgName = '非诚勿扰婚恋'
): boolean {
  const win = window.open('', '_blank', 'width=820,height=980');
  if (!win) return false;

  const displayName = getDesensitizedName(detail);
  const genderLabel = detail.gender === 'male' ? '男' : '女';
  const ageText = detail.age
    ? `${detail.age}岁${detail.birthYear ? `（${detail.birthYear}年）` : ''}`
    : detail.birthYear
      ? `${detail.birthYear}年生`
      : '面议';
  const bodyText = [
    detail.heightCm ? `${detail.heightCm} cm` : '-',
    detail.weightKg ? `${detail.weightKg} kg` : '-',
  ].join(' / ');
  const housingCarText = [detail.housingStatus || '-', detail.carStatus || '-'].join(' · ');

  const isActiveVip =
    detail.memberStatus === 'active' || detail.memberStatus === 'expiring_soon';
  const vipBadgeHtml =
    isActiveVip && detail.memberTier && detail.memberTier !== 'free'
      ? `<span class="badge badge-vip">👑 ${escapeHtml(MEMBER_TIER_LABELS[detail.memberTier])}</span>`
      : '';
  const verifiedBadgeHtml = detail.idCardVerifiedFormat
    ? `<span class="badge badge-ok">✓ 身份信息已核验</span>`
    : '';
  const guestCodeHtml = detail.guestCode
    ? `<span class="badge badge-code">${escapeHtml(detail.guestCode)}</span>`
    : '';

  const tags = (detail.guestTags || []).filter((t) => t.trim());
  const tagsHtml = tags.length
    ? `<div class="tag-row">${tags.map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('')}</div>`
    : '';

  const soul = detail.soulProfile;
  const hasSoul = Boolean(
    soul &&
      (soul.mbti ||
        soul.lovePace ||
        soul.bio ||
        (soul.lifestyle && soul.lifestyle.length) ||
        (soul.hobbies && soul.hobbies.length))
  );

  const soulSectionHtml = hasSoul
    ? `
      <section class="card">
        <div class="section-title">性格特质与生活画像</div>
        <div class="soul-grid">
          ${soul.mbti ? `<div><span class="label">MBTI 性格：</span><strong>${escapeHtml(soul.mbti)}</strong></div>` : ''}
          ${soul.lovePace ? `<div><span class="label">恋爱节奏：</span><strong>${escapeHtml(soul.lovePace)}</strong></div>` : ''}
        </div>
        ${
          soul.lifestyle?.length
            ? `<div class="soul-line"><span class="label">生活习惯：</span>${soul.lifestyle
                .map((x) => `<span class="chip">${escapeHtml(x)}</span>`)
                .join('')}</div>`
            : ''
        }
        ${
          soul.hobbies?.length
            ? `<div class="soul-line"><span class="label">兴趣爱好：</span>${soul.hobbies
                .map((x) => `<span class="chip">${escapeHtml(x)}</span>`)
                .join('')}</div>`
            : ''
        }
        ${
          soul.bio
            ? `<div class="bio-box"><span class="label">自我介绍：</span><p>${escapeHtml(soul.bio)}</p></div>`
            : ''
        }
      </section>
    `
    : '';

  const safePhotoSrc = photoUrl && /^(data:image\/|blob:|https?:\/\/|\/)/i.test(photoUrl)
    ? escapeHtml(photoUrl)
    : '';
  const photoBlockHtml = safePhotoSrc
    ? `<div class="photo-box"><img id="brief-photo" src="${safePhotoSrc}" alt="嘉宾脱敏生活照" /></div>`
    : `<div class="photo-box photo-placeholder">暂无公开展示照<br/><span>（仅红娘核验原档）</span></div>`;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(orgName)} · 线下约见脱敏简报 ${escapeHtml(detail.guestCode || '')}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 15mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
      color: #1e293b;
      background: #f8fafc;
      line-height: 1.55;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      position: relative;
      max-width: 760px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 26px 28px 22px;
      overflow: hidden;
    }
    .watermark {
      position: fixed;
      inset: 0;
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 0;
    }
    .watermark span {
      transform: rotate(-28deg);
      font-size: 28px;
      font-weight: 700;
      letter-spacing: 6px;
      color: rgba(159, 18, 57, 0.065);
      white-space: nowrap;
      user-select: none;
    }
    .content { position: relative; z-index: 1; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #9f1239;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 800; color: #9f1239; letter-spacing: 0.5px; }
    .subtitle { font-size: 12px; color: #64748b; margin-top: 3px; }
    .meta-right { text-align: right; font-size: 12px; color: #475569; }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; justify-content: flex-end; }
    .badge {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .badge-code { background: #0f172a; color: #ffffff; font-family: ui-monospace, monospace; }
    .badge-vip { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
    .badge-ok { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    .hero {
      display: grid;
      grid-template-columns: 168px 1fr;
      gap: 18px;
      margin-bottom: 16px;
      align-items: start;
    }
    .photo-box {
      width: 168px;
      height: 214px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .photo-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .photo-placeholder {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      font-size: 12px;
      color: #94a3b8;
      padding: 12px;
    }
    .photo-placeholder span { font-size: 11px; margin-top: 4px; }
    .guest-title { font-size: 21px; font-weight: 800; color: #0f172a; margin: 0 0 8px; }
    .tag-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
    .chip {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      background: #fff1f2;
      color: #9f1239;
      border: 1px solid #fecdd3;
      font-size: 11px;
      font-weight: 600;
      margin-right: 4px;
      margin-bottom: 4px;
    }
    .specs {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    .specs td {
      padding: 6px 8px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
    }
    .specs td.k {
      width: 18%;
      background: #f8fafc;
      color: #64748b;
      font-weight: 600;
      white-space: nowrap;
    }
    .specs td.v { width: 32%; color: #0f172a; font-weight: 500; }
    .card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
      background: #ffffff;
    }
    .section-title {
      font-size: 13px;
      font-weight: 800;
      color: #9f1239;
      margin-bottom: 8px;
      padding-left: 8px;
      border-left: 3px solid #d97706;
    }
    .label { color: #64748b; font-weight: 600; font-size: 12px; }
    .soul-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12.5px; margin-bottom: 6px; }
    .soul-line { font-size: 12px; margin-top: 4px; }
    .bio-box { margin-top: 8px; padding: 8px 10px; background: #f8fafc; border-radius: 8px; font-size: 12.5px; }
    .bio-box p, .expect-text { margin: 4px 0 0; white-space: pre-wrap; color: #334155; font-size: 12.5px; }
    .notes-box {
      border: 1px dashed #cbd5e1;
      border-radius: 10px;
      padding: 12px 14px;
      background: #fffdfb;
      margin-bottom: 14px;
    }
    .notes-meta {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      font-size: 12px;
      color: #475569;
      margin-bottom: 10px;
    }
    .write-line {
      height: 26px;
      border-bottom: 1px solid #cbd5e1;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #94a3b8;
      border-top: 1px solid #e2e8f0;
      padding-top: 10px;
    }
    .print-bar {
      max-width: 760px;
      margin: 0 auto 12px;
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .btn-print {
      padding: 7px 16px;
      border: none;
      border-radius: 8px;
      background: #9f1239;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .print-bar { display: none !important; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn-print" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>
  <div class="sheet">
    <div class="watermark"><span>仅限内部红娘线下约见参考 · 严禁外传</span></div>
    <div class="content">
      <header class="header">
        <div>
          <div class="brand">${escapeHtml(orgName)} · 线下约见脱敏档案简报</div>
          <div class="subtitle">本简报已做严格脱敏处理（隐藏真实姓名、完整手机号、微信号及身份证号）</div>
        </div>
        <div class="meta-right">
          <div>打印日期：${escapeHtml(formatPrintDate())}</div>
          <div class="badges">${guestCodeHtml}${vipBadgeHtml}${verifiedBadgeHtml}</div>
        </div>
      </header>

      <section class="hero">
        ${photoBlockHtml}
        <div>
          <h1 class="guest-title">${escapeHtml(displayName)}</h1>
          ${tagsHtml}
          <table class="specs">
            <tr>
              <td class="k">性别 / 年龄</td>
              <td class="v">${escapeHtml(genderLabel)} · ${escapeHtml(ageText)}</td>
              <td class="k">身高 / 体重</td>
              <td class="v">${escapeHtml(bodyText)}</td>
            </tr>
            <tr>
              <td class="k">最高学历</td>
              <td class="v">${escapeHtml(detail.education || '-')}</td>
              <td class="k">从事职业</td>
              <td class="v">${escapeHtml(detail.occupation || '-')}</td>
            </tr>
            <tr>
              <td class="k">年收入范围</td>
              <td class="v">${escapeHtml(detail.annualIncome || '-')}</td>
              <td class="k">婚姻状况</td>
              <td class="v">${escapeHtml(detail.maritalStatus || '-')}</td>
            </tr>
            <tr>
              <td class="k">现居城市</td>
              <td class="v">${escapeHtml(detail.city || '-')}</td>
              <td class="k">房车情况</td>
              <td class="v">${escapeHtml(housingCarText)}</td>
            </tr>
            <tr>
              <td class="k">脱敏联络号</td>
              <td class="v">${escapeHtml(detail.phoneMasked || '由专属红娘代联')}</td>
              <td class="k">归属红娘</td>
              <td class="v">${escapeHtml(detail.ownerMatchmakerName || '专属红娘')}</td>
            </tr>
          </table>
        </div>
      </section>

      ${soulSectionHtml}

      <section class="card">
        <div class="section-title">择偶期望</div>
        <p class="expect-text">${escapeHtml(detail.partnerExpectation || '面议，期待三观契合、真诚相待的另一半。')}</p>
      </section>

      <section class="notes-box">
        <div class="section-title">线下约见手写记录区（红娘内部留存）</div>
        <div class="notes-meta">
          <div>约见时间：______ 年 ____ 月 ____ 日 ____:____</div>
          <div>约见地点：____________________________</div>
          <div>意向对象编号：FC-______________________</div>
          <div>接待红娘签字：________________________</div>
        </div>
        <div class="label">双方约见反馈与后续推进记录：</div>
        <div class="write-line"></div>
        <div class="write-line"></div>
        <div class="write-line"></div>
        <div class="write-line"></div>
      </section>

      <footer class="footer">
        <span>保密声明：仅限内部红娘线下约见参考 · 严禁外传或拍照外泄</span>
        <span>${escapeHtml(orgName)} · ${escapeHtml(detail.guestCode || `#${detail.id}`)}</span>
      </footer>
    </div>
  </div>
  <script>
    (function () {
      var printed = false;
      function triggerPrint() {
        if (printed) return;
        printed = true;
        setTimeout(function () { window.focus(); window.print(); }, 180);
      }
      var img = document.getElementById('brief-photo');
      if (img && !img.complete) {
        img.addEventListener('load', triggerPrint);
        img.addEventListener('error', triggerPrint);
        setTimeout(triggerPrint, 1200);
      } else {
        window.addEventListener('load', triggerPrint);
        setTimeout(triggerPrint, 250);
      }
    })();
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
