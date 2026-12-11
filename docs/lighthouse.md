# Lighthouse — pagerpete.com

Measured against **https://pagerpete.com/** with Lighthouse **13.6.0** (Chrome headless).

Captured **2026-11-26 ~21:19 America/Mexico_City** (`2026-11-27T03:19Z`).

## Category scores

| Form factor | Performance | Accessibility | Best Practices | SEO |
|-------------|-------------|---------------|----------------|-----|
| Mobile | **100** | **100** | **100** | **100** |
| Desktop | **100** | **100** | **100** | **100** |

## Core metrics

| Metric | Mobile | Desktop |
|--------|--------|---------|
| LCP | 1.3 s | 0.4 s |
| CLS | 0 | 0 |
| TBT | 0 ms | 0 ms |
| FCP | 1.0 s | 0.3 s |
| Speed Index | 1.4 s | 0.4 s |
| TTI | 1.3 s | 0.4 s |

No failing accessibility or CLS audits. Remaining insights (render-blocking CSS, network dependency tree; mobile max potential FID ~140 ms) did not drop category scores — left alone as non-cheap wins.

## Artifacts

| File | Contents |
|------|----------|
| [verification/lighthouse-2026-11-26/scores.json](verification/lighthouse-2026-11-26/scores.json) | Machine-readable category + metric summary |

Re-run after large CSS/JS changes:

```sh
npx lighthouse https://pagerpete.com --only-categories=performance,accessibility,best-practices,seo \
  --form-factor=mobile --screenEmulation.mobile \
  --output=html --output-path=docs/verification/lighthouse-YYYY-MM-DD/mobile \
  --chrome-flags="--headless --no-sandbox --disable-gpu" --quiet

npx lighthouse https://pagerpete.com --only-categories=performance,accessibility,best-practices,seo \
  --preset=desktop \
  --output=html --output-path=docs/verification/lighthouse-YYYY-MM-DD/desktop \
  --chrome-flags="--headless --no-sandbox --disable-gpu" --quiet
```

Related: [public-example.md](public-example.md) (perf/a11y gates), [security-posture.md](security-posture.md) (scanner evidence norms — do not invent grades).
