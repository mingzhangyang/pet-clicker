import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {detectBrowserLocale, type Locale} from './locale';

export {detectBrowserLocale, type Locale};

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
  'menu.journal': 'Journal',
  'game.level': 'Level {level}',
  'facts.collection': 'Fact cards',
  'facts.collectionCount': '{current}/{total} fact cards',
  'facts.collectionComplete': '{current}/{total} fact cards · Complete',
  'facts.newUnlocked': 'New field note',
  'facts.viewCard': 'Open field note',
  'facts.dismiss': 'Dismiss card',
  'facts.dialogTitle': 'Your fact cards',
  'facts.close': 'Close fact cards',
  'facts.back': 'Back to collection',
  'facts.lockedCard': 'Undiscovered card {number}, {tier}',
  'facts.unlockedAt': 'Unlocked at Level {level}',
  'facts.readSource': 'Read the study',
  'facts.source': 'Research source',
  'facts.fieldNote': 'Field note',
  'facts.discovered': 'Discovered',
  'facts.undiscovered': 'Undiscovered',
  'facts.cardPosition': 'Card {current} of {total}',
  'facts.completeStamp': 'Collection complete',
  'facts.tier1Label': 'Volume one',
  'facts.tier2Label': 'Volume two',
  'facts.tier2Intro': 'A second set for anyone still leveling up.',
  'facts.disclaimer':
    'These cards summarize findings from specific studies. Every pet is an individual and may behave differently.',
  'facts.category.cat': 'Cats',
  'facts.category.dog': 'Dogs',
  'facts.category.other': 'Other companions',
  'facts.levelAnnouncement':
    'Level {level} reached! New fact card unlocked: {title}.',
  'game.globalAffection': 'Global affection',
  'game.globalAffectionShort': 'Global',
  'game.affectionLoading': 'Loading',
  'presence.justYou': 'Just you right now',
  'presence.liveCount': '{count} here right now',
  'streak.dayCountLabel': '{count}-day streak',
  'streak.milestoneEyebrow': 'Welcome back',
  'streak.milestoneTitle': '{count} days and counting',
  'streak.milestoneTeaser': 'You’ve visited {count} days in a row.',
  'streak.milestoneBody':
    'Miss a day and nothing is lost — come back whenever works, and your best streak stays saved right here.',
  'streak.personalBest': 'Personal best: {count} days',
  'streak.dismiss': 'Dismiss',
  "map.citiesFailed": "City totals could not be refreshed. Any shown totals are the last available snapshot.",
  "map.stream.connecting": "Connecting to live activity…",
  "map.stream.live": "Live activity connected",
  "map.stream.reconnecting": "Live activity reconnecting…",
  "map.localPulse": "Your tap",
  "map.remotePulse": "Another player’s tap",
  "map.snapshot": "City totals refresh about once a minute. Live taps appear as pulses; totals update on the next refresh.",
  "upload.locationSkip": "Continue without a location",
  "upload.error.locationUnsupported": "This browser cannot provide a location. You can continue without one.",
  "upload.error.locationDenied": "Location permission was denied. Allow it in browser settings and retry, or continue without a location.",
  "upload.error.locationTimeout": "Location took too long. Retry when ready, or continue without a location.",
  "upload.error.locationImprecise": "This location is too approximate to choose a city reliably. Retry, or continue without a location.",
  "upload.error.locationNetwork": "The city lookup could not connect. Check your connection and retry, or continue without a location.",
  "upload.error.locationRateLimited": "Too many city lookups. Wait a minute and retry, or continue without a location.",
  "facts.nextLevelReward": "Next knowledge card at Level {level}.",
  "facts.nextStreakReward": "A return reward unlocks at {days} visit-streak days. Missing a day has a little grace.",
  "facts.unlockLevel": "Reach Level {level}",
  "facts.unlockEither": "Reach Level {level} or {days} visit-streak days",
  "game.comboMilestone": "{count} taps in a row — a little extra love!",
  "global.milestoneTitle": "A little love adds up",
  "global.milestoneBody": "Together, players have reached {count} shared interactions.",
  "global.milestoneShare": "Share this milestone",
  "global.milestoneShareText": "Together we’ve reached {count} shared pet interactions on Pet Clicker. Come send a little affection.",
  "global.milestoneDismiss": "Dismiss global milestone",
  "share.petTitle": "Meet {name} on Pet Clicker",
  "share.petText": "Send {name} a little affection on Pet Clicker.",
  'game.eyebrow': 'Meet a pet from somewhere in the world',
  'game.title': 'Pet an animal. Make their day.',
  'game.description':
    'Tap a community pet, grow the shared counter, or publish your own companion after a safety review.',
  'game.noAccount': 'No account or location is required.',
  'game.petDefault': 'Pet the animal',
  'game.petNamed': 'Pet {name}',
  'game.imageAlt': '{name}, a community pet',
  'game.yourAffection': 'Your affection',
  'game.tapHint': 'Tap the pet to send +5 affection.',
  'game.affectionGain': '+5 Affection',
  'game.feedbackSweet': 'Sweet! +5',
  'game.feedbackHappy': 'So happy! +5',
  'game.feedbackWarm': 'Warm fuzzies +5',
  'game.feedbackGlad': 'Glad you’re here +5',
  'game.trickHop': 'Boing! +5',
  'game.trickFlip': 'Somersault! +5',
  'game.trickSpin': 'Twirl! +5',
  'game.trickDash': 'Zoomies! +5',
  'game.progress': '{current} of 100 toward the next level',
  'game.levelUp': 'Level {level} reached!',
  'game.meetAnother': 'Meet another',
  'game.publish': 'Publish my pet',
  'game.replace': 'Replace my pet',
  'game.viewMine': 'View my pet',
  'game.showCommunity': 'Show community pet',
  'game.openPetPage': 'Open pet page',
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
  'map.explore': 'Explore the pet map',
  'map.recentActivity': 'Someone just petted one in {city}',
  'map.collapse': 'Hide the pet map',
  'map.description':
    'Public markers show optional city-level pet locations. Live pulses never reveal a visitor’s location.',
  'map.loading': 'Loading pet cities…',
  'map.failed': 'The pet map is temporarily unavailable.',
  'map.empty': 'No pets have shared a city yet.',
  'map.markerLabelSingle':
    '{location}: {pets} pet, {affection} affection. Meet a pet here.',
  'map.markerLabelPlural':
    '{location}: {pets} pets, {affection} affection. Meet a pet here.',
  'map.privacy': 'Markers show public city-level locations, never exact addresses.',
  'map.dataCredit': 'Location data © GeoNames',
  'map.footnote':
    'Live pulses use a pet’s public city or a randomized visual position; visitors are never located when they click.',
  'upload.eyebrow': 'Join the community',
  'upload.title': 'Share your pet',
  'upload.close': 'Close upload dialog',
  'upload.photo': 'Pet photo',
  'upload.photoHelp': 'Choose or drop a JPEG, PNG, or WebP up to 10 MB',
  'upload.dropActive': 'Drop your pet photo here',
  'upload.stepPhoto': 'Step 1 of 2 · Adjust photo',
  'upload.stepDetails': 'Step 2 of 2 · Pet details',
  'upload.continue': 'Continue',
  'upload.back': 'Back',
  'upload.photoReady': 'Photo ready',
  'upload.editPhoto': 'Edit photo',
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
  'upload.preparingReplacement': 'Preparing new photo…',
  'upload.nickname': 'Pet nickname',
  'upload.nicknamePlaceholder': 'Mochi',
  'upload.bio': 'Short introduction',
  'upload.bioPlaceholder': 'Professional blanket inspector.',
  'upload.locationTitle': 'Approximate pet location',
  'upload.locationHelp':
    'Optional. Your browser rounds the position before sending it. Only a nearby city is saved and shown publicly.',
  'upload.locationUse': 'Use approximate location',
  'upload.locationAdd': 'Add approximate location',
  'upload.locationFinding': 'Finding nearby city…',
  'upload.locationConsent': 'I agree to publish this approximate city with my pet.',
  'upload.locationRemove': 'Remove location',
  'upload.consent':
    'I have permission to share this photo and agree that it may be shown publicly for up to 90 days after moderation.',
  'upload.security':
    'The server removes photo metadata, creates a smaller WebP copy, and reviews it before publication.',
  'upload.securityLearnMore': 'How photos are handled',
  'upload.submit': 'Submit for review',
  'upload.verification': 'Human verification',
  'upload.submitting': 'Submitting…',
  'upload.replace': 'Replace my pet',
  'upload.error.photo': 'Choose a supported pet photo under 10 MB.',
  'upload.error.singlePhoto': 'Choose one pet photo at a time.',
  'upload.error.processing':
    'This photo could not be prepared. Choose another photo and try again.',
  'upload.error.nickname': 'Enter a pet nickname.',
  'upload.error.noLinks': 'Links and @handles are not allowed here.',
  'upload.error.consent': 'Confirm that you have permission to publish this photo.',
  'upload.error.locationConsent': 'Confirm the approximate city or remove it.',
  'upload.error.verification': 'Complete human verification.',
  'upload.error.generic': 'Your pet could not be submitted. Please try again.',
  'upload.error.rateLimited': 'Too many submissions. Please wait a minute and try again.',
  'upload.error.locationUnavailable':
    'The city lookup is temporarily unavailable. Retry later, or continue without a location.',
  'upload.error.locationNotFound':
    'No nearby city could be found. You can still share without a location.',
  'upload.formErrors': 'Please fix the highlighted fields.',
  'turnstile.loadFailed':
    'Human verification could not load. Check your connection and try again.',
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
  'share.title': 'Copy share link',
  'share.description':
    'Your browser could not copy automatically. Select the link below and copy it manually.',
  'share.close': 'Close share dialog',
  'share.link': 'Share link',
  'share.select': 'Select link',
  'share.done': 'Done',
  'share.copied': 'Link copied.',
  'share.shared': 'Shared.',
  'share.manual': 'Copy the link from the dialog.',
  'share.messageTitle': 'Copy share message',
  'share.messageDescription':
    'Your browser could not copy automatically. Select the message below and copy it manually.',
  'share.message': 'Share message',
  'share.selectMessage': 'Select message',
  'share.messageCopied': 'Message copied.',
  'share.manualMessage': 'Copy the message from the dialog.',
  'dialog.cancel': 'Cancel',
  'petPage.eyebrow': 'Meet {name}',
  'petPage.intro': "This is {name}'s own little corner of Pet Clicker.",
  'petPage.storyLabel': 'A little about {name}',
  'petPage.pettedCount': '{count} times petted',
  'petPage.tapHint': 'Tap the photo to send +5 affection.',
  'petPage.more': 'Meet more pets',
  'petPage.visitEyebrow': 'Your visit',
  'petPage.visitTitle': 'A little time with {name}',
  'petPage.visitBody':
    'Tap the portrait, build your own progress, and leave a little affection behind.',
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
  'footer.journal': 'Journal',
  'footer.privacy': 'Privacy',
  'footer.terms': 'Terms',
  'footer.contact': 'Contact',
  'footer.nav': 'Legal and contact links',
  'notFound.eyebrow': '404 — Missing pet',
  'notFound.title': 'This page wandered off.',
  'notFound.body': 'The cat is still waiting on the home page, along with the global counter.',
  'notFound.action': 'Return to Pet Clicker',
  'legal.updated': 'Effective and last updated: December 22, 2026',
  'streak.detailsTitle': 'Your visit streak',
  'streak.detailsClose': 'Close streak details',
  'streak.currentDays': '{count} days in a row',
  'streak.currentDaySingle': '1 day so far',
  'streak.nextMilestone': 'Next milestone: {days} days',
  'streak.allMilestones': 'You have reached every visit milestone.',
  'facts.share': 'Share this fact',
  'facts.shareText': '{title} — {teaser}',
  'game.previousPet': 'Previous pet',
  'menu.ownerKey': 'Owner key',
  'ownerKey.title': 'Anonymous owner key',
  'ownerKey.close': 'Close owner key',
  'ownerKey.intro':
    'Pet Clicker has no accounts. Your published pet is managed with an anonymous key kept only in this browser.',
  'ownerKey.currentLabel': 'This browser’s key',
  'ownerKey.backupHint':
    'Save this key somewhere private if you want to manage or delete your pet from another device.',
  'ownerKey.copy': 'Copy key',
  'ownerKey.show': 'Show key',
  'ownerKey.hide': 'Hide key',
  'ownerKey.copied': 'Owner key copied.',
  'ownerKey.copyFailed': 'Select and copy the key manually.',
  'ownerKey.restoreTitle': 'Restore a key from another device',
  'ownerKey.restoreLabel': '64-character owner key',
  'ownerKey.restorePlaceholder': 'Paste your 64-character hex key',
  'ownerKey.restoreAction': 'Restore key',
  'ownerKey.restoring': 'Checking key…',
  'ownerKey.invalidFormat': 'Enter a valid 64-character hexadecimal key.',
  'ownerKey.notFound': 'No active pet was found for that key.',
  'ownerKey.verifyFailed':
    'Could not verify that key right now. Try again in a moment.',
  'ownerKey.restored': 'Owner key restored for {name}.',
  'ownerKey.restoredNoStorage':
    'Owner key restored for this visit, but this browser blocked saving it.',
} as const;

export type TranslationKey = keyof typeof en;
export type TranslationParams = Record<string, string | number>;

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number) => string;
  /** Locale-aware short form (`123K`, `1.2亿`) for places too narrow for digits. */
  formatCompactNumber: (value: number) => string;
  formatDate: (value: string | number | Date) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

let cachedZh: Record<TranslationKey, string> | null = null;
let zhPromise: Promise<Record<TranslationKey, string>> | null = null;

function loadZhDictionary(): Promise<Record<TranslationKey, string>> {
  if (cachedZh) return Promise.resolve(cachedZh);
  zhPromise ??= import('./i18n.zh')
    .then((module) => {
      cachedZh = module.zh;
      return module.zh;
    })
    .catch((error) => {
      zhPromise = null;
      throw error;
    });
  return zhPromise;
}

function storedLocale(): Locale {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Fall back to browser language detection.
  }
  if (typeof navigator !== 'undefined') {
    return detectBrowserLocale(navigator.languages, navigator.language);
  }
  return 'en';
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
  const [zhDict, setZhDict] = useState<Record<TranslationKey, string> | null>(
    () => cachedZh,
  );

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

  useEffect(() => {
    if (locale !== 'zh' || zhDict) return;
    let disposed = false;
    void loadZhDictionary()
      .then((dict) => {
        if (!disposed) setZhDict(dict);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [locale, zhDict]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => {
      const dictionary = locale === 'zh' && zhDict ? zhDict : en;
      return interpolate(dictionary[key], params);
    },
    [locale, zhDict],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      formatNumber: (number) =>
        new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US').format(number),
      formatCompactNumber: (number) =>
        new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
          notation: 'compact',
        }).format(number),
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
