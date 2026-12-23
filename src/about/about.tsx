import {Globe2, Heart, ShieldCheck} from 'lucide-react';
import {StrictMode, useEffect, type ComponentType} from 'react';
import {createRoot} from 'react-dom/client';
import Brand from '../components/Brand';
import SettingsMenu from '../components/SettingsMenu';
import SiteFooter from '../components/SiteFooter';
import AboutContentZh from './about.zh';
import {LocaleProvider, useI18n} from '../lib/i18n';
import '../index.css';

interface Highlight {
  icon: ComponentType<{className?: string; 'aria-hidden'?: boolean}>;
  title: string;
  body: string;
}

const highlightsEn: Highlight[] = [
  {
    icon: Heart,
    title: 'One tap is the whole game',
    body: 'Pet the animal on screen. Every tap adds affection, fills your level, and pushes the same global counter everyone else is watching.',
  },
  {
    icon: Globe2,
    title: 'Pets from everywhere',
    body: 'Each visit meets another pet shared by someone else. Owners may add an approximate city, which is what the world map draws.',
  },
  {
    icon: ShieldCheck,
    title: 'Reviewed before it is public',
    body: 'Every submitted photo is stripped of metadata, re-encoded, and read by a human reviewer before anyone else can see it.',
  },
];

const highlightsZh: Highlight[] = [
  {
    icon: Heart,
    title: '一次点击就是全部玩法',
    body: '摸摸屏幕上的小动物。每次点击都会增加爱意、填满你的等级，并推动所有人共享的那个全球计数。',
  },
  {
    icon: Globe2,
    title: '来自世界各地的宠物',
    body: '每次访问都会遇见别人分享的另一只宠物。主人可以选择添加大致城市，世界地图上画的就是这些位置。',
  },
  {
    icon: ShieldCheck,
    title: '公开前先经过审核',
    body: '每张投稿照片都会被移除元数据、重新编码，并由人工审核员看过之后才会对外公开。',
  },
];

/**
 * The product introduction reached from the settings menu.
 *
 * It reuses the legal pages' `legal-document` prose styling so the two kinds of
 * standing pages read as one set, with a short highlight row above it because
 * this one is the page a visitor lands on before deciding to play.
 */
function AboutPage() {
  const {locale, t} = useI18n();
  const zh = locale === 'zh';
  const title = zh ? '关于 Pet Clicker' : 'About Pet Clicker';
  const description = zh
    ? 'Pet Clicker 是一个无需注册的全球宠物互动小游戏：遇见别人分享的宠物、送出爱意，也可以在安全审核后公开自己的伙伴。'
    : 'Pet Clicker is a global petting game with no accounts: meet pets other people shared, send them affection, and publish your own after a safety review.';

  useEffect(() => {
    document.title = `${title} — Pet Clicker`;
    document
      .querySelector<HTMLMetaElement>('meta[name="description"]')
      ?.setAttribute('content', description);
  }, [description, title]);

  return (
    <div className="canvas-atmosphere flex min-h-screen flex-col text-ink-strong">
      <header className="border-b border-hairline/80 bg-canvas-veil/80 px-6 py-5 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
          <Brand compact />
          <div className="flex items-center gap-3">
            <SettingsMenu />
            <a className="footer-link" href="/">
              {t('nav.backToGame')}
            </a>
          </div>
        </div>
      </header>
      <main className="flex-1 px-6 py-14 sm:py-20">
        <div className="mx-auto w-full max-w-3xl">
          <header className="border-b border-hairline pb-10">
            {/* `accent-ink`, not `accent-icon`: the lighter pink is 4.39:1 on
                the light canvas, which is under AA for this text. */}
            <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-accent-ink">
              {zh ? '产品介绍' : 'What this is'}
            </p>
            <h1 className="text-4xl font-black tracking-tight text-ink sm:text-5xl">
              {zh ? '摸摸世界另一端的宠物。' : 'Pet an animal on the other side of the world.'}
            </h1>
            <p className="mt-5 text-lg leading-8 text-ink-muted">{description}</p>
            <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
              <a href="/" className="button-primary">
                {zh ? '开始摸摸' : 'Start petting'}
              </a>
              <img
                src="/motifs/decor-flowerpot.webp"
                alt=""
                width={76}
                height={59}
                className="h-14 w-auto drop-shadow-sm"
                aria-hidden="true"
              />
            </div>
          </header>

          <ul className="my-12 grid gap-4 sm:grid-cols-3">
            {(zh ? highlightsZh : highlightsEn).map((highlight) => (
              <li
                key={highlight.title}
                className="rounded-2xl border border-hairline bg-surface p-5"
              >
                <highlight.icon
                  className="h-5 w-5 text-accent-icon"
                  aria-hidden={true}
                />
                <h2 className="mt-3 text-base font-extrabold text-ink">
                  {highlight.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-ink-muted">
                  {highlight.body}
                </p>
              </li>
            ))}
          </ul>

          <article className="legal-document">
            {zh ? (
              <AboutContentZh />
            ) : (
              <>
                <section>
                  <h2>How the game works</h2>
                  <p>
                    Open the page and a pet is already waiting. Tapping it sends
                    five affection, and one hundred affection completes a level
                    that is kept in this browser. Now and then the pet breaks
                    into a small trick of its own.
                  </p>
                  <p>
                    The counter in the header is shared by everyone playing right
                    now. It is a single live total, updated over a WebSocket, so
                    a tap in another country moves the same number you are
                    looking at. Nothing about the game requires an account, and
                    your language, theme, sound and level are stored only in this
                    browser.
                  </p>
                  <p>
                    “Meet another” swaps in a different community pet. The world
                    map below the game shows the cities pets have been shared
                    from, and picking a marker introduces you to a pet near it.
                  </p>
                </section>

                <section>
                  <h2>Sharing your own pet</h2>
                  <p>
                    “Publish my pet” takes a photo (JPEG, PNG or WebP up to
                    10&nbsp;MB), a nickname and an optional one-line
                    introduction. You position the photo inside the round frame
                    yourself, so the preview is exactly what other people will
                    see.
                  </p>
                  <p>
                    Adding a location is optional. If you allow it, your browser
                    rounds the coordinates before they are ever sent, and only
                    the nearby city is saved and shown. Precise coordinates never
                    leave your device, and visitors are never located when they
                    tap a pet.
                  </p>
                  <p>
                    Submitted pets are held until a human reviewer approves them.
                    Approved pets are public for up to 90 days and get their own
                    shareable page, which search engines are asked not to index.
                    You can replace or permanently delete your pet at any time —
                    ownership is an anonymous key generated in your browser,
                    where it stays.
                  </p>
                </section>

                <section>
                  <h2>Safety and moderation</h2>
                  <p>
                    Only real pets and animals belong here, and the gallery is
                    meant to stay friendly for every age. Photos are decoded and
                    re-encoded before storage, which removes embedded metadata
                    such as camera details and GPS tags, and every public pet
                    carries a report button. Reports go back to a human reviewer,
                    who can take a pet down immediately.
                  </p>
                  <p>
                    Uploading and reporting are protected by a human-verification
                    check and by rate limits, so the shared counter and the
                    gallery stay honest. You can read the step-by-step
                    walk-through in the{' '}
                    <a href="/journal/what-happens-to-a-pet-photo/">
                      photo handling guide
                    </a>
                    .
                  </p>
                </section>

                <section>
                  <h2>Privacy in short</h2>
                  <p>
                    No accounts, no profiles, no advertising trackers. Petting
                    sends a random event ID rather than anything identifying you,
                    and the product statistics we keep are aggregate events with
                    no visitor or owner identifier attached. The full detail is in
                    the <a href="/privacy/">Privacy Policy</a>, and the rules of
                    use are in the <a href="/terms/">Terms of Use</a>.
                  </p>
                </section>

                <section>
                  <h2>Who makes it</h2>
                  <p>
                    Pet Clicker is built and run by Lingming, an independent
                    creator publishing projects under{' '}
                    <a href="https://orangely.xyz/">Orangely</a>. It runs
                    entirely on Cloudflare&apos;s network, which is how one exact
                    global counter can stay live without a server to sign in to.
                  </p>
                  <p>
                    Questions, moderation appeals and privacy requests go to{' '}
                    <a href="mailto:privacy@petclicker.app">
                      privacy@petclicker.app
                    </a>
                    .
                  </p>
                </section>
              </>
            )}
          </article>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <AboutPage />
    </LocaleProvider>
  </StrictMode>,
);
