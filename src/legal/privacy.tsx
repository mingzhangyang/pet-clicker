import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import LegalLayout from './LegalLayout';
import PrivacyPolicyZh from './privacy.zh';
import {LocaleProvider, useI18n} from '../lib/i18n';
import '../index.css';

function PrivacyPolicy() {
  const {locale} = useI18n();
  return (
    <LegalLayout
      eyebrow={locale === 'zh' ? '你的隐私' : 'Your privacy'}
      title={locale === 'zh' ? '隐私政策' : 'Privacy Policy'}
      description={
        locale === 'zh'
          ? 'Pet Clicker 允许人们在不创建账号的情况下分享宠物。本政策说明上传、公开、审核和保留的数据。'
          : 'Pet Clicker lets people share pets without creating an account. This policy explains what is uploaded, published, moderated, and retained.'
      }
    >
      {locale === 'zh' ? (
        <PrivacyPolicyZh />
      ) : (
        <>
      <section>
        <h2>Who operates Pet Clicker</h2>
        <p>
          Pet Clicker is operated by Lingming, an independent creator publishing
          projects under <a href="https://orangely.xyz/">Orangely</a> (“we”, “us”,
          or “our”). For privacy questions or requests, email{' '}
          <a href="mailto:privacy@petclicker.app">
            privacy@petclicker.app
          </a>
          .
        </p>
      </section>

      <section>
        <h2>What the game handles</h2>
        <h3>Clicks and the pet map</h3>
        <p>
          When you pet the animal, the game sends a random event ID, a count of
          one, and map coordinates. If that pet has an optional public city,
          the pulse uses the pet&apos;s public city point; otherwise it uses
          randomized display coordinates. Clicking never requests, infers, or
          broadcasts the visitor&apos;s location.
        </p>
        <p>
          Click details are broadcast briefly to connected players and are not
          stored with a visitor identity or map coordinates. We keep the
          combined global click count and a product analytics event for an
          accepted click. If a public pet was clicked, that analytics event
          contains the pet&apos;s random public identifier.
        </p>

        <h3>Shared pet profiles</h3>
        <p>
          If you choose to share a pet, your photo, pet nickname, and optional
          introduction are uploaded to Pet Clicker. The server validates the
          image, removes embedded metadata by decoding and re-encoding it as a
          smaller WebP file, and stores that copy in Cloudflare R2. Profile
          details, moderation status, publication dates, and the pet&apos;s
          combined interaction count are stored in Cloudflare D1. You may
          optionally add an approximate location while sharing a pet.
        </p>
        <p>
          Approved profiles are available publicly to other visitors for up to
          90 days. A shared profile does not show your name, email address, or
          exact location. Do not include people, contact details, street
          addresses, or other personal information in a photo, nickname, or
          introduction.
        </p>
        <p>
          Each approved profile has a public link that the submitter or another
          visitor may share. The link is not intended for search indexing. If
          you choose the system share control, your browser or operating system
          sends the public link, title, and short description to the app you
          select. That app or service may fetch and cache the public pet photo
          to create a preview under its own terms and privacy policy.
        </p>

        <h3>Optional approximate pet location</h3>
        <p>
          Pet Clicker asks for browser location permission only after you press
          “Use approximate location” in the pet submission form. Providing a
          location is optional. Your browser first rounds latitude and longitude
          to a 0.5-degree grid, so the precise reading does not leave your
          device. The Worker uses a bundled GeoNames city dataset to find a
          nearby city; it does not send the coordinates to a geocoding service.
        </p>
        <p>
          If you separately agree to publish the result, we store and publicly
          display the standardized city, region, country, and city map point
          with the pet. We do not request or store a street address, postal code,
          location history, or the original browser coordinates. You can skip
          the feature, remove the location when replacing a pet, or delete the
          pet and its location together.
        </p>

        <h3>Anonymous owner key</h3>
        <p>
          When you first submit a pet, Pet Clicker creates a random owner key
          and saves it in local storage in that browser. The server stores only
          a cryptographic hash of the key. The key lets the browser check
          review status, replace the pet, or permanently delete the profile and
          image. You can copy a backup of the key or restore a previously saved
          key in another browser from the settings menu, where it is checked
          against <code>/api/my-pet</code> before being saved locally. It is not
          an account, and if you clear browser storage or lose the device
          without a backup we cannot recover it for you.
        </p>
        <p>
          The game also stores a random visitor ID in local storage to apply a
          short per-browser click limit. It does not contain your name or
          contact information. For upload, location lookup, report, and product
          metrics limits, the Worker transforms the connecting IP address into
          a SHA-256 digest before passing it to Cloudflare&apos;s rate-limiting
          service. The digest is not written to D1, product analytics, or
          application logs.
        </p>
        <p>
          The selected language, theme preference, sound preference, local level
          and affection progress, unlocked fact card collection, local visit
          streak dates and counts, dismissed global milestone notifications, and
          the last review result you have opened are also stored in local
          storage. The last item records only your pet&apos;s identifier and its
          review status, so the browser can show you a new result once without
          repeating it. Your browser also keeps a short list of recently seen
          community pets (up to 15) in session storage for the &ldquo;Previous
          pet&rdquo; button; it stays on your device and clears automatically
          when the tab closes. None of this browser-stored data is included in
          product analytics.
        </p>

        <h3>Safety review and reports</h3>
        <p>
          Every uploaded image and profile text is reviewed by an authorized
          person before it can be published, to decide whether it is suitable
          for a friendly, all-ages pet gallery. Community reports are reviewed
          the same way. Review requests reach the reviewer through
          Cloudflare&apos;s email service and contain the pet nickname, the
          reason for review (including reported categories and counts for
          community reports), and a private one-time link that expires after
          seven days. Opening that link shows the reviewer your uploaded photo,
          profile text, and any open report summary. Reports store the pet
          identifier, selected reason, status, and timestamps. If a submission
          is not approved or is removed, a brief moderation note may be saved so
          your submitting browser can see why.
        </p>
        <p>
          Cloudflare Turnstile processes security signals when you submit or
          report a pet to distinguish people from abusive automation.
        </p>

        <h3>Technical service data</h3>
        <p>
          Pet Clicker runs on Cloudflare. Like most internet infrastructure,
          Cloudflare may process limited request metadata such as an IP
          address, browser and network information, timestamps, requested
          paths, and security signals to deliver and protect the service.
        </p>
        <p>
          Worker invocation logs are disabled, while application logs and
          sampled diagnostic traces (currently 1%) are enabled to investigate
          errors and reliability issues. Application logs do not intentionally
          include request bodies, pet photos, raw owner keys, review links, or
          IP addresses. Cloudflare retains enabled logs and traces according to
          the configured Workers Observability limits.
        </p>

        <h3>Privacy-first analytics</h3>
        <p>
          We may use Cloudflare Web Analytics to understand aggregate page
          views, performance, device types, and countries. It does not use
          cookies, local storage, or fingerprinting to recognize you across
          visits, and we do not use advertising analytics.
        </p>
        <p>
          We also use Cloudflare Workers Analytics Engine to count limited
          product events, such as loading the game, reaching the map, opening
          the publishing form, making a first interaction, completing a local
          level, unlocking or opening fact cards and their cited sources,
          reaching a local visit-streak milestone, viewing or using the
          empty-state publish prompt, starting or submitting the publishing
          form, loading a public pet image, opening a shared pet page, starting
          or completing use of the share control, clicking a pet, arriving
          through one of our own campaign links, aggregate concurrent live
          stream connection counts for capacity planning, and the result of a
          submission or safety review. Campaign links record
          only a fixed community label from the <code>utm_source</code>
          parameter; we do not store the full URL, arbitrary parameter values,
          or referrer in product analytics.
          Form failures use only a broad category such as validation, security
          verification, rate limiting, network, or server. These events
          contain an event type, limited context, and a count. Pet-related
          events may include the pet&apos;s random public identifier so we can
          check whether pets receive a reasonably fair share of displays.
        </p>
        <p>
          Product analytics do not contain the browser&apos;s random visitor
          ID, an anonymous owner ID or key, an IP address or network digest,
          email address, browser details, precise location, city, pet photo,
          nickname, introduction, or moderation reason. We use the resulting
          aggregate reports internally and may email a weekly report to an
          authorized Pet Clicker reporting mailbox.
        </p>
      </section>

      <section>
        <h2>Why we process this data</h2>
        <p>We use the limited data described above to:</p>
        <ul>
          <li>operate the global counter, public pet map, and live pulses;</li>
          <li>publish, share, replace, and delete community pet profiles;</li>
          <li>moderate uploads, investigate reports, and prevent abuse;</li>
          <li>keep the service secure, reliable, and responsive;</li>
          <li>diagnose errors and measure aggregate site performance;</li>
          <li>understand aggregate feature use and public pet display fairness;</li>
          <li>prevent abuse, automated clicking, and service disruption; and</li>
          <li>prepare internal aggregate product reports.</li>
        </ul>
        <p>
          Where a legal basis is required, this processing is based on our
          legitimate interests in providing and protecting a lightweight web
          service and, for a voluntary public submission, your request that we
          publish it. We do not sell personal data or use it for targeted
          advertising.
        </p>
      </section>

      <section>
        <h2>Service providers and international processing</h2>
        <p>
          Cloudflare provides hosting, networking, security, real-time
          infrastructure, R2 object storage, D1 database storage, image
          transformation, email delivery, Turnstile, logs, and optional
          aggregate analytics. Cloudflare operates a global
          network and may process service data in countries outside your own,
          including the United States and the European Economic Area. Read{' '}
          <a href="https://www.cloudflare.com/privacypolicy/">
            Cloudflare&apos;s Privacy Policy
          </a>{' '}
          for more information.
        </p>
      </section>

      <section>
        <h2>Storage and retention</h2>
        <p>
          Approved pet profiles and images expire after 90 days. Submissions
          waiting for review expire after seven days. Rejected images
          are removed immediately, while rejection status may remain available
          to the submitting browser for up to seven days. Replaced, deleted,
          and expired image objects are removed by the service&apos;s cleanup
          process. Deleting your pet removes its stored profile, image,
          optional city-level location, moderation cases, reports, and
          anonymous owner record. The combined
          global click count is retained as game state and is not linked to a
          profile of a person.
        </p>
        <p>
          Product analytics events are retained by Cloudflare Workers Analytics
          Engine for up to three months. If a pet is deleted, its profile,
          image, and identifying content are removed from the operational
          service, but historical analytics events containing only its random
          public identifier may remain until that analytics retention period
          ends. Those events do not contain the pet&apos;s photo, nickname,
          introduction, owner key, or an owner or visitor identifier.
        </p>
        <p>
          When a pet is replaced, deleted, removed, or expires, Pet Clicker
          stops serving its profile and preview image. A recipient or
          third-party sharing service may retain a copy or cached preview that
          it obtained while the profile was public; Pet Clicker cannot directly
          remove copies controlled by those third parties.
        </p>
        <p>
          Once a month Pet Clicker records aggregate statistics about the size of
          the community and keeps them indefinitely, so the game can describe how
          it has changed over time. These statistics are counts only: how many
          public pets a country or city held in a given month, and how much
          affection they received. They contain no photo, nickname,
          introduction, pet identifier, or owner identifier, and a city with
          fewer than three public pets is recorded as part of its country rather
          than by name. Deleting a pet does not change counts already recorded
          for earlier months.
        </p>
        <p>
          Pet Clicker stores the anonymous owner key and random visitor ID in
          local storage until you delete the pet or clear the browser data. It
          does not set application cookies. Cloudflare may use strictly
          necessary security cookies when its protections are activated. We
          will add any legally required choices before introducing
          non-essential cookies or tracking.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>
          Pet Clicker is a general-audience service and is not directed to
          children under 13, and people under 13 must not submit photos or
          profile text. We do not knowingly create accounts for or collect
          personal data from children. A parent or guardian who believes a
          child submitted content can delete it from the submitting browser or
          contact us at the address above.
        </p>
      </section>

      <section>
        <h2>Your choices and rights</h2>
        <p>
          Depending on where you live, you may have rights to ask about,
          access, correct, delete, restrict, or object to processing of
          personal data. The browser holding an anonymous owner key can delete
          its pet immediately with the “Delete” control. Pet Clicker has no
          accounts and generally cannot link a click or aggregate counter to a
          particular person. Approximate location is optional and can be
          removed when replacing a pet. If you no longer have the key, contact us with the
          pet nickname and enough detail to locate the submission; we may ask
          for information needed to prevent unauthorized deletion.
        </p>
      </section>

      <section>
        <h2>Changes to this policy</h2>
        <p>
          We may update this policy when the game or its service providers
          change. We will update the date at the top and, for material changes,
          provide a clear notice in the game before the new practices take
          effect.
        </p>
      </section>
        </>
      )}
    </LegalLayout>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <PrivacyPolicy />
    </LocaleProvider>
  </StrictMode>,
);
