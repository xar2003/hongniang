import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import type { SQLInputValue } from 'node:sqlite';
import archiver from 'archiver';
import ExcelJS from 'exceljs';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { fenToYuan, parseExtraAnswers } from '../../db/mappers.js';
import { normalizeDateEnd, normalizeDateStart, VALID_STATUSES } from '../../db/submissions.js';
import { getMemberTierDisplayLabel } from '../../services/membershipState.js';
import type { SubmissionRow, SubmissionStatus } from '../../types.js';
import { decryptPii } from '../../utils/crypto.js';
import { resolveUploadPath } from '../../utils/image.js';

const STATUS_ZH_LABELS: Record<SubmissionStatus, string> = {
  new: '新提交',
  verified: '已核实有效',
  matched: '跟进/匹配中',
  deal: '已成交',
  settled: '已结提成',
  invalid: '无效作废',
};

function sanitizeZipSegment(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'client';
}

export function registerAdminExportRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // ZIP archive export (customers.xlsx + optional photos)
  app.get('/api/admin/export', { preHandler: [requireAdmin] }, async (request, reply) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const includePhotos = query.includePhotos !== 'false';

    const whereClauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (query.dateFrom && query.dateFrom.trim()) {
      whereClauses.push('s.created_at >= ?');
      params.push(normalizeDateStart(query.dateFrom));
    }
    if (query.dateTo && query.dateTo.trim()) {
      whereClauses.push('s.created_at <= ?');
      params.push(normalizeDateEnd(query.dateTo));
    }
    if (query.ownerId && query.ownerId.trim()) {
      const parsedOwner = Number.parseInt(query.ownerId, 10);
      if (Number.isInteger(parsedOwner)) {
        whereClauses.push('s.owner_matchmaker_id = ?');
        params.push(parsedOwner);
      }
    }
    if (query.status && VALID_STATUSES.has(query.status as SubmissionStatus)) {
      whereClauses.push('s.status = ?');
      params.push(query.status);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const rows = ctx.db
      .prepare(
        `SELECT
           s.*,
           ou.display_name AS owner_display_name,
           su.display_name AS source_display_name,
           (SELECT COUNT(*) FROM submission_photos p WHERE p.submission_id = s.id) AS photo_count
         FROM submissions s
         LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
         LEFT JOIN users su ON su.id = s.source_matchmaker_id
         ${whereSql}
         ORDER BY s.created_at DESC, s.id DESC`
      )
      .all(...params) as unknown as SubmissionRow[];

    const workbook = new ExcelJS.Workbook();
    workbook.creator = '红娘信息收集与提成归属管理系统';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('客户信息汇总', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    sheet.columns = [
      { header: 'ID', key: 'id', width: 10 },
      { header: '嘉宾编号', key: 'guestCode', width: 14 },
      { header: '提交时间', key: 'createdAt', width: 22 },
      { header: '提成归属红娘', key: 'ownerName', width: 16 },
      { header: '扫码来源红娘', key: 'sourceName', width: 16 },
      { header: '是否撞单', key: 'isCollision', width: 10 },
      { header: '撞单说明', key: 'collisionNote', width: 32 },
      { header: '保护期至', key: 'lockedUntil', width: 22 },
      { header: '状态', key: 'status', width: 14 },
      { header: '是否脱单', key: 'isPaired', width: 10 },
      { header: '会员等级', key: 'memberTier', width: 16 },
      { header: '会员到期日', key: 'memberExpiresAt', width: 14 },
      { header: '牵线额度(已用/总)', key: 'memberQuotaText', width: 16 },
      { header: '约见额度(已用/总)', key: 'memberMeetupText', width: 16 },
      { header: '姓名', key: 'fullName', width: 14 },
      { header: '性别', key: 'gender', width: 8 },
      { header: '年龄', key: 'age', width: 8 },
      { header: '出生日期', key: 'birthDate', width: 14 },
      { header: '手机号(明文)', key: 'phone', width: 16 },
      { header: '微信号', key: 'wechat', width: 18 },
      { header: '身份证号(明文)', key: 'idCard', width: 22 },
      { header: '籍贯省份', key: 'idCardRegion', width: 16 },
      { header: '身高(cm)', key: 'heightCm', width: 10 },
      { header: '体重(kg)', key: 'weightKg', width: 10 },
      { header: '学历', key: 'education', width: 12 },
      { header: '职业', key: 'occupation', width: 18 },
      { header: '年收入', key: 'annualIncome', width: 14 },
      { header: '婚姻状况', key: 'maritalStatus', width: 12 },
      { header: '现居城市', key: 'city', width: 14 },
      { header: '房产', key: 'housingStatus', width: 14 },
      { header: '车辆', key: 'carStatus', width: 12 },
      { header: '成交金额(元)', key: 'dealAmount', width: 14 },
      { header: '提成金额(元)', key: 'commissionAmount', width: 14 },
      { header: '结算批次', key: 'settlementBatch', width: 18 },
      { header: '下次跟进日期', key: 'nextFollowUpAt', width: 14 },
      { header: '择偶期望', key: 'partnerExpectation', width: 32 },
      { header: '附加题问答汇总', key: 'extraAnswers', width: 36 },
      { header: '红娘备注', key: 'matchmakerNote', width: 24 },
      { header: '管理员备注', key: 'adminNote', width: 24 },
      { header: '照片数量', key: 'photoCount', width: 10 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };

    for (const r of rows) {
      let phonePlain = '';
      let idCardPlain = '';
      try {
        phonePlain = decryptPii(String(r.phone_enc), ctx.config.dataEncryptionKey);
      } catch {
        phonePlain = String(r.phone_masked ?? '');
      }
      try {
        idCardPlain = r.id_card_enc
          ? decryptPii(String(r.id_card_enc), ctx.config.dataEncryptionKey)
          : '';
      } catch {
        idCardPlain = String(r.id_card_masked ?? '');
      }

      const extras = parseExtraAnswers(r.extra_answers_json);
      const extraText = extras
        .map((e) => `${e.label}: ${Array.isArray(e.value) ? e.value.join('、') : e.value}`)
        .join('\n');

      sheet.addRow({
        id: Number(r.id),
        guestCode: String(r.guest_code ?? ''),
        createdAt: String(r.created_at),
        ownerName: String(r.owner_display_name ?? ''),
        sourceName: String(r.source_display_name ?? ''),
        isCollision: Number(r.is_collision) === 1 ? '是' : '否',
        collisionNote: String(r.collision_note ?? ''),
        lockedUntil: String(r.locked_until),
        status: STATUS_ZH_LABELS[r.status] ?? String(r.status),
        isPaired: Number(r.is_paired ?? 0) === 1 ? '已脱单' : '未脱单',
        memberTier: getMemberTierDisplayLabel(r.member_tier),
        memberExpiresAt: r.member_expires_at ? String(r.member_expires_at).slice(0, 10) : '',
        memberQuotaText: `${Number(r.member_quota_used ?? 0)}/${Number(r.member_quota_total ?? 0) === 0 ? '不限' : Number(r.member_quota_total ?? 0)}`,
        memberMeetupText: `${Number(r.member_meetup_used ?? 0)}/${Number(r.member_meetup_total ?? 0) === 0 ? '不限' : Number(r.member_meetup_total ?? 0)}`,
        fullName: String(r.full_name),
        gender: r.gender === 'male' ? '男' : '女',
        age: r.age !== null && r.age !== undefined ? Number(r.age) : '',
        birthDate: String(r.birth_date ?? ''),
        phone: phonePlain,
        wechat: String(r.wechat ?? ''),
        idCard: idCardPlain,
        idCardRegion: String(r.id_card_region ?? ''),
        heightCm: r.height_cm !== null && r.height_cm !== undefined ? Number(r.height_cm) : '',
        weightKg: r.weight_kg !== null && r.weight_kg !== undefined ? Number(r.weight_kg) : '',
        education: String(r.education ?? ''),
        occupation: String(r.occupation ?? ''),
        annualIncome: String(r.annual_income ?? ''),
        maritalStatus: String(r.marital_status ?? ''),
        city: String(r.city ?? ''),
        housingStatus: String(r.housing_status ?? ''),
        carStatus: String(r.car_status ?? ''),
        dealAmount: fenToYuan(r.deal_amount_fen),
        commissionAmount: fenToYuan(r.commission_amount_fen),
        settlementBatch: String(r.settlement_batch ?? ''),
        nextFollowUpAt: String(r.next_follow_up_at ?? ''),
        partnerExpectation: String(r.partner_expectation ?? ''),
        extraAnswers: extraText,
        matchmakerNote: String(r.matchmaker_note ?? ''),
        adminNote: String(r.admin_note ?? ''),
        photoCount: Number(r.photo_count ?? 0),
      });
    }

    const xlsxArrayBuf = await workbook.xlsx.writeBuffer();
    const xlsxBuf = Buffer.from(xlsxArrayBuf);

    // Audit log for data export
    const admin = request.currentUser!;
    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (NULL, 'export_data', NULL, NULL, ?, ?, ?)`
      )
      .run(
        Number(admin.id),
        `导出客户档案 ZIP（共 ${rows.length} 条，${includePhotos ? '含生活照' : '仅汇总表'}）`,
        new Date().toISOString()
      );

    const archive = archiver('zip', { zlib: { level: 6 } });
    const stream = new PassThrough();
    archive.on('error', (err) => {
      stream.destroy(err);
    });
    archive.pipe(stream);

    archive.append(xlsxBuf, { name: 'customers.xlsx' });

    if (includePhotos && rows.length > 0) {
      const photoQuery = ctx.db.prepare(
        `SELECT id, orig_path FROM submission_photos
         WHERE submission_id = ?
         ORDER BY sort_order ASC, created_at ASC`
      );
      for (const r of rows) {
        const photos = photoQuery.all(Number(r.id)) as Array<{ id: string; orig_path: string }>;
        if (photos.length === 0) continue;
        const folder = `photos/${Number(r.id)}_${sanitizeZipSegment(String(r.full_name))}`;
        for (let i = 0; i < photos.length; i++) {
          try {
            const absPath = resolveUploadPath(ctx.config.uploadsDir, String(photos[i].orig_path));
            if (fs.existsSync(absPath)) {
              archive.file(absPath, { name: `${folder}/${i + 1}.webp` });
            }
          } catch {
            // skip missing or invalid path
          }
        }
      }
    }

    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const filename = `hongniang-export-${stamp}.zip`;

    void archive.finalize();

    reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${filename}"`)
      .header('Cache-Control', 'no-store');

    return reply.send(stream);
  });

  // V1.1: Financial Commission Statement Excel Export
  app.get(
    '/api/admin/export/commissions',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const query = (request.query ?? {}) as Record<string, string | undefined>;
      const whereClauses: string[] = [];
      const params: SQLInputValue[] = [];

      if (query.dateFrom && query.dateFrom.trim()) {
        whereClauses.push('s.created_at >= ?');
        params.push(normalizeDateStart(query.dateFrom));
      }
      if (query.dateTo && query.dateTo.trim()) {
        whereClauses.push('s.created_at <= ?');
        params.push(normalizeDateEnd(query.dateTo));
      }
      if (query.ownerId && query.ownerId.trim()) {
        const parsedOwner = Number.parseInt(query.ownerId, 10);
        if (Number.isInteger(parsedOwner)) {
          whereClauses.push('s.owner_matchmaker_id = ?');
          params.push(parsedOwner);
        }
      }

      const rawStatus = (query.status || '').trim();
      if (!rawStatus) {
        whereClauses.push(
          `s.status != 'invalid' AND (s.status IN ('deal', 'settled') OR s.commission_amount_fen > 0 OR s.deal_amount_fen > 0)`
        );
      } else if (rawStatus === 'all') {
        whereClauses.push(`s.status != 'invalid'`);
      } else if (VALID_STATUSES.has(rawStatus as SubmissionStatus)) {
        whereClauses.push('s.status = ?');
        params.push(rawStatus);
      }

      const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

      const rows = ctx.db
        .prepare(
          `SELECT
             s.*,
             ou.display_name AS owner_display_name,
             ou.username AS owner_username,
             ou.is_active AS owner_is_active
           FROM submissions s
           LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
           ${whereSql}
           ORDER BY s.created_at DESC, s.id DESC`
        )
        .all(...params) as unknown as Array<
        SubmissionRow & {
          owner_username?: string;
          owner_is_active?: number;
        }
      >;

      const workbook = new ExcelJS.Workbook();
      workbook.creator = '红娘信息收集与提成归属管理系统';
      workbook.created = new Date();

      // Sheet 1: 红娘提成汇总表
      const summarySheet = workbook.addWorksheet('红娘提成汇总表', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      summarySheet.columns = [
        { header: '红娘姓名', key: 'displayName', width: 16 },
        { header: '账号', key: 'username', width: 18 },
        { header: '状态', key: 'accountStatus', width: 12 },
        { header: '成交单数', key: 'dealCount', width: 12 },
        { header: '已结单数', key: 'settledCount', width: 12 },
        { header: '总成交额(元)', key: 'dealAmount', width: 16 },
        { header: '应发提成总额(元)', key: 'totalCommission', width: 18 },
        { header: '已发提成(元)', key: 'settledCommission', width: 16 },
        { header: '待发提成(元)', key: 'pendingCommission', width: 16 },
      ];

      const summaryHeader = summarySheet.getRow(1);
      summaryHeader.font = { bold: true };
      summaryHeader.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };

      type SummaryBucket = {
        ownerId: number;
        displayName: string;
        username: string;
        isActive: boolean;
        dealCount: number;
        settledCount: number;
        dealAmountFen: number;
        totalCommissionFen: number;
        settledCommissionFen: number;
        pendingCommissionFen: number;
      };

      const buckets = new Map<number, SummaryBucket>();
      for (const r of rows) {
        const oid = Number(r.owner_matchmaker_id);
        let bucket = buckets.get(oid);
        if (!bucket) {
          bucket = {
            ownerId: oid,
            displayName: String(r.owner_display_name ?? `ID:${oid}`),
            username: String(r.owner_username ?? ''),
            isActive: Number(r.owner_is_active ?? 1) === 1,
            dealCount: 0,
            settledCount: 0,
            dealAmountFen: 0,
            totalCommissionFen: 0,
            settledCommissionFen: 0,
            pendingCommissionFen: 0,
          };
          buckets.set(oid, bucket);
        }

        const isNonInvalid = r.status !== 'invalid';
        const dealFen = isNonInvalid ? Number(r.deal_amount_fen ?? 0) : 0;
        const commFen = isNonInvalid ? Number(r.commission_amount_fen ?? 0) : 0;

        if (r.status === 'deal' || r.status === 'settled') {
          bucket.dealCount += 1;
        }
        if (r.status === 'settled') {
          bucket.settledCount += 1;
          bucket.settledCommissionFen += commFen;
        } else if (isNonInvalid) {
          bucket.pendingCommissionFen += commFen;
        }
        bucket.dealAmountFen += dealFen;
        bucket.totalCommissionFen += commFen;
      }

      const sortedBuckets = Array.from(buckets.values()).sort(
        (a, b) =>
          b.totalCommissionFen - a.totalCommissionFen ||
          b.dealAmountFen - a.dealAmountFen ||
          a.ownerId - b.ownerId
      );

      let grandDealCount = 0;
      let grandSettledCount = 0;
      let grandDealFen = 0;
      let grandTotalCommFen = 0;
      let grandSettledCommFen = 0;
      let grandPendingCommFen = 0;

      for (const b of sortedBuckets) {
        grandDealCount += b.dealCount;
        grandSettledCount += b.settledCount;
        grandDealFen += b.dealAmountFen;
        grandTotalCommFen += b.totalCommissionFen;
        grandSettledCommFen += b.settledCommissionFen;
        grandPendingCommFen += b.pendingCommissionFen;

        summarySheet.addRow({
          displayName: b.displayName,
          username: b.username,
          accountStatus: b.isActive ? '启用' : '已停用',
          dealCount: b.dealCount,
          settledCount: b.settledCount,
          dealAmount: fenToYuan(b.dealAmountFen),
          totalCommission: fenToYuan(b.totalCommissionFen),
          settledCommission: fenToYuan(b.settledCommissionFen),
          pendingCommission: fenToYuan(b.pendingCommissionFen),
        });
      }

      const totalRow = summarySheet.addRow({
        displayName: '合计',
        username: '',
        accountStatus: '',
        dealCount: grandDealCount,
        settledCount: grandSettledCount,
        dealAmount: fenToYuan(grandDealFen),
        totalCommission: fenToYuan(grandTotalCommFen),
        settledCommission: fenToYuan(grandSettledCommFen),
        pendingCommission: fenToYuan(grandPendingCommFen),
      });
      totalRow.font = { bold: true };
      totalRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFEF2F2' },
      };

      for (const key of ['dealAmount', 'totalCommission', 'settledCommission', 'pendingCommission']) {
        summarySheet.getColumn(key).numFmt = '#,##0.00';
      }

      // Sheet 2: 成交与提成明细表
      const detailSheet = workbook.addWorksheet('成交与提成明细表', {
        views: [{ state: 'frozen', ySplit: 1 }],
      });
      detailSheet.columns = [
        { header: 'ID', key: 'id', width: 10 },
        { header: '嘉宾编号', key: 'guestCode', width: 14 },
        { header: '客户姓名', key: 'fullName', width: 14 },
        { header: '脱敏手机号', key: 'phoneMasked', width: 16 },
        { header: '归属红娘', key: 'ownerName', width: 16 },
        { header: '状态', key: 'status', width: 14 },
        { header: '成交金额(元)', key: 'dealAmount', width: 16 },
        { header: '提成比例(%)', key: 'commissionRate', width: 14 },
        { header: '提成金额(元)', key: 'commissionAmount', width: 16 },
        { header: '结算批次', key: 'settlementBatch', width: 20 },
        { header: '结算时间', key: 'settledAt', width: 22 },
        { header: '提交时间', key: 'createdAt', width: 22 },
        { header: '管理员备注', key: 'adminNote', width: 28 },
      ];

      const detailHeader = detailSheet.getRow(1);
      detailHeader.font = { bold: true };
      detailHeader.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      };

      for (const r of rows) {
        detailSheet.addRow({
          id: Number(r.id),
          guestCode: String(r.guest_code ?? ''),
          fullName: String(r.full_name),
          phoneMasked: String(r.phone_masked ?? ''),
          ownerName: String(r.owner_display_name ?? ''),
          status: STATUS_ZH_LABELS[r.status] ?? String(r.status),
          dealAmount: fenToYuan(r.deal_amount_fen),
          commissionRate: Number(r.commission_rate ?? 0),
          commissionAmount: fenToYuan(r.commission_amount_fen),
          settlementBatch: String(r.settlement_batch ?? ''),
          settledAt: String(r.settled_at ?? ''),
          createdAt: String(r.created_at),
          adminNote: String(r.admin_note ?? ''),
        });
      }

      detailSheet.getColumn('dealAmount').numFmt = '#,##0.00';
      detailSheet.getColumn('commissionAmount').numFmt = '#,##0.00';

      const xlsxBuf = Buffer.from(await workbook.xlsx.writeBuffer());

      const admin = request.currentUser!;
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (NULL, 'export_data', NULL, NULL, ?, ?, ?)`
        )
        .run(
          Number(admin.id),
          `导出财务提成对账单 Excel（共 ${rows.length} 条明细）`,
          new Date().toISOString()
        );

      const shanghaiNow = new Date(Date.now() + 8 * 60 * 60 * 1000);
      const yyyymmdd = `${shanghaiNow.getUTCFullYear()}${String(
        shanghaiNow.getUTCMonth() + 1
      ).padStart(2, '0')}${String(shanghaiNow.getUTCDate()).padStart(2, '0')}`;
      const filename = `hongniang-commissions-${yyyymmdd}.xlsx`;

      reply
        .header(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .header('Cache-Control', 'no-store');

      return reply.send(xlsxBuf);
    }
  );
}
