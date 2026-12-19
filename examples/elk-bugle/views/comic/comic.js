(function () {
  const copy = {
    en: {
      title: 'The elk’s inside voice',
      aria: 'Comic dialogue',
      setup: ['Mom says…', 90],
      advice: [['“Use your', 70], ['inside', 109], ['voice!”', 79]],
      protest: ['But, ', 'Mom…', 89],
      shout: [['I’m', 88], ['OUTSIIIDE!', 112]],
      apology: ['…Sorry, Mom.', 74],
    },
    de: {
      title: 'Die leise Stimme des Hirsches',
      aria: 'Comic-Dialog',
      setup: ['Mama sagt…', 84],
      advice: [['„Nimm die', 68], ['leise', 109], ['Stimme!“', 72]],
      protest: ['Aber, ', 'Mama…', 80],
      shout: [['Ich bin', 84], ['DRAUUUSSEN!', 98]],
      apology: ['…Sorry, Mama.', 70],
    },
    es: {
      title: 'La voz suave del ciervo',
      aria: 'Diálogo de cómic',
      setup: ['Mamá dice…', 84],
      advice: [['“¡Usa tu', 70], ['voz', 112], ['suave!”', 79]],
      protest: ['Pero, ', 'Mamá…', 80],
      shout: [['¡Estoy', 86], ['AFUEEERA!', 108]],
      apology: ['…Perdón, Mamá.', 66],
    },
  };

  const lang = (document.documentElement.lang || 'en').toLowerCase();
  const locale = copy[lang] || copy.en;
  document.title = locale.title;

  const NS = 'http://www.w3.org/2000/svg';
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  document.body.innerHTML = `<svg viewBox="0 0 1280 720" xmlns="${NS}" aria-label="${esc(locale.aria)}">
  <defs>
    <pattern id="blue-dots" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
      <circle cx="5" cy="5" r="2.6" fill="#33bdd6"/>
    </pattern>
    <pattern id="red-dots" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
      <circle cx="5" cy="5" r="2.9" fill="#f35128"/>
    </pattern>
    <radialGradient id="sunburst" cx="47%" cy="40%" r="65%">
      <stop stop-color="#fff68a"/>
      <stop offset=".68" stop-color="#ffdc22"/>
      <stop offset="1" stop-color="#ffae15"/>
    </radialGradient>
    <path id="outline"/>
    <clipPath id="paper"><use href="#outline"/></clipPath>
    <path id="spark" d="M0 -36 Q4 -8 30 -2 Q4 2 0 35 Q-6 3 -30 2 Q-6 -5 0 -36Z"
          stroke="#171322" stroke-width="5"/>
    <g id="ticks" class="yellow" stroke="#171322" stroke-width="5">
      <path d="M-14 -7 L-78 -33 L-67 -54Z M-1 -21 L-34 -83 L-11 -90Z M-31 6 L-72 21 L-78 3Z"/>
    </g>
  </defs>

  <g id="balloon" hidden>
    <use href="#outline" class="ink edge" transform="translate(6 10)"/>
    <use href="#outline" fill="var(--paper)"/>
    <use href="#outline" clip-path="url(#paper)" fill="none" stroke="var(--dots)" stroke-width="38"/>
    <use href="#outline" class="ink" fill="none"/>

    <g id="setup" hidden>
      <use href="#ticks" transform="translate(-179 -70) rotate(-8)"/>
      <g transform="rotate(-4)">
        <path d="M-186 45 Q-102 27 -12 47 Q-105 43 -183 56Z" class="red"/>
        <text y="29" font-size="${locale.setup[1]}">${esc(locale.setup[0])}</text>
      </g>
    </g>
    <g id="advice" hidden>
      <use href="#spark" transform="translate(-190 -100) rotate(-14)" class="yellow"/>
      <use href="#spark" transform="translate(-222 -53) scale(.5)" class="yellow"/>
      <g transform="rotate(3)">
        <text x="-5" y="-49" font-size="${locale.advice[0][1]}">${esc(locale.advice[0][0])}</text>
        <text y="38" font-size="${locale.advice[1][1]}" class="red" letter-spacing="3">${esc(locale.advice[1][0])}</text>
        <text y="104" font-size="${locale.advice[2][1]}">${esc(locale.advice[2][0])}</text>
      </g>
    </g>
    <g id="protest" hidden>
      <text y="29" font-size="${locale.protest[2]}" transform="rotate(-3)">${esc(locale.protest[0])}<tspan class="red">${esc(locale.protest[1])}</tspan></text>
      <use href="#spark" transform="translate(195 -73) rotate(12) scale(.8)" class="yellow"/>
    </g>
    <g id="shout" hidden>
      <g transform="rotate(-4)">
        <path d="M-80 -54 L-145 -83 L-132 -92Z M-93 -44 L-164 -42 L-156 -58Z
                 M84 -55 L132 -95 L144 -82Z M97 -46 L157 -60 L163 -45Z"/>
        <text y="-29" font-size="${locale.shout[0][1]}">${esc(locale.shout[0][0])}</text>
        <text y="72" font-size="${locale.shout[1][1]}" class="red pop" style="filter:drop-shadow(3px 5px 0 #171322)">${esc(locale.shout[1][0])}</text>
      </g>
    </g>
    <g id="apology" hidden>
      <text x="-3" y="24" font-size="${locale.apology[1]}" transform="rotate(2)">${esc(locale.apology[0])}</text>
      <g fill="#46dcff" stroke="#171322" stroke-width="5">
        <path d="M180 -85 Q192 -150 211 -133 Q233 -114 180 -85Z"/>
        <path d="M210 -72 Q262 -111 263 -85 Q263 -69 210 -72Z"/>
      </g>
    </g>
  </g>
</svg>`;

  // Balloon centers stay put for reading. Only the tail tracks the moving muzzle.
  // Each sample is [master time in ms, tip x, tip y] in the original 1280 × 720 frame.
  const lines = [
    { id: 'setup', start: 380, end: 2890, cx: 310, cy: 458, shape: oval,
      tips: [[380, 765, 530], [1600, 842, 565], [2000, 887, 549], [2320, 930, 564], [2890, 890, 554]] },
    { id: 'advice', start: 2960, end: 5770, cx: 995, cy: 191, shape: quote,
      tips: [[2960, 978, 488], [3730, 871, 512], [4400, 830, 562], [4620, 855, 587],
             [4800, 915, 623], [5200, 985, 605], [5770, 1112, 588]] },
    { id: 'protest', start: 5890, end: 8160, cx: 318, cy: 462, shape: oval,
      tips: [[5890, 1002, 615], [6800, 965, 570], [7600, 968, 570], [7830, 1014, 551], [8160, 998, 535]] },
    { id: 'shout', start: 8260, end: 11060, cx: 951, cy: 180, shape: burst,
      tips: [[8260, 1118, 504], [8400, 1128, 505], [8660, 1097, 480], [9000, 1082, 505],
             [9200, 1031, 481], [9400, 1024, 502], [9600, 1036, 530], [9800, 1047, 492],
             [10000, 1048, 506], [10200, 1069, 541], [10400, 1060, 505], [10600, 1067, 500],
             [10800, 1076, 584], [11060, 1097, 641]] },
    // The elk disappears behind a tree. His last line comes from offscreen.
    { id: 'apology', start: 13000, end: 15061, cx: 696, cy: 309, shape: oval,
      tips: [[13000, 1235, 394]] },
  ];

  function oval(x, y) {
    return `M151 72 C63 110 -243 115 -254 3 C-265 -127 246 -135 254 -9 Q257 29 212 54
      C293 90 ${x - 125} ${y + 64} ${x} ${y} C${x - 109} ${y + 102} 263 137 151 72 Z`;
  }

  function quote(x, y) {
    return `M32 137 C-119 158 -224 103 -222 -1 C-220 -98 -132 -151 2 -149
      C133 -147 226 -91 221 1 Q217 94 102 125
      C116 208 ${x + 126} ${y - 62} ${x} ${y} C${x + 62} ${y - 78} 52 224 32 137 Z`;
  }

  function burst(x, y) {
    return `M70 116 L21 144 -8 108 -110 136 -95 104 -215 138 -192 91 -290 103 -248 48
      -304 18 -242 -12 -285 -80 -188 -66 -204 -126 -99 -91 -87 -148 -22 -117
      40 -153 67 -108 162 -147 151 -92 264 -124 222 -56 278 -43 253 1 280 54
      219 65 240 115 147 91 158 130 127 119
      C158 175 ${x + 119} ${y - 80} ${x} ${y} C${x + 60} ${y - 82} 98 184 70 116 Z`;
  }

  function tipAt(tips, ms) {
    for (let i = 1; i < tips.length; i++) {
      const [end, x, y] = tips[i];
      if (ms > end) continue;
      const [start, x0, y0] = tips[i - 1];
      const p = (ms - start) / (end - start);
      return [x0 + (x - x0) * p, y0 + (y - y0) * p];
    }
    return tips.at(-1).slice(1);
  }

  const balloon = document.getElementById('balloon');
  const outline = document.getElementById('outline');
  let active;
  function render(ms) {
    const line = lines.find(l => ms >= l.start && ms < l.end);
    if (line !== active) {
      if (active) document.getElementById(active.id).setAttribute('hidden', '');
      balloon.toggleAttribute('hidden', !line);
      if (line) {
        document.getElementById(line.id).removeAttribute('hidden');
        balloon.setAttribute('class', line.id);
      }
      active = line;
    }
    if (!line) return;

    const { cx, cy, tips, shape, start, end } = line;
    const age = ms - start;
    const p = Math.min(1, age / 220) - 1;
    const out = line.id === 'apology' ? 0 : Math.max(0, 1 - (end - ms) / 115);
    const pulse = line.id === 'shout' ? 0.016 * Math.sin(age / 64) : 0;
    const scale = 1 + 1.55 * p ** 3 + p ** 2 - 0.23 * out ** 2 + pulse;
    balloon.setAttribute('opacity', Math.min(1, age / 55, 2 * (1 - out)));
    balloon.setAttribute('transform', `translate(${cx} ${cy}) scale(${scale})`);
    const [x, y] = tipAt(tips, ms);
    outline.setAttribute('d', shape((x - cx) / scale, (y - cy) / scale));
  }

  const ready = document.fonts.load('90px Bangers').then(() => document.fonts.ready);
  let applied = false;
  window.addEventListener('message', async ({ source, data }) => {
    if (source !== window.parent || !data) return;
    if (data.type === 'webvideo:step' && Number.isFinite(data.elapsedMs)) {
      render(data.elapsedMs);
      if (applied) return;
      applied = true;
      await ready;
      parent.postMessage({ type: 'webvideo:applied', view: data.view, step: data.step }, '*');
    } else if (data.type === 'webvideo:measure') {
      await document.fonts.ready;
      parent.postMessage({ type: 'webvideo:geometry', requestId: data.requestId, geometry: {} }, '*');
    }
  });
})();
