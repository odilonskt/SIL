// Auditoria de layout e acessibilidade da página aberta no playwright-cli.
// Uso (a partir da raiz do repositório, com o frontend rodando):
//   playwright-cli goto http://127.0.0.1:3000/login
//   playwright-cli run-code --filename=packages/frontend/scripts/a11y-audit.js
// O run-code não tem require/fs: o axe-core é injetado por addScriptTag({ path }),
// resolvido a partir da raiz do repositório (node_modules hoisted). Ver docs/FRONTEND_UI.md.
async (page) => {
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
  // Tab real do teclado: foco programático não ativa :focus-visible, e sem ele o anel não aparece.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Tab');

  return await page.evaluate(async () => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };

    // Converte qualquer cor CSS (oklch, color-mix, rgb...) em [r, g, b, a] pelo próprio navegador.
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const toRgba = (css) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const lum = ([r, g, b]) => {
      const f = (v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const backdrop = (el) => {
      for (let n = el; n; n = n.parentElement) {
        const [r, g, b, a] = toRgba(getComputedStyle(n).backgroundColor);
        if (a > 0.99) return [r, g, b];
      }
      return [255, 255, 255]; // nenhum ancestral opaco: o canvas do navegador é branco
    };

    const root = document.documentElement;
    const overflow = {
      innerWidth: window.innerWidth,
      scrollWidth: root.scrollWidth,
      horizontalScroll: root.scrollWidth > window.innerWidth,
    };

    // Alvos acionáveis: menor lado visível de cada controle. Fora da conta: o que o usuário não aciona
    // (aria-hidden, pointer-events:none, o <input> escondido que o Radix cria, skip link de 1 px sem foco)
    // e links dentro de uma frase (exceção "inline" do WCAG 2.5.8). Checkbox/radio contam pelo rótulo
    // associado, que é a área clicável de fato.
    const isInlineLink = (el) =>
      el.tagName === 'A' &&
      getComputedStyle(el).display === 'inline' &&
      !!el.parentElement &&
      el.parentElement.textContent.replace(el.textContent, '').trim().length > 0;
    const targets = [...document.querySelectorAll(
      'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], [tabindex]:not([tabindex="-1"])'
    )].filter(visible).filter((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return el.getAttribute('aria-hidden') !== 'true' && s.pointerEvents !== 'none' && r.width > 1 && r.height > 1 && !isInlineLink(el);
    }).map((el) => {
      const isCheck = el.getAttribute('role') === 'checkbox' || el.type === 'checkbox' || el.type === 'radio';
      const label = isCheck ? (el.closest('label') || (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]'))) : null;
      const r = (label || el).getBoundingClientRect();
      return { el: el.tagName.toLowerCase() + ':' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) };
    });
    const smallest = targets.reduce((m, t) => (Math.min(t.w, t.h) < Math.min(m.w, m.h) ? t : m), targets[0] || { w: 0, h: 0 });
    const targetReport = {
      count: targets.length,
      smallest,
      below24: targets.filter((t) => Math.min(t.w, t.h) < 24).length,
      below44: targets.filter((t) => Math.min(t.w, t.h) < 44).length,
      offenders24: targets.filter((t) => Math.min(t.w, t.h) < 24).slice(0, 6).map((t) => t.el + ' ' + t.w + 'x' + t.h),
      offenders44: targets.filter((t) => Math.min(t.w, t.h) < 44).slice(0, 8).map((t) => t.el + ' ' + t.w + 'x' + t.h),
    };

    // Anel de foco do primeiro controle que recebeu Tab: cor do contorno ou do anel mais externo contra o fundo.
    const first = document.activeElement === document.body ? null : document.activeElement;
    let focus = { note: 'nada recebeu foco com Tab' };
    if (first) {
      const s = getComputedStyle(first);
      // O anel (ring) é uma sombra sem deslocamento nem desfoque e com espalhamento > 0; a última dessas é a mais externa.
      // Separa as sombras só nas vírgulas fora de parênteses.
      const shadows = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < s.boxShadow.length; i++) {
        const ch = s.boxShadow[i];
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (ch === ',' && depth === 0) {
          shadows.push(s.boxShadow.slice(start, i).trim());
          start = i + 1;
        }
      }
      shadows.push(s.boxShadow.slice(start).trim());
      const rings = shadows.filter((sh) => /\b0px 0px 0px [\d.]+px\b/.test(sh) && !/\b0px 0px 0px 0px\b/.test(sh));
      const lastRing = rings[rings.length - 1];
      const outlineVisible = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
      const ringCss = outlineVisible
        ? s.outlineColor
        : lastRing && (lastRing.match(/^[a-z-]+\([^)]*\)/) || [])[0];
      if (ringCss) {
        const bg = backdrop(first.parentElement || first);
        const [r, g, b, a] = toRgba(ringCss);
        focus = {
          element: first.tagName.toLowerCase(),
          indicator: outlineVisible ? 'outline' : 'box-shadow',
          ringCss,
          contrastVsBackdrop: Number(contrast([r, g, b], bg).toFixed(2)),
          ringAlpha: Number(a.toFixed(2)),
          passes3to1: contrast([r, g, b], bg) >= 3,
        };
      } else {
        focus = { element: first.tagName.toLowerCase(), note: 'sem indicador de foco detectado', boxShadow: s.boxShadow.slice(0, 160) };
      }
      first.blur();
    }

    const axeResult = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    const violations = axeResult.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        nodes: v.nodes.length,
        sample: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
      }));

    return {
      url: location.pathname,
      lang: root.lang,
      dir: root.dir,
      theme: root.classList.contains('dark') ? 'dark' : 'light',
      overflow,
      targets: targetReport,
      focus,
      axe: { seriousOrCritical: violations.length, violations },
    };
  });
}
