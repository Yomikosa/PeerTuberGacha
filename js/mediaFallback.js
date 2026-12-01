/**
 * PeerTuberガチャ - SVGフォールバック画像生成（サムネイル・アバター・インスタンスロゴ）
 */

export function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function makeThumbSvg(title, tag = 'VIDEO', c1 = '#1e293b', c2 = '#475569') {
  const safeTitle = escapeXml(String(title || '').slice(0, 18));
  const safeTag = escapeXml(String(tag || 'VIDEO').slice(0, 12));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="320" height="180" fill="url(#g)"/>
    <circle cx="275" cy="35" r="56" fill="#fff" fill-opacity="0.1"/>
    <circle cx="42" cy="154" r="70" fill="#000" fill-opacity="0.16"/>
    <rect x="16" y="16" rx="8" width="88" height="22" fill="#000" fill-opacity="0.34"/>
    <text x="60" y="31" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="11" font-weight="800">${safeTag}</text>
    <circle cx="160" cy="86" r="24" fill="#000" fill-opacity="0.28"/>
    <polygon points="153,74 153,98 175,86" fill="#fff" fill-opacity="0.94"/>
    <text x="160" y="148" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="13.5" font-weight="800">${safeTitle}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

export function makeAvatarSvg(name, c1 = '#3f3f46', c2 = '#18181b') {
  const ch = escapeXml(Array.from(String(name || 'P'))[0] || 'P');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" fill="url(#g)"/>
    <circle cx="96" cy="24" r="28" fill="#fff" fill-opacity="0.1"/>
    <text x="60" y="76" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="50" font-weight="900">${ch}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

export function makeInstanceLogoSvg(instanceName) {
  const ch = escapeXml((Array.from(String(instanceName || 'P'))[0] || 'P').toUpperCase());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs>
      <linearGradient id="ig" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f1680d"/>
        <stop offset="100%" stop-color="#e11d48"/>
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill="url(#ig)"/>
    <text x="32" y="43" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="30" font-weight="900">${ch}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}
