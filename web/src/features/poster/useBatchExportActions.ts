import { ref } from 'vue';
import {
  buildBatchGuestCopyText,
  type GuestCardStyle,
  type MultiGuestCatalogItem,
} from './posterTypes';
import { copyTextToClipboard, downloadDataUrl } from './canvasPrimitives';
import { generateGuestCardDataUrl } from './singleCardRenderer';

export function useBatchExportActions(opts: {
  getItems: () => MultiGuestCatalogItem[];
  getCatalogDataUrl: () => string;
  isRenderingCatalog: () => boolean;
  ensureCatalogRendered: () => Promise<void>;
  getMeta: () => {
    qrUrl: string;
    orgName: string;
    matchmakerName: string;
    contactWechat?: string;
    style: GuestCardStyle;
    catalogTitle: string;
    showMaskedPhone: boolean;
    showIncome: boolean;
    showAssets: boolean;
  };
  showFeedback: (msg: string) => void;
}) {
  const exportingSingles = ref(false);
  const singleExportProgress = ref('');
  const copiedText = ref(false);

  async function handleDownloadCatalog(): Promise<void> {
    const items = opts.getItems();
    if (!items.length) return;
    if (!opts.getCatalogDataUrl() || opts.isRenderingCatalog()) {
      await opts.ensureCatalogRendered();
    }
    const dataUrl = opts.getCatalogDataUrl();
    if (!dataUrl) return;
    const cleanTitle = (opts.getMeta().catalogTitle.trim() || '精选嘉宾合集').replace(
      /[\\/:*?"<>|\s]+/g,
      '_'
    );
    downloadDataUrl(dataUrl, `${cleanTitle}_${items.length}位.png`);
    opts.showFeedback(`已下载 ${items.length} 位嘉宾合集长图`);
  }

  async function handleDownloadIndividualCards(): Promise<void> {
    const items = opts.getItems();
    if (!items.length || exportingSingles.value) return;
    exportingSingles.value = true;
    const total = items.length;
    const meta = opts.getMeta();

    try {
      for (let i = 0; i < total; i += 1) {
        const entry = items[i];
        singleExportProgress.value = `${i + 1} / ${total}`;
        const dataUrl = await generateGuestCardDataUrl({
          submission: entry.submission,
          qrUrl: meta.qrUrl,
          orgName: meta.orgName,
          matchmakerName: meta.matchmakerName,
          contactWechat: meta.contactWechat,
          style: meta.style,
          photoBlobUrl: entry.photoBlobUrl ?? null,
          showMaskedPhone: meta.showMaskedPhone,
          showIncome: meta.showIncome,
          showAssets: meta.showAssets,
          customTitle: entry.displayTitle,
          customBio: entry.expectationText,
        });

        const safeTitle = entry.displayTitle.replace(/[\\/:*?"<>|\s]+/g, '_');
        downloadDataUrl(
          dataUrl,
          `嘉宾推荐卡_${String(i + 1).padStart(2, '0')}_${safeTitle}.png`
        );
        if (i < total - 1) {
          await new Promise<void>((resolve) => setTimeout(resolve, 260));
        }
      }
      opts.showFeedback(`已完成 ${total} 张独立高清推荐卡导出`);
    } catch (err) {
      opts.showFeedback(err instanceof Error ? err.message : '逐张导出失败，请重试');
    } finally {
      exportingSingles.value = false;
      singleExportProgress.value = '';
    }
  }

  async function handleCopyWechatText(): Promise<void> {
    const items = opts.getItems();
    if (!items.length) return;
    const meta = opts.getMeta();
    const text = buildBatchGuestCopyText({
      items,
      orgName: meta.orgName,
      matchmakerName: meta.matchmakerName,
      contactWechat: meta.contactWechat,
      qrUrl: meta.qrUrl,
      catalogTitle: meta.catalogTitle.trim() || '精选优质单身嘉宾推荐',
      showMaskedPhone: meta.showMaskedPhone,
      showIncome: meta.showIncome,
      showAssets: meta.showAssets,
    });

    const ok = await copyTextToClipboard(text);
    if (ok) {
      copiedText.value = true;
      opts.showFeedback('已复制脱敏嘉宾推荐文案，可直接粘贴发送微信！');
      setTimeout(() => {
        copiedText.value = false;
      }, 2200);
    } else {
      opts.showFeedback('复制失败，请检查浏览器剪贴板权限');
    }
  }

  return {
    exportingSingles,
    singleExportProgress,
    copiedText,
    handleDownloadCatalog,
    handleDownloadIndividualCards,
    handleCopyWechatText,
  };
}
