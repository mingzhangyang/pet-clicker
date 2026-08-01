import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type Locale = 'en' | 'zh';

const LOCALE_STORAGE_KEY = 'pet-clicker-locale';

const en = {
  'language.label': 'Language',
  'language.english': 'English',
  'language.chinese': '中文',
  'brand.home': 'Pet Clicker home',
  'brand.tagline': 'A GLOBAL PETTING GAME',
  'nav.backToGame': 'Back to the game',
  'sound.mute': 'Mute sound',
  'sound.enable': 'Turn on sound',
  'notice.none': 'Your pet: no new review result',
  'notice.unread': 'Your pet: a new review result is waiting',
  'notice.approvedToast': 'Your pet passed review and is public now.',
  'notice.rejectedToast': 'Your pet was reviewed and could not be published.',
  'notice.title': 'Review result',
  'notice.close': 'Close review result',
  'notice.dismiss': 'Got it',
  'notice.noPet': 'No pet is published from this browser right now.',
  'theme.toLight': 'Switch to light mode',
  'theme.toDark': 'Switch to dark mode',
  'menu.open': 'Settings',
  'menu.close': 'Close settings',
  'menu.about': 'About Pet Clicker',
  'game.level': 'Level {level}',
  'game.globalAffection': 'Affection sent',
  'game.affectionLoading': 'Loading',
  'game.eyebrow': 'Meet a pet from somewhere in the world',
  'game.title': 'Pet an animal. Make their day.',
  'game.description':
    'Tap a community pet, grow the shared counter, or publish your own companion after a safety review.',
  'game.noAccount': 'No account or location is required.',
  'game.petDefault': 'Pet the cat',
  'game.petNamed': 'Pet {name}',
  'game.imageAlt': '{name}, a community pet',
  'game.affection': 'Affection',
  'game.affectionGain': '+5 Affection',
  'game.trickHop': 'Boing! +5',
  'game.trickFlip': 'Somersault! +5',
  'game.trickSpin': 'Twirl! +5',
  'game.trickDash': 'Zoomies! +5',
  'game.progress': '{current} of 100 affection',
  'game.levelUp': 'Level {level} reached!',
  'game.meetAnother': 'Meet another',
  'game.publish': 'Publish my pet',
  'game.replace': 'Replace my pet',
  'game.viewMine': 'View my pet',
  'game.showCommunity': 'Show community pet',
  'game.share': 'Share this pet',
  'game.report': 'Report',
  'game.delete': 'Delete',
  'game.timesPetted': '{count} times petted',
  'game.near': 'Near {location}',
  'game.noPets': 'No community pets are available yet.',
  'game.noPetsAtLocation': 'No public pet is available near this city right now.',
  'game.beFirst': 'Be the first to publish one.',
  'game.findingLocation': 'Finding a pet near {location}…',
  'game.loadingPet': 'Finding a community pet…',
  'game.loadFailed': 'A community pet could not be loaded.',
  'game.rateLimited': 'That was fast! Try again in 10 seconds.',
  'game.syncFailed': 'Your local affection was saved, but the shared counter did not update.',
  'game.communityUnavailable':
    'Community pets are temporarily unavailable. You can still pet the house cat.',
  'game.trust':
    'Shared photos are stripped of metadata, re-encoded, moderated, and removed after 90 days.',
  'game.ownerKey': 'Your anonymous owner key stays in this browser.',
  'game.status.pending': 'Waiting for a reviewer to take a look.',
  'game.status.review': 'A human reviewer is taking a closer look.',
  'game.status.rejected': 'This submission could not be published.',
  'game.status.expired': 'This pet is no longer public.',
  'game.status.approved': 'Published to the community.',
  'game.status.publicUntil': 'Public until {date}.',
  'game.submitted':
    'Your pet was submitted for safety review. Once approved, you can share its public link.',
  'game.submittedNoKey':
    'Your pet was submitted, but this browser could not save its owner key.',
  'game.statusRefreshFailed':
    'Your pet was submitted, but its status could not be refreshed yet.',
  'game.deleteConfirmTitle': 'Delete your pet?',
  'game.deleteConfirmBody':
    'This permanently deletes the profile, image, location, reports, and anonymous owner key. This cannot be undone.',
  'game.deleteConfirmAction': 'Delete permanently',
  'game.deleted': 'Your pet and owner key were deleted.',
  'game.deleteFailed': 'Your pet could not be deleted. Please try again.',
  'game.ownerLoadFailed': 'Your pet could not be loaded.',
  'map.title': 'Pets around the world',
  'map.description':
    'Public markers show optional city-level pet locations. Live pulses never reveal a visitor’s location.',
  'map.loading': 'Loading pet cities…',
  'map.failed': 'The pet map is temporarily unavailable.',
  'map.empty': 'No pets have shared a city yet.',
  'map.markerLabel':
    '{location}: {pets} pets, {affection} affection. Meet a pet here.',
  'map.privacy': 'Markers show public city-level locations, never exact addresses.',
  'map.dataCredit': 'Location data © GeoNames',
  'map.footnote':
    'Live pulses use a pet’s public city or a randomized visual position; visitors are never located when they click.',
  'upload.eyebrow': 'Join the community',
  'upload.title': 'Share your pet',
  'upload.close': 'Close upload dialog',
  'upload.photo': 'Pet photo',
  'upload.photoHelp': 'JPEG, PNG, WebP, or GIF up to 10 MB',
  'upload.actualPreview': 'Actual display preview',
  'upload.cropHelp':
    'Drag the photo to position your pet, or use the sliders below to resize it and move it around.',
  'upload.rotateLeft': 'Rotate counter-clockwise',
  'upload.rotateRight': 'Rotate clockwise',
  'upload.zoom': 'Photo size',
  'upload.zoomIn': 'Zoom in',
  'upload.zoomOut': 'Zoom out',
  'upload.positionX': 'Horizontal position',
  'upload.positionY': 'Vertical position',
  'upload.changePhoto': 'Choose another photo',
  'upload.reset': 'Reset photo',
  'upload.preparing': 'Preparing photo…',
  'upload.nickname': 'Pet nickname',
  'upload.nicknamePlaceholder': 'Mochi',
  'upload.bio': 'Short introduction',
  'upload.bioPlaceholder': 'Professional blanket inspector.',
  'upload.locationTitle': 'Approximate pet location',
  'upload.locationHelp':
    'Optional. Your browser rounds the position before sending it. Only a nearby city is saved and shown publicly.',
  'upload.locationUse': 'Use approximate location',
  'upload.locationFinding': 'Finding nearby city…',
  'upload.locationConsent': 'I agree to publish this approximate city with my pet.',
  'upload.locationRemove': 'Remove location',
  'upload.consent':
    'I have permission to share this photo and agree that it may be shown publicly for up to 90 days after moderation.',
  'upload.security':
    'The server removes photo metadata, creates a smaller WebP copy, and reviews it before publication.',
  'upload.submit': 'Submit for review',
  'upload.submitting': 'Submitting…',
  'upload.replace': 'Replace my pet',
  'upload.error.photo': 'Choose a supported pet photo under 10 MB.',
  'upload.error.processing':
    'This photo could not be prepared. Choose another photo and try again.',
  'upload.error.nickname': 'Enter a pet nickname.',
  'upload.error.consent': 'Confirm that you have permission to publish this photo.',
  'upload.error.locationConsent': 'Confirm the approximate city or remove it.',
  'upload.error.verification': 'Complete human verification.',
  'upload.error.generic': 'Your pet could not be submitted. Please try again.',
  'upload.error.rateLimited': 'Too many submissions. Please wait a minute and try again.',
  'upload.error.locationUnavailable':
    'Your approximate city could not be found. You can still share without it.',
  'upload.formErrors': 'Please fix the highlighted fields.',
  'report.title': 'Report {name}',
  'report.close': 'Close report dialog',
  'report.reason': 'Reason',
  'report.send': 'Send report',
  'report.sending': 'Sending…',
  'report.done': 'Done',
  'report.success': 'Thank you. This pet will be reviewed.',
  'report.error.verification': 'Complete human verification first.',
  'report.error.generic': 'The report could not be submitted.',
  'report.reason.not-a-pet': 'Not a pet or animal',
  'report.reason.sexual': 'Sexual content',
  'report.reason.violent': 'Graphic or violent content',
  'report.reason.hate': 'Hateful content',
  'report.reason.personal-information': 'Personal information',
  'report.reason.spam': 'Spam or promotion',
  'report.reason.other': 'Another safety concern',
  'share.title': 'Copy this pet’s link',
  'share.description':
    'Your browser could not copy automatically. Select the link below and copy it manually.',
  'share.close': 'Close share dialog',
  'share.link': 'Pet share link',
  'share.select': 'Select link',
  'share.done': 'Done',
  'share.copied': 'Link copied.',
  'share.shared': 'Shared.',
  'share.manual': 'Copy the link from the dialog.',
  'dialog.cancel': 'Cancel',
  'petPage.eyebrow': 'A pet shared with you',
  'petPage.tapHint': 'Tap the photo to send a little affection.',
  'petPage.more': 'Meet more pets',
  'petPage.unavailableTitle': 'This pet is no longer public',
  'petPage.unavailableBody':
    'It may have been replaced, deleted, removed, or reached the end of its 90-day sharing period.',
  'petPage.loadFailedTitle': 'This pet could not be loaded',
  'petPage.tryAgain': 'Try again',
  'petPage.privacy':
    'Public pet photos are moderated, stripped of metadata, and removed after 90 days.',
  'review.private': 'Private moderation',
  'review.title': 'Review a community pet',
  'review.description':
    'Check both the image and profile text. The emailed link expires after seven days and becomes unusable after a decision.',
  'review.opening': 'Opening secure review…',
  'review.invalid': 'This review link is invalid, expired, or already used.',
  'review.imageMissing': 'The review image is no longer available.',
  'review.reason': 'Review reason: {reason}',
  'review.expires': 'Link expires {date}.',
  'review.keep': 'Keep pet public',
  'review.publish': 'Approve and publish',
  'review.remove': 'Remove pet',
  'review.reject': 'Reject submission',
  'review.confirmTitle': 'Confirm moderation decision',
  'review.confirmBody':
    'This one-time review link becomes unusable after the decision is saved.',
  'review.saved': 'Decision saved: {action}.',
  'review.saveFailed': 'The decision could not be saved.',
  'footer.by': 'An',
  'footer.brand': 'Orangely project',
  'footer.privacy': 'Privacy',
  'footer.terms': 'Terms',
  'footer.contact': 'Contact',
  'footer.nav': 'Legal and contact links',
  'notFound.eyebrow': '404 — Missing pet',
  'notFound.title': 'This page wandered off.',
  'notFound.body': 'The cat is still waiting on the home page, along with the global counter.',
  'notFound.action': 'Return to Pet Clicker',
  'legal.updated': 'Effective and last updated: July 30, 2026',
} as const;

const zh: Record<keyof typeof en, string> = {
  'language.label': '语言',
  'language.english': 'English',
  'language.chinese': '中文',
  'brand.home': 'Pet Clicker 首页',
  'brand.tagline': '全球宠物互动小游戏',
  'nav.backToGame': '返回游戏',
  'sound.mute': '关闭声音',
  'sound.enable': '打开声音',
  'notice.none': '我的宠物：暂无新的审核结果',
  'notice.unread': '我的宠物：有新的审核结果',
  'notice.approvedToast': '你的宠物已通过审核，现在公开可见。',
  'notice.rejectedToast': '你的宠物已审核，未能公开发布。',
  'notice.title': '审核结果',
  'notice.close': '关闭审核结果',
  'notice.dismiss': '知道了',
  'notice.noPet': '这个浏览器当前没有已发布的宠物。',
  'theme.toLight': '切换到浅色模式',
  'theme.toDark': '切换到深色模式',
  'menu.open': '设置',
  'menu.close': '关闭设置',
  'menu.about': '关于 Pet Clicker',
  'game.level': '等级 {level}',
  'game.globalAffection': '已送出爱意',
  'game.affectionLoading': '加载中',
  'game.eyebrow': '遇见世界某个角落的宠物',
  'game.title': '摸摸它，让今天更开心。',
  'game.description': '与社区宠物互动、一起增加全球计数，或在安全审核后发布自己的伙伴。',
  'game.noAccount': '无需注册，也无需提供位置。',
  'game.petDefault': '摸摸小猫',
  'game.petNamed': '摸摸 {name}',
  'game.imageAlt': '{name}，一只社区宠物',
  'game.affection': '爱意',
  'game.affectionGain': '+5 爱意',
  'game.trickHop': '蹦！+5',
  'game.trickFlip': '翻跟头！+5',
  'game.trickSpin': '转圈圈！+5',
  'game.trickDash': '撒欢跑！+5',
  'game.progress': '100 点爱意中的 {current} 点',
  'game.levelUp': '升到 {level} 级！',
  'game.meetAnother': '遇见下一只',
  'game.publish': '发布我的宠物',
  'game.replace': '替换我的宠物',
  'game.viewMine': '查看我的宠物',
  'game.showCommunity': '查看社区宠物',
  'game.share': '分享这只宠物',
  'game.report': '举报',
  'game.delete': '删除',
  'game.timesPetted': '已被摸 {count} 次',
  'game.near': '来自 {location} 附近',
  'game.noPets': '社区里还没有公开宠物。',
  'game.noPetsAtLocation': '这座城市附近暂时没有公开宠物。',
  'game.beFirst': '来发布第一只吧。',
  'game.findingLocation': '正在寻找 {location} 附近的宠物…',
  'game.loadingPet': '正在寻找社区宠物…',
  'game.loadFailed': '暂时无法加载社区宠物。',
  'game.rateLimited': '点得真快！请在 10 秒后再试。',
  'game.syncFailed': '本机爱意已保存，但共享计数未能更新。',
  'game.communityUnavailable': '社区宠物暂时不可用，但你仍然可以摸摸这只小猫。',
  'game.trust': '共享照片会移除元数据、重新编码、接受审核，并在 90 天后删除。',
  'game.ownerKey': '匿名所有者密钥只保存在这个浏览器中。',
  'game.status.pending': '正在等待审核。',
  'game.status.review': '人工审核员正在进一步查看。',
  'game.status.rejected': '这次投稿无法公开。',
  'game.status.expired': '这只宠物已不再公开。',
  'game.status.approved': '已发布到社区。',
  'game.status.publicUntil': '公开至 {date}。',
  'game.submitted': '宠物已提交安全审核。通过后即可分享公开链接。',
  'game.submittedNoKey': '宠物已提交，但浏览器无法保存所有者密钥。',
  'game.statusRefreshFailed': '宠物已提交，但暂时无法刷新审核状态。',
  'game.deleteConfirmTitle': '删除你的宠物？',
  'game.deleteConfirmBody': '这会永久删除资料、照片、位置、举报和匿名所有者密钥，且无法撤销。',
  'game.deleteConfirmAction': '永久删除',
  'game.deleted': '宠物及所有者密钥已删除。',
  'game.deleteFailed': '无法删除宠物，请重试。',
  'game.ownerLoadFailed': '无法加载你的宠物。',
  'map.title': '世界各地的宠物',
  'map.description': '公开标记仅显示可选的城市级位置；实时脉冲绝不会暴露访客位置。',
  'map.loading': '正在加载宠物城市…',
  'map.failed': '宠物地图暂时不可用。',
  'map.empty': '还没有宠物公开所在城市。',
  'map.markerLabel': '{location}：{pets} 只宠物，{affection} 次爱意。遇见这里的宠物。',
  'map.privacy': '标记只显示公开的城市级位置，不显示精确地址。',
  'map.dataCredit': '位置数据 © GeoNames',
  'map.footnote': '实时脉冲使用宠物公开城市或随机视觉位置；点击时绝不会定位访客。',
  'upload.eyebrow': '加入社区',
  'upload.title': '分享你的宠物',
  'upload.close': '关闭宠物上传窗口',
  'upload.photo': '宠物照片',
  'upload.photoHelp': 'JPEG、PNG、WebP 或 GIF，最大 10 MB',
  'upload.actualPreview': '实际显示效果',
  'upload.cropHelp':
    '拖动照片调整宠物位置，也可以使用下方的滑杆调整大小和移动照片。',
  'upload.rotateLeft': '逆时针旋转',
  'upload.rotateRight': '顺时针旋转',
  'upload.zoom': '照片大小',
  'upload.zoomIn': '放大',
  'upload.zoomOut': '缩小',
  'upload.positionX': '水平位置',
  'upload.positionY': '垂直位置',
  'upload.changePhoto': '重新选择照片',
  'upload.reset': '重置照片',
  'upload.preparing': '正在准备照片…',
  'upload.nickname': '宠物昵称',
  'upload.nicknamePlaceholder': '糯米',
  'upload.bio': '简短介绍',
  'upload.bioPlaceholder': '专业毛毯质检员。',
  'upload.locationTitle': '宠物的大致位置',
  'upload.locationHelp': '可选。浏览器会先降低位置精度，只保存并公开附近城市。',
  'upload.locationUse': '使用大致位置',
  'upload.locationFinding': '正在查找附近城市…',
  'upload.locationConsent': '我同意与宠物一起公开这个大致城市。',
  'upload.locationRemove': '移除位置',
  'upload.consent': '我有权分享这张照片，并同意它在审核通过后最多公开 90 天。',
  'upload.security': '服务器会移除照片元数据、生成较小的 WebP 副本，并在公开前进行审核。',
  'upload.submit': '提交审核',
  'upload.submitting': '正在提交…',
  'upload.replace': '替换我的宠物',
  'upload.error.photo': '请选择小于 10 MB 的支持格式宠物照片。',
  'upload.error.processing': '无法处理这张照片，请重新选择后再试。',
  'upload.error.nickname': '请输入宠物昵称。',
  'upload.error.consent': '请确认你有权公开这张照片。',
  'upload.error.locationConsent': '请确认公开大致城市，或移除位置。',
  'upload.error.verification': '请完成人机验证。',
  'upload.error.generic': '无法提交宠物，请重试。',
  'upload.error.rateLimited': '提交次数过多，请等待一分钟后重试。',
  'upload.error.locationUnavailable': '无法找到附近城市。你仍可在不添加位置的情况下分享。',
  'upload.formErrors': '请修正标出的项目。',
  'report.title': '举报 {name}',
  'report.close': '关闭举报窗口',
  'report.reason': '原因',
  'report.send': '提交举报',
  'report.sending': '正在发送…',
  'report.done': '完成',
  'report.success': '谢谢，这只宠物将接受审核。',
  'report.error.verification': '请先完成人机验证。',
  'report.error.generic': '无法提交举报。',
  'report.reason.not-a-pet': '不是宠物或动物',
  'report.reason.sexual': '色情内容',
  'report.reason.violent': '血腥或暴力内容',
  'report.reason.hate': '仇恨内容',
  'report.reason.personal-information': '个人信息',
  'report.reason.spam': '垃圾信息或推广',
  'report.reason.other': '其他安全问题',
  'share.title': '复制宠物链接',
  'share.description': '浏览器无法自动复制。请选择下面的链接并手动复制。',
  'share.close': '关闭分享窗口',
  'share.link': '宠物分享链接',
  'share.select': '选中链接',
  'share.done': '完成',
  'share.copied': '链接已复制。',
  'share.shared': '已分享。',
  'share.manual': '请从窗口中复制链接。',
  'dialog.cancel': '取消',
  'petPage.eyebrow': '有人与你分享了一只宠物',
  'petPage.tapHint': '点击照片，送出一点爱意。',
  'petPage.more': '遇见更多宠物',
  'petPage.unavailableTitle': '这只宠物已不再公开',
  'petPage.unavailableBody': '它可能已被替换、删除、移除，或已达到 90 天分享期限。',
  'petPage.loadFailedTitle': '无法加载这只宠物',
  'petPage.tryAgain': '重试',
  'petPage.privacy': '公开宠物照片经过审核、移除元数据，并在 90 天后删除。',
  'review.private': '私密审核',
  'review.title': '审核社区宠物',
  'review.description': '请同时检查照片和资料文字。邮件链接会在七天后过期，并在作出决定后失效。',
  'review.opening': '正在打开安全审核…',
  'review.invalid': '审核链接无效、已过期或已经使用。',
  'review.imageMissing': '审核照片已不可用。',
  'review.reason': '审核原因：{reason}',
  'review.expires': '链接有效至 {date}。',
  'review.keep': '保留公开状态',
  'review.publish': '批准并发布',
  'review.remove': '移除宠物',
  'review.reject': '拒绝投稿',
  'review.confirmTitle': '确认审核决定',
  'review.confirmBody': '保存决定后，这个一次性审核链接将立即失效。',
  'review.saved': '决定已保存：{action}。',
  'review.saveFailed': '无法保存审核决定。',
  'footer.by': '一个',
  'footer.brand': 'Orangely 项目',
  'footer.privacy': '隐私',
  'footer.terms': '条款',
  'footer.contact': '联系',
  'footer.nav': '法律与联系方式',
  'notFound.eyebrow': '404 — 宠物走丢了',
  'notFound.title': '这个页面溜走了。',
  'notFound.body': '首页的小猫还在等你，全球计数也在那里。',
  'notFound.action': '返回 Pet Clicker',
  'legal.updated': '生效及最后更新日期：2026 年 7 月 30 日',
};

export type TranslationKey = keyof typeof en;
export type TranslationParams = Record<string, string | number>;

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number) => string;
  formatDate: (value: string | number | Date) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function storedLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_STORAGE_KEY) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/gu, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key)
      ? String(params[key])
      : match,
  );
}

export function LocaleProvider({children}: {children: ReactNode}) {
  const [locale, setLocaleState] = useState<Locale>(storedLocale);

  const setLocale = useCallback((nextLocale: Locale) => {
    setLocaleState(nextLocale);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    } catch {
      // The active locale can still be retained for this page load.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      interpolate((locale === 'zh' ? zh : en)[key], params),
    [locale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      formatNumber: (number) =>
        new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US').format(number),
      formatDate: (date) =>
        new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }).format(new Date(date)),
    }),
    [locale, setLocale, t],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useI18n(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error('useI18n must be used inside LocaleProvider');
  }
  return context;
}
