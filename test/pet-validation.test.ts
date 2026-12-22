import {describe, expect, it} from 'vitest';
import {
  PET_BIO_MAX_LENGTH,
  PET_NICKNAME_MAX_LENGTH,
  validatePetText,
} from '../shared/pet-validation';
import {detectBrowserLocale} from '../src/lib/locale';
import {verifyTurnstile} from '../worker/community/auth';

describe('validatePetText', () => {
  it('normalizes whitespace and accepts valid nicknames and bios', () => {
    expect(validatePetText('  Mochi   Cat  ', 'nickname')).toEqual({
      ok: true,
      value: 'Mochi Cat',
    });
    expect(validatePetText('麻薯 🐱', 'nickname')).toEqual({
      ok: true,
      value: '麻薯 🐱',
    });
    expect(validatePetText('   ', 'bio')).toEqual({ok: true, value: ''});
    expect(
      validatePetText('Loves\nwindow\tsunbeams.', 'bio'),
    ).toEqual({
      ok: true,
      value: 'Loves window sunbeams.',
    });
  });

  it('rejects empty nicknames and overlong fields', () => {
    expect(validatePetText('   ', 'nickname')).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(
      validatePetText('a'.repeat(PET_NICKNAME_MAX_LENGTH + 1), 'nickname'),
    ).toEqual({
      ok: false,
      reason: 'too-long',
    });
    expect(validatePetText('a'.repeat(PET_BIO_MAX_LENGTH + 1), 'bio')).toEqual({
      ok: false,
      reason: 'too-long',
    });
  });

  it('rejects control characters', () => {
    expect(validatePetText('Mochi\u0007', 'nickname')).toEqual({
      ok: false,
      reason: 'control-chars',
    });
    expect(validatePetText('Good boy\u007f', 'bio')).toEqual({
      ok: false,
      reason: 'control-chars',
    });
  });

  it('rejects URLs and social handles in both nicknames and bios', () => {
    for (const sample of [
      'https://example.com',
      'Visit http://pet.example',
      'see www.petclicker.app',
      'follow @mochi_cat',
      '@doggo99',
    ]) {
      expect(validatePetText(sample, 'nickname')).toEqual({
        ok: false,
        reason: 'url-or-handle',
      });
      expect(validatePetText(sample, 'bio')).toEqual({
        ok: false,
        reason: 'url-or-handle',
      });
    }
  });
});

describe('detectBrowserLocale', () => {
  it('selects Chinese when the browser primary language is Chinese', () => {
    expect(detectBrowserLocale(['zh-CN', 'en-US'], 'en-US')).toBe('zh');
    expect(detectBrowserLocale(['zh-TW'], 'en')).toBe('zh');
    expect(detectBrowserLocale(['ZH-Hans'])).toBe('zh');
    expect(detectBrowserLocale([], 'zh-HK')).toBe('zh');
    expect(detectBrowserLocale(undefined, 'zh')).toBe('zh');
  });

  it('defaults to English when the primary language is non-Chinese or missing', () => {
    expect(detectBrowserLocale(['en-US', 'zh-CN'], 'zh-CN')).toBe('en');
    expect(detectBrowserLocale(['fr-FR'], 'fr-FR')).toBe('en');
    expect(detectBrowserLocale([], '')).toBe('en');
    expect(detectBrowserLocale()).toBe('en');
  });
});

describe('verifyTurnstile', () => {
  const realEnv = {
    TURNSTILE_SECRET: '0x4AAAAAARealSecretKeyForTests',
    PUBLIC_BASE_URL: 'https://petclicker.app',
  };

  it('sends form-encoded siteverify payload with remoteip and pins hostname and action', async () => {
    let capturedUrl = '';
    let capturedContentType = '';
    let capturedBody = '';
    const fetcher: typeof fetch = async (input, init) => {
      capturedUrl = typeof input === 'string' ? input : input.toString();
      capturedContentType =
        new Headers(init?.headers).get('Content-Type') ?? '';
      capturedBody = String(init?.body ?? '');
      return Response.json({
        success: true,
        hostname: 'PETCLICKER.APP',
        action: 'upload',
      });
    };

    const ok = await verifyTurnstile('valid-token', realEnv, {
      remoteIp: '203.0.113.42',
      expectedAction: 'upload',
      fetcher,
    });

    expect(ok).toBe(true);
    expect(capturedUrl).toBe(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    );
    expect(capturedContentType).toBe('application/x-www-form-urlencoded');
    const params = new URLSearchParams(capturedBody);
    expect(params.get('secret')).toBe(realEnv.TURNSTILE_SECRET);
    expect(params.get('response')).toBe('valid-token');
    expect(params.get('remoteip')).toBe('203.0.113.42');
    expect(params.get('idempotency_key')).toMatch(/^[0-9a-f-]{36}$/iu);
  });

  it('rejects hostname or action mismatches for real secrets', async () => {
    const wrongHost: typeof fetch = async () =>
      Response.json({
        success: true,
        hostname: 'evil.example',
        action: 'upload',
      });
    expect(
      await verifyTurnstile('tok', realEnv, {
        expectedAction: 'upload',
        fetcher: wrongHost,
      }),
    ).toBe(false);

    const missingHost: typeof fetch = async () =>
      Response.json({success: true, action: 'upload'});
    expect(
      await verifyTurnstile('tok', realEnv, {
        expectedAction: 'upload',
        fetcher: missingHost,
      }),
    ).toBe(false);

    const wrongAction: typeof fetch = async () =>
      Response.json({
        success: true,
        hostname: 'petclicker.app',
        action: 'report',
      });
    expect(
      await verifyTurnstile('tok', realEnv, {
        expectedAction: 'upload',
        fetcher: wrongAction,
      }),
    ).toBe(false);
  });

  it('skips hostname and action pinning for official test secrets', async () => {
    const synthetic: typeof fetch = async () =>
      Response.json({
        success: true,
        hostname: 'example.com',
        action: '',
      });
    for (const secret of [
      'test-only',
      '1x0000000000000000000000000000000AA',
    ]) {
      expect(
        await verifyTurnstile(
          'tok',
          {TURNSTILE_SECRET: secret, PUBLIC_BASE_URL: 'https://petclicker.app'},
          {expectedAction: 'report', fetcher: synthetic},
        ),
      ).toBe(true);
    }
  });

  it('fails closed on invalid tokens, HTTP failures, bad JSON, and network errors', async () => {
    const neverFetch: typeof fetch = async () => {
      throw new Error('should not fetch');
    };
    expect(await verifyTurnstile('', realEnv, {fetcher: neverFetch})).toBe(
      false,
    );
    expect(
      await verifyTurnstile('x'.repeat(2049), realEnv, {fetcher: neverFetch}),
    ).toBe(false);
    expect(
      await verifyTurnstile(
        'tok',
        {TURNSTILE_SECRET: ''},
        {fetcher: neverFetch},
      ),
    ).toBe(false);

    const status500: typeof fetch = async () =>
      new Response('upstream error', {status: 500});
    expect(await verifyTurnstile('tok', realEnv, {fetcher: status500})).toBe(
      false,
    );

    const badJson: typeof fetch = async () => new Response('not-json');
    expect(await verifyTurnstile('tok', realEnv, {fetcher: badJson})).toBe(
      false,
    );

    const networkError: typeof fetch = async () => {
      throw new TypeError('network down');
    };
    expect(await verifyTurnstile('tok', realEnv, {fetcher: networkError})).toBe(
      false,
    );
  });
});
