import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import LegalLayout from './LegalLayout';
import TermsOfUseZh from './terms.zh';
import {LocaleProvider, useI18n} from '../lib/i18n';
import '../index.css';

function TermsOfUse() {
  const {locale} = useI18n();
  return (
    <LegalLayout
      eyebrow={locale === 'zh' ? '友好规则' : 'The friendly rules'}
      title={locale === 'zh' ? '使用条款' : 'Terms of Use'}
      description={
        locale === 'zh'
          ? '这些条款帮助 Pet Clicker 保持有趣、公平并对所有人可用。'
          : 'These terms keep Pet Clicker fun, fair, and available for everyone.'
      }
    >
      {locale === 'zh' ? (
        <TermsOfUseZh />
      ) : (
        <>
      <section>
        <h2>Agreement</h2>
        <p>
          These Terms of Use apply when you access Pet Clicker at
          petclicker.app. The service is operated by Lingming, an independent
          creator publishing projects under <a href="https://orangely.xyz/">Orangely</a>.
          By using the game, you
          agree to these terms and our <a href="/privacy/">Privacy Policy</a>.
          If you do not agree, please do not use the service.
        </p>
      </section>

      <section>
        <h2>Who may use the game</h2>
        <p>
          Pet Clicker is a general-audience service intended for people age 13
          and older. People under 13 may not submit pet profiles. If you are
          not old enough to enter a binding agreement where you live, use the
          game only with permission from a parent or legal guardian.
        </p>
      </section>

      <section>
        <h2>A small game, not a promise</h2>
        <p>
          Pet Clicker is provided for casual entertainment. Levels, affection,
          pet-specific counts, map markers, and effects have no monetary value. The
          shared global count may change, be corrected, reset, or become
          unavailable during maintenance.
        </p>
        <p>
          Persistent pet markers use an optional, city-level location chosen by
          the submitter. Live pulses use that public pet city or randomized
          display coordinates; they do not show the clicking visitor&apos;s
          location. Location labels and geographic data may be approximate,
          incomplete, or inaccurate.
        </p>
      </section>

      <section>
        <h2>Fair use</h2>
        <p>You agree not to:</p>
        <ul>
          <li>
            use bots, scripts, macros, request automation, or other methods to
            inflate the counter;
          </li>
          <li>
            probe, disrupt, overload, reverse engineer, or bypass limits or
            security controls;
          </li>
          <li>
            send malformed, harmful, unlawful, or deceptive requests; or
          </li>
          <li>interfere with another person&apos;s use of the service.</li>
        </ul>
        <p>
          We may block traffic, discard clicks, or restrict access when
          reasonably necessary to protect the game and its players.
        </p>
      </section>

      <section>
        <h2>Your pet submission</h2>
        <p>
          When you submit a photo, nickname, or introduction, you represent
          that you own it or have permission to share it publicly. You keep
          ownership of your content and grant the Pet Clicker operator a worldwide,
          non-exclusive, royalty-free license to host, transform, moderate,
          display, and distribute it only as needed to operate and promote the
          Pet Clicker service. This license ends when the content is deleted,
          except for limited backups or legal obligations.
        </p>
        <p>
          Approved pet profiles receive a public link. You and other visitors
          may share that link while the profile remains public. Replacing,
          deleting, removing, or expiring a pet disables its Pet Clicker link,
          but third-party recipients or services may retain copies or cached
          previews obtained while it was public.
        </p>
        <p>
          Submit only genuine pet or animal content suitable for a friendly,
          all-ages audience. Do not submit people as the primary subject,
          sexual or graphic content, hate, harassment, illegal content,
          impersonation, spam, copyrighted material you cannot share, or
          personal details such as addresses and contact information.
        </p>
        <p>
          You may optionally request a nearby city from your browser location
          and agree to publish it with the pet. Do not use this feature to
          misrepresent another person&apos;s location. Pet Clicker does not
          accept or publish a street address through the location control.
        </p>
        <p>
          Submissions are reviewed automatically and may be reviewed by a
          person. We may reject, remove, or decline to display content, respond
          to reports, and change moderation rules to keep the service safe.
          Moderation is not guaranteed to catch every issue. Use the report
          control or email us if something should be reviewed.
        </p>
        <p>
          The anonymous owner key saved by your browser is the only control for
          checking status, replacing, or deleting a submission. You are
          responsible for that key. It cannot be recovered if lost.
        </p>
      </section>

      <section>
        <h2>Ownership and third-party materials</h2>
        <p>
          Pet Clicker&apos;s original design, code, branding, and written
          content are owned by the Pet Clicker operator or its contributors and may not be
          copied or republished except as allowed by applicable law or the
          project&apos;s stated license.
        </p>
        <p>
          Open-source software and geographic data remain subject to their own
          licenses. Map boundaries are derived from Natural Earth and packaged
          by world-atlas; approximate city data comes from GeoNames. See the{' '}
          <a href="/third-party-notices.txt">third-party notices</a>.
        </p>
      </section>

      <section>
        <h2>Availability and disclaimers</h2>
        <p>
          The service is provided “as is” and “as available” without warranties
          of uninterrupted operation, accuracy, fitness for a particular
          purpose, or preservation of local or global progress, to the fullest
          extent allowed by law.
        </p>
        <p>
          To the fullest extent allowed by applicable law, the Pet Clicker operator will not be
          liable for indirect, incidental, special, consequential, or
          exemplary losses arising from your use of or inability to use Pet
          Clicker. Nothing in these terms excludes rights or liability that
          cannot legally be excluded.
        </p>
      </section>

      <section>
        <h2>Changes and contact</h2>
        <p>
          We may change the game or these terms. Material changes will be
          announced in the service and will apply prospectively from the stated
          effective date. These terms are interpreted under applicable law
          without limiting any mandatory consumer protections where you live.
        </p>
        <p>
          Questions about these terms can be sent to{' '}
          <a href="mailto:privacy@petclicker.app">
            privacy@petclicker.app
          </a>
          .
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
      <TermsOfUse />
    </LocaleProvider>
  </StrictMode>,
);
