/* ==========================================================================
   THERMOLAB AR LEARNING — Main Interactive Engine
   Features:
   - Single-page navigation & collapsible/mobile sidebar
   - LocalStorage learning progress & quiz score persistence
   - Interactive Block Diagram (Materi 2) & Project Tabs
   - 10+10 Module Practice Quizzes + 16-Question Final Evaluation
   - Real-time Chart.js Temperature Hysteresis Simulation
   - Interactive Three.js 3D Models (DS18B20 & Full Control System)
   - Real WebAR (AR.js Hiro Marker + WebRTC Markerless Camera) & 3D Fallback
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEY = 'thermolab_ar_state_v1';

  const defaultState = {
    progress: {
      materi1: false,
      ar1: false,
      materi2: false,
      ar2: false,
      breadboard: false,
      simulasi: false,
      proyek: false,
      evaluasi: false
    },
    bestScore: null,
    breadboardLog: null,
    sidebarCollapsed: false
  };

  let appState = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        progress: { ...defaultState.progress, ...(parsed.progress || {}) },
        bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : null,
        breadboardLog: parsed.breadboardLog || null,
        sidebarCollapsed: Boolean(parsed.sidebarCollapsed)
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch {
      // Ignore storage quota errors
    }
  }

  // =========================================================================
  // 1. NAVIGATION & SIDEBAR
  // =========================================================================
  const pages = document.querySelectorAll('.page');
  const navLinks = document.querySelectorAll('.nav-link[data-page]');
  const currentPageTitleEl = document.getElementById('currentPageTitle');
  const sidebarCollapseBtn = document.getElementById('sidebarCollapseBtn');
  const desktopExpandBtn = document.getElementById('desktopExpandBtn');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');

  let viewer1 = null;
  let viewer2 = null;
  let tempChartInstance = null;
  let bbChartInstance = null;

  function navigateTo(pageId) {
    const targetPage = document.getElementById(pageId);
    if (!targetPage) return;

    pages.forEach((p) => p.classList.remove('active'));
    targetPage.classList.add('active');

    let pageTitle = pageId;
    navLinks.forEach((link) => {
      const isMatch = link.dataset.page === pageId;
      link.classList.toggle('active', isMatch);
      if (isMatch) pageTitle = link.dataset.title || link.textContent.trim();
    });

    if (currentPageTitleEl) currentPageTitleEl.textContent = pageTitle;

    // Close mobile drawer after selection
    document.body.classList.remove('mobile-nav-open');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Stop active AR camera streams when leaving AR pages
    if (pageId !== 'ar1' && viewer1 && viewer1.isARActive()) viewer1.stopAR();
    if (pageId !== 'ar2' && viewer2 && viewer2.isARActive()) viewer2.stopAR();

    const inspector = document.getElementById('bbInspectorFrame');
    if (inspector) {
      if (pageId === 'breadboard') {
        if (!inspector.getAttribute('src')) inspector.src = inspector.dataset.src;
      } else if (inspector.getAttribute('src')) {
        inspector.contentWindow?.postMessage('thermolab-stop-ar', location.origin);
        inspector.removeAttribute('src');
      }
    }
    // Resize / lazy-init heavy canvases when page becomes visible
    if (pageId === 'ar1') {
      if (!viewer1) initAR1Viewer();
      else setTimeout(() => viewer1.resize(), 60);
    }
    if (pageId === 'ar2') {
      if (!viewer2) initAR2Viewer();
      else setTimeout(() => viewer2.resize(), 60);
    }
    if (pageId === 'simulasi' && tempChartInstance) {
      setTimeout(() => tempChartInstance.resize(), 60);
    }
    if (pageId === 'breadboard' && bbChartInstance) {
      setTimeout(() => bbChartInstance.resize(), 60);
    }
  }

  function initNavigation() {
    navLinks.forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.page));
    });

    document.querySelectorAll('[data-go]').forEach((el) => {
      el.addEventListener('click', () => navigateTo(el.dataset.go));
    });

    const brand = document.querySelector('.brand[data-page]');
    if (brand) {
      brand.addEventListener('click', (e) => {
        e.preventDefault();
        navigateTo(brand.dataset.page);
      });
    }

    if (appState.sidebarCollapsed) {
      document.body.classList.add('sidebar-collapsed');
    }

    function toggleDesktopSidebar() {
      document.body.classList.toggle('sidebar-collapsed');
      appState.sidebarCollapsed = document.body.classList.contains('sidebar-collapsed');
      saveState();
      setTimeout(() => {
        if (viewer1) viewer1.resize();
        if (viewer2) viewer2.resize();
        if (tempChartInstance) tempChartInstance.resize();
      }, 300);
    }

    if (sidebarCollapseBtn) sidebarCollapseBtn.addEventListener('click', toggleDesktopSidebar);
    if (desktopExpandBtn) desktopExpandBtn.addEventListener('click', toggleDesktopSidebar);

    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', () => {
        document.body.classList.toggle('mobile-nav-open');
      });
    }
    if (sidebarBackdrop) {
      sidebarBackdrop.addEventListener('click', () => {
        document.body.classList.remove('mobile-nav-open');
      });
    }
  }

  // =========================================================================
  // 2. PROGRESS TRACKER & MARK DONE BUTTONS
  // =========================================================================
  function syncProgressUI() {
    const keys = Object.keys(appState.progress);
    const doneCount = keys.filter((k) => appState.progress[k]).length;
    const pct = Math.round((doneCount / keys.length) * 100);

    const sidePct = document.getElementById('sidebarProgressPct');
    const sideBar = document.getElementById('sidebarProgressBar');
    const dashPct = document.getElementById('dashProgressPct');
    const dashBar = document.getElementById('dashProgressBar');

    if (sidePct) sidePct.textContent = pct + '%';
    if (sideBar) sideBar.style.width = pct + '%';
    if (dashPct) dashPct.textContent = pct + '%';
    if (dashBar) dashBar.style.width = pct + '%';

    document.querySelectorAll('[data-track]').forEach((cb) => {
      cb.checked = Boolean(appState.progress[cb.dataset.track]);
    });

    document.querySelectorAll('.mark-done-btn[data-mark]').forEach((btn) => {
      const done = Boolean(appState.progress[btn.dataset.mark]);
      btn.classList.toggle('is-done', done);
      const span = btn.querySelector('span');
      if (span) span.textContent = done ? 'Selesai Dipelajari' : 'Tandai Selesai';
    });

    const scoreText = appState.bestScore !== null ? appState.bestScore + '/100' : '-';
    const topScore = document.getElementById('topbarBestScore');
    const evalBest = document.getElementById('evalBestScoreDisplay');
    if (topScore) topScore.textContent = scoreText;
    if (evalBest) evalBest.textContent = scoreText;
  }

  function initProgressTracker() {
    document.querySelectorAll('[data-track]').forEach((cb) => {
      cb.addEventListener('change', () => {
        appState.progress[cb.dataset.track] = cb.checked;
        saveState();
        syncProgressUI();
      });
    });

    document.querySelectorAll('.mark-done-btn[data-mark]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.mark;
        appState.progress[k] = !appState.progress[k];
        saveState();
        syncProgressUI();
      });
    });

    const resetBtn = document.getElementById('resetProgressBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        appState.progress = { ...defaultState.progress };
        appState.bestScore = null;
        saveState();
        syncProgressUI();
      });
    }

    syncProgressUI();
  }

  // =========================================================================
  // 3. COPY CODE BUTTONS, PROJECT TABS, BLOCK DIAGRAM & HIRO MODAL
  // =========================================================================
  function initCopyButtons() {
    document.querySelectorAll('.copy-code-btn[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = document.getElementById(btn.dataset.copyTarget);
        if (!target) return;
        const text = target.innerText;
        try {
          await navigator.clipboard.writeText(text);
          const orig = btn.innerHTML;
          btn.innerHTML = '<span>✓ Tersalin</span>';
          setTimeout(() => { btn.innerHTML = orig; }, 1600);
        } catch {
          // Fallback selection
          const range = document.createRange();
          range.selectNodeContents(target);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      });
    });
  }

  function initProjectTabs() {
    const tabBtns = document.querySelectorAll('#projectTabs .tab-btn[data-tab]');
    const tabPanels = document.querySelectorAll('#proyek .tab-panel');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabBtns.forEach((b) => b.classList.remove('active'));
        tabPanels.forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById(btn.dataset.tab);
        if (panel) panel.classList.add('active');
      });
    });
  }

  function initBlockDiagram() {
    const blockData = {
      env: {
        title: 'Plant — Lingkungan / Ruang Uji',
        desc: 'Objek atau ruangan tertutup yang temperaturnya dipantau dan dikendalikan (misal inkubator, ruang server, atau kotak uji prototipe). Gangguan panas eksternal dan kerja aktuator langsung memengaruhi suhu ruang ini.',
        input: 'Aliran udara dingin dari Kipas DC atau panas dari Heater/lingkungan',
        output: 'Temperatur fisik aktual (Process Variable) yang dirasakan probe DS18B20'
      },
      sensor: {
        title: 'Feedback Sensor — DS18B20 (Materi 1)',
        desc: 'Probe waterproof DS18B20 mendeteksi suhu ruang uji secara kontinu dan mengonversinya menjadi data digital 12-bit (resolusi 0,0625°C) melalui protokol 1-Wire pada GPIO 4 dengan resistor pull-up 4,7 kΩ.',
        input: 'Energi panas konduksi/konveksi dari lingkungan ruang uji',
        output: 'Data digital temperatur aktual menuju pin GPIO 4 ESP32'
      },
      esp32: {
        title: 'Controller — ESP32 DevKit V1',
        desc: 'ESP32 membandingkan suhu terukur (PV) dengan Setpoint (30°C) dan batas hysteresis (28°C–32°C). Jika T ≥ 32°C kipas diperintahkan ON; jika T ≤ 28°C kipas OFF; di antara keduanya status dipertahankan.',
        input: 'Data suhu digital 1-Wire dari DS18B20',
        output: 'Sinyal logika kontrol 3,3V (HIGH/LOW) pada GPIO 26 menuju Driver'
      },
      driver: {
        title: 'Interface Daya — Driver Relay 5V / MOSFET',
        desc: 'Bertindak sebagai sakelar penguat dan isolasi antara pin GPIO ESP32 (3,3V arus mA) dan beban Kipas DC 12V. Dilengkapi optocoupler (pada modul relay) atau dioda flyback 1N4007 (pada MOSFET) untuk menahan lonjakan Back-EMF.',
        input: 'Sinyal kontrol 3,3V dari GPIO 26 + catu daya beban 12V',
        output: 'Arus terhubung/terputus ke Kipas DC 12V secara aman'
      },
      fan: {
        title: 'Aktuator — Kipas DC 12V / Elemen Pemanas',
        desc: 'Mengubah energi listrik dari driver menjadi gerak putaran bilah kipas (konveksi paksa) untuk membuang panas ruang uji sehingga suhu turun kembali menuju setpoint, lalu dibaca lagi oleh sensor (closed-loop).',
        input: 'Tegangan daya 12V DC dari Driver Relay/MOSFET',
        output: 'Aliran udara pendinginan yang menurunkan temperatur lingkungan'
      }
    };

    const nodes = document.querySelectorAll('#blockDiagram .bd-node[data-block]');
    const titleEl = document.getElementById('bdTitle');
    const descEl = document.getElementById('bdDesc');
    const inputEl = document.getElementById('bdInput');
    const outputEl = document.getElementById('bdOutput');

    nodes.forEach((node) => {
      node.addEventListener('click', () => {
        nodes.forEach((n) => n.classList.remove('active'));
        node.classList.add('active');
        const info = blockData[node.dataset.block];
        if (!info) return;
        titleEl.textContent = info.title;
        descEl.textContent = info.desc;
        inputEl.textContent = info.input;
        outputEl.textContent = info.output;
      });
    });
  }

  function drawHiroMarker() {
    const canvas = document.getElementById('hiroMarkerCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const image = new Image();
    image.onload = () => { ctx.imageSmoothingEnabled = false; ctx.drawImage(image, 0, 0, canvas.width, canvas.height); };
    image.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAtAAAALQCAIAAAA2NdDLAAAMVklEQVR4nO3Y0VHAUAgAQXHSf8tYhJ44cbcByPvJDbO7HwAApc/rBQCA9xMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAuedq8MxcjQaAf2t3T+a6cAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQe64XgDfY3esV4MfMzPUKvJALBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAALnnegHeaXevVwDgD3HhAAByggMAyAkOACAnOACAnOAAAHKCAwDICQ4AICc4AICc4AAAcoIDAMgJDgAgJzgAgJzgAAByggMAyAkOACAnOACAnOAAAHKCAwDICQ4AIPdcL8A7zcz1Cr9qd0/mXr3z1fde8c7wfS4cAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAORmd28Gz5zMBYD/7Oq/78IBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQE5wAAA5wQEA5AQHAJATHABATnAAADnBAQDkBAcAkBMcAEBOcAAAOcEBAOQEBwCQExwAQG5293oHAODlXDgAgJzgAAByggMAyAkOACAnOACAnOAAAHKCAwDICQ4AICc4AICc4AAAcoIDAMgJDgAgJzgAgJzgAAByggMAyAkOACAnOACAnOAAAHKCAwDICQ4AICc4AICc4AAAcoIDAMgJDgAgJzgAgJzgAAByggMAyAkOACAnOACAnOAAAHKCAwDICQ4AICc4AICc4AAAcoIDAMgJDgAgJzgAgJzgAAByggMAyH0BsRojmiZ42QEAAAAASUVORK5CYII=';
  }

  function initHiroModal() {
    drawHiroMarker();
    const modal = document.getElementById('hiroModal');
    const openBtns = [
      document.getElementById('openHiroModalBtn'),
      document.getElementById('ar1ShowHiroBtn'),
      document.getElementById('ar2ShowHiroBtn')
    ];
    const closeBtns = [
      document.getElementById('closeHiroModalBtn'),
      document.getElementById('closeHiroModalBtn2')
    ];

    openBtns.forEach((b) => {
      if (b) b.addEventListener('click', () => modal.classList.remove('hidden'));
    });
    closeBtns.forEach((b) => {
      if (b) b.addEventListener('click', () => modal.classList.add('hidden'));
    });
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      });
    }

    const dlBtn = document.getElementById('downloadHiroBtn');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => {
        const canvas = document.getElementById('hiroMarkerCanvas');
        if (!canvas) return;
        const a = document.createElement('a');
        a.download = 'thermolab-marker.png';
        a.href = canvas.toDataURL('image/png');
        a.click();
      });
    }

    const printBtn = document.getElementById('printHiroBtn');
    if (printBtn) {
      printBtn.addEventListener('click', () => {
        const canvas = document.getElementById('hiroMarkerCanvas');
        if (!canvas) return;
        const dataUrl = canvas.toDataURL('image/png');
        const win = window.open('', '_blank', 'width=560,height=640');
        if (!win) {
          window.print();
          return;
        }
        win.document.write(`
          <!DOCTYPE html>
          <html><head><title>Cetak Marker ThermoLab - THERMOLAB AR</title>
          <style>
            body { font-family: sans-serif; text-align: center; padding: 30px; color: #111; }
            img { width: 320px; height: 320px; border: 1px dashed #ccc; padding: 12px; }
            p { max-width: 420px; margin: 16px auto; font-size: 13px; line-height: 1.6; }
          </style></head>
          <body>
            <h2>Marker ThermoLab — THERMOLAB AR LEARNING</h2>
            <img src="${dataUrl}" alt="Marker ThermoLab" />
            <p>Cetak pada kertas putih tidak mengilap (ukuran minimal 8x8 cm). Pastikan seluruh bingkai hitam terlihat utuh saat dipindai kamera.</p>
            <script>window.onload = () => { window.print(); };</script>
          </body></html>
        `);
        win.document.close();
      });
    }
  }

  // =========================================================================
  // 4. LATIHAN SOAL MATERI 1 (10 SOAL) & MATERI 2 (10 SOAL)
  // =========================================================================
  const practiceQuestions1 = [
    {
      q: '1. Sensor suhu berfungsi sebagai transduser input yang mengubah besaran temperatur menjadi...',
      opts: ['Gerakan mekanik kipas langsung', 'Sinyal listrik atau data digital terukur', 'Tegangan PLN 220V', 'Medan magnet permanen'],
      ans: 1,
      exp: 'Sensor suhu mendeteksi perubahan panas dan mengonversinya menjadi sinyal listrik (resistansi/tegangan) atau data digital agar bisa dibaca mikrokontroler.'
    },
    {
      q: '2. Berapakah rentang pengukuran resmi sensor DS18B20 menurut datasheet Maxim/Analog Devices?',
      opts: ['0°C hingga +50°C', '−40°C hingga +80°C', '−55°C hingga +125°C', '−200°C hingga +800°C'],
      ans: 2,
      exp: 'Sesuai datasheet resmi DS18B20, rentang pengukuran suhunya adalah −55°C hingga +125°C dengan akurasi ±0,5°C pada rentang −10°C s.d. +85°C.'
    },
    {
      q: '3. Resolusi default 12-bit pada DS18B20 mampu mendeteksi perubahan suhu terkecil sebesar...',
      opts: ['1,0°C', '0,5°C', '0,1°C', '0,0625°C'],
      ans: 3,
      exp: 'Pada mode 12-bit (1/16 °C), resolusi DS18B20 adalah 0,0625°C dengan waktu konversi maksimum 750 ms.'
    },
    {
      q: '4. Mengapa jalur DATA (DQ) pada DS18B20 wajib diberi resistor pull-up 4,7 kΩ ke VCC?',
      opts: ['Untuk menurunkan tegangan ke 1V', 'Karena pin DATA bertipe open-drain yang butuh tarikan logika HIGH saat idle', 'Untuk memanaskan probe', 'Sebagai pengganti kabel ground'],
      ans: 1,
      exp: 'Output open-drain hanya dapat menarik jalur ke LOW (GND). Resistor pull-up 4,7 kΩ menarik bus 1-Wire kembali ke HIGH saat idle.'
    },
    {
      q: '5. Sensor LM35 menghasilkan keluaran tegangan analog linier dengan sensitivitas...',
      opts: ['1 mV/°C', '10 mV/°C', '100 mV/°C', '3,3 V/°C'],
      ans: 1,
      exp: 'LM35 memiliki faktor skala linier 10,0 mV/°C. Pada suhu 30°C, tegangan keluarannya adalah 300 mV (0,3 V).'
    },
    {
      q: '6. Pada sensor DHT22 (AM2302), selain suhu, parameter apa yang juga diukur?',
      opts: ['Tekanan udara', 'Kelembapan relatif (% RH)', 'Intensitas cahaya', 'Kecepatan angin'],
      ans: 1,
      exp: 'DHT22 mengukur suhu (−40°C s.d. +80°C) dan kelembapan relatif udara (0–100% RH) dengan periode sampling minimal 2 detik.'
    },
    {
      q: '7. Manakah kelebihan utama sensor digital DS18B20 dibandingkan sensor analog LM35 pada kabel panjang?',
      opts: ['Lebih tahan terhadap noise elektromagnetik dan drop tegangan kabel', 'Tidak membutuhkan catu daya sama sekali', 'Bisa langsung memutar motor DC', 'Menghasilkan tegangan 220V'],
      ans: 0,
      exp: 'Data digital 1-Wire dikirim sebagai paket bit ber-CRC, sedangkan tegangan analog mV pada LM35 mudah terganggu noise dan rugi kabel.'
    },
    {
      q: '8. Pada kode Arduino IDE untuk DS18B20, angka -127.00 °C umumnya menandakan...',
      opts: ['Suhu ruang sangat dingin', 'Sensor terputus atau resistor pull-up 4,7 kΩ belum terpasang', 'Resolusi diset ke 9-bit', 'Kipas berputar terlalu cepat'],
      ans: 1,
      exp: 'Nilai -127°C adalah konstanta DEVICE_DISCONNECTED_C saat ESP32 gagal menerima pulsa presence dari DS18B20.'
    },
    {
      q: '9. Sensor yang mengukur suhu objek dari jarak jauh tanpa menyentuh permukaan benda bekerja menggunakan prinsip...',
      opts: ['Efek Seebeck kontak', 'Radiasi termal inframerah', 'Konduksi cairan', 'Protokol 1-Wire'],
      ans: 1,
      exp: 'Sensor non-kontak (seperti IR Thermopile) mendeteksi radiasi inframerah benda sesuai hukum Stefan-Boltzmann.'
    },
    {
      q: '10. Tindakan K3 yang benar saat merangkai probe DS18B20 ke ESP32 adalah...',
      opts: ['Menukar kabel merah dan hitam untuk uji coba', 'Menghubungkan VCC DS18B20 ke pin 12V', 'Memeriksa polaritas VCC (3,3V), DATA (GPIO 4), dan GND sebelum menyalakan daya', 'Mencelupkan board ESP32 ke air bersama probe'],
      ans: 2,
      exp: 'Memastikan polaritas sebelum menyalakan catu daya mencegah chip sensor overheat atau rusak akibat sambungan terbalik.'
    }
  ];

  const practiceQuestions2 = [
    {
      q: '1. Perbedaan utama antara sistem kendali closed-loop dan open-loop adalah...',
      opts: ['Closed-loop tidak membutuhkan sensor', 'Closed-loop menggunakan sinyal feedback sensor untuk mengoreksi keluaran', 'Open-loop selalu memakai ESP32', 'Open-loop hanya bekerja di bawah 0°C'],
      ans: 1,
      exp: 'Closed-loop membandingkan Process Variable dari sensor (feedback) dengan Setpoint untuk menentukan aksi koreksi.'
    },
    {
      q: '2. Dalam sistem pengendalian temperatur, nilai target suhu yang diinginkan disebut...',
      opts: ['Process Variable (PV)', 'Setpoint (SP)', 'Back-EMF', 'Chattering'],
      ans: 1,
      exp: 'Setpoint (SP) adalah nilai acuan target, sedangkan suhu aktual dari sensor disebut Process Variable (PV).'
    },
    {
      q: '3. Pada skenario hysteresis batas bawah 28°C dan batas atas 32°C, jika suhu naik dari 26°C hingga 30,5°C maka status kipas adalah...',
      opts: ['Menyala (ON)', 'Tetap Mati (OFF)', 'Berkedip cepat', 'Menaikkan suhu'],
      ans: 1,
      exp: 'Saat suhu 30,5°C dalam kondisi naik, suhu berada di zona hysteresis (28–32°C) sehingga status sebelumnya (OFF) dipertahankan sampai mencapai ≥32°C.'
    },
    {
      q: '4. Mengapa kontrol ON-OFF memerlukan pita hysteresis (deadband)?',
      opts: ['Agar relay tidak berkedip cepat (chattering) di sekitar titik setpoint', 'Untuk menambah konsumsi listrik kipas', 'Agar sensor tidak perlu membaca suhu', 'Untuk menaikkan tegangan GPIO menjadi 12V'],
      ans: 0,
      exp: 'Hysteresis mencegah pensaklaran berulang akibat fluktuasi kecil noise suhu di sekitar setpoint, sehingga memperpanjang umur relay dan motor.'
    },
    {
      q: '5. Pada skenario batas 28°C–32°C, kapan kipas yang sedang menyala (ON) akan dimatikan kembali?',
      opts: ['Saat suhu turun ke 31°C', 'Saat suhu tepat 30°C', 'Saat suhu turun mencapai ≤ 28°C', 'Saat suhu naik ke 35°C'],
      ans: 2,
      exp: 'Status ON dipertahankan di zona 28–32°C dan baru dimatikan ketika suhu turun melewati batas bawah ≤ 28°C.'
    },
    {
      q: '6. Mengapa kipas DC 12V TIDAK BOLEH dihubungkan langsung ke pin GPIO ESP32?',
      opts: ['Karena warna kabel kipas berbeda', 'Arus pin GPIO ESP32 sangat kecil (~mA, 3,3V) dan motor menimbulkan lonjakan Back-EMF yang merusak MCU', 'GPIO ESP32 hanya untuk Wi-Fi', 'Kipas akan berputar terbalik'],
      ans: 1,
      exp: 'Pin GPIO tidak mampu mensuplai arus motor dan rentan rusak akibat tegangan balik induktif (Back-EMF); wajib memakai driver Relay/MOSFET.'
    },
    {
      q: '7. Fungsi dioda flyback (mis. 1N4007) yang dipasang paralel terbalik pada beban induktif motor/koil relay adalah...',
      opts: ['Mengubah arus AC ke DC untuk ESP32', 'Menyerap lonjakan tegangan balik induktif (Back-EMF) saat driver memutus arus', 'Mempercepat putaran kipas 2x lipat', 'Menggantikan resistor pull-up DS18B20'],
      ans: 1,
      exp: 'Dioda flyback menyediakan jalur arus sirkulasi bagi energi magnetik kumparan saat sakelar dimatikan sehingga transistor/MOSFET terlindungi.'
    },
    {
      q: '8. Kelebihan driver MOSFET logic-level (mis. IRLZ44N) dibanding relay mekanik adalah...',
      opts: ['Berbunyi klik keras', 'Pensaklaran elektronik senyap, cepat, dan mendukung kendali kecepatan PWM', 'Memiliki isolasi celah udara mekanik', 'Tidak memerlukan common ground'],
      ans: 1,
      exp: 'MOSFET tidak memiliki kontak mekanik sehingga senyap, tahan jutaan siklus, dan cocok untuk sinyal PWM (mis. pada kontrol PID).'
    },
    {
      q: '9. Pada kontrol PID, komponen yang bertugas menghilangkan selisih sisa (steady-state error) secara kumulatif adalah...',
      opts: ['Proportional (P)', 'Integral (I)', 'Derivative (D)', 'Hysteresis'],
      ans: 1,
      exp: 'Suku Integral (I) mengakumulasi error sepanjang waktu hingga steady-state error mendekati nol, sementara D meredam overshoot.'
    },
    {
      q: '10. Jika ESP32 dicatu lewat USB 5V dan kipas DC memakai adaptor 12V melalui driver MOSFET, syarat wajib pada jalur ground adalah...',
      opts: ['Ground harus dipisah total', 'GND ESP32 dan GND adaptor 12V harus dihubungkan bersama (Common Ground)', 'GND 12V dihubungkan ke pin 3,3V', 'Tidak perlu kabel ground'],
      ans: 1,
      exp: 'Driver MOSFET memerlukan referensi tegangan yang sama antara sinyal Gate (dari GPIO) dan Source (GND daya 12V), yaitu Common Ground.'
    }
  ];

  function renderPracticeQuiz(containerId, questions) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    questions.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'pq-card';

      const qTitle = document.createElement('div');
      qTitle.className = 'pq-question';
      qTitle.textContent = item.q;
      card.appendChild(qTitle);

      const optGrid = document.createElement('div');
      optGrid.className = 'pq-options';

      const explain = document.createElement('div');
      explain.className = 'pq-explain';
      explain.textContent = 'Pembahasan: ' + item.exp;

      item.opts.forEach((optText, oIdx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pq-opt-btn';
        btn.textContent = String.fromCharCode(65 + oIdx) + '. ' + optText;
        btn.addEventListener('click', () => {
          const siblings = optGrid.querySelectorAll('.pq-opt-btn');
          siblings.forEach((s, sIdx) => {
            s.disabled = true;
            if (sIdx === item.ans) s.classList.add('correct');
          });
          if (oIdx !== item.ans) btn.classList.add('wrong');
          explain.classList.add('show');
        });
        optGrid.appendChild(btn);
      });

      card.appendChild(optGrid);
      card.appendChild(explain);
      container.appendChild(card);
    });
  }

  // =========================================================================
  // 5. EVALUASI AKHIR (16 SOAL PILIHAN GANDA + NAVIGATOR + LOCALSTORAGE)
  // =========================================================================
  const evalQuestions = [
    {
      topic: 'MATERI 1 · KONSEP SENSOR',
      q: 'Besaran fisis temperatur pada sistem sensor elektronika dikonversi menjadi sinyal listrik melalui beberapa fenomena, KECUALI...',
      opts: ['Perubahan resistansi material (Termoresistif)', 'Gaya gerak listrik dua logam berbeda (Efek Seebeck)', 'Perubahan tegangan sambungan P-N semikonduktor', 'Perubahan massa jenis gravitasi secara langsung tanpa transduser'],
      ans: 3,
      exp: 'Sensor suhu menggunakan efek termoresistif (RTD/NTC), termoelektrik (Thermocouple), karakteristik P-N semikonduktor (LM35/DS18B20), atau radiasi inframerah.'
    },
    {
      topic: 'MATERI 1 · DATASHEET DS18B20',
      q: 'Menurut datasheet resmi, berapakah akurasi sensor DS18B20 pada rentang suhu kerja −10°C hingga +85°C?',
      opts: ['±0,1°C', '±0,5°C', '±2,5°C', '±5,0°C'],
      ans: 1,
      exp: 'DS18B20 memiliki akurasi ±0,5°C pada rentang −10°C hingga +85°C.'
    },
    {
      topic: 'MATERI 1 · PROTOKOL 1-WIRE',
      q: 'Pada rangkaian wiring DS18B20 ke ESP32, resistor 4,7 kΩ dipasang di antara pin...',
      opts: ['VCC dan GND', 'DATA (GPIO 4) dan VCC (3,3V)', 'DATA dan pin Relay', 'GND dan casing stainless steel'],
      ans: 1,
      exp: 'Resistor pull-up 4,7 kΩ menghubungkan jalur DATA (open-drain) ke VCC 3,3V.'
    },
    {
      topic: 'MATERI 1 · LM35',
      q: 'Jika sensor suhu analog LM35 mengukur suhu permukaan sebesar 35°C, berapakah tegangan keluaran ideal pada pin Vout?',
      opts: ['35 mV', '350 mV', '3,5 V', '35 V'],
      ans: 1,
      exp: 'Dengan sensitivitas 10 mV/°C, maka Vout = 35 × 10 mV = 350 mV (0,35 V).'
    },
    {
      topic: 'MATERI 1 · PERBANDINGAN SENSOR',
      q: 'Sebuah proyek membutuhkan pengukuran suhu cairan di tangki air bersuhu 90°C dan kabel sensor sepanjang 4 meter. Sensor mana yang paling tepat?',
      opts: ['DHT22 telanjang', 'LM35 kemasan TO-92 tanpa pelindung', 'DS18B20 versi Waterproof Stainless Probe', 'Sensor cahaya LDR'],
      ans: 2,
      exp: 'DS18B20 waterproof probe tahan air, rentangnya hingga +125°C, dan sinyal digital 1-Wire kebal noise pada kabel panjang.'
    },
    {
      topic: 'MATERI 1 · DHT22',
      q: 'Mengapa pembacaan sensor DHT22 tidak boleh dipanggil terlalu cepat (misal setiap 200 ms) di dalam loop program?',
      opts: ['DHT22 membutuhkan interval sampling minimal 2 detik (0,5 Hz) sesuai datasheet', 'DHT22 akan terbakar di tegangan 3,3V', 'DHT22 memakai protokol I2C berkecepatan rendah', 'DHT22 hanya bekerja di malam hari'],
      ans: 0,
      exp: 'Sesuai datasheet Aosong DHT22, periode sampling minimumnya adalah 2 detik; pembacaan lebih cepat menghasilkan kegagalan pembacaan.'
    },
    {
      topic: 'MATERI 2 · SISTEM KENDALI',
      q: 'Selisih antara nilai target (Setpoint) dan suhu terukur aktual (Process Variable) dalam diagram blok kendali disebut...',
      opts: ['Aktuator', 'Hysteresis', 'Error', 'Pull-Up'],
      ans: 2,
      exp: 'Error (e) merupakan selisih antara Setpoint dan Process Variable yang diolah oleh controller.'
    },
    {
      topic: 'MATERI 2 · LOGIKA HYSTERESIS',
      q: 'Diketahui Setpoint = 30°C, Batas Atas = 32°C, Batas Bawah = 28°C. Urutan suhu terukur berubah: 27°C → 30°C → 32,2°C → 29,5°C. Bagaimana status kipas berturut-turut?',
      opts: ['OFF → ON → ON → OFF', 'OFF → OFF → ON → ON', 'ON → ON → OFF → OFF', 'OFF → ON → OFF → ON'],
      ans: 1,
      exp: 'Pada 27°C (OFF) → naik ke 30°C (masih di zona hysteresis, tetap OFF) → 32,2°C (≥32°C, jadi ON) → turun ke 29,5°C (di zona hysteresis, tetap ON!).'
    },
    {
      topic: 'MATERI 2 · HYSTERESIS',
      q: 'Dampak buruk apa yang paling sering terjadi jika sistem kendali relay ON-OFF dibuat TANPA hysteresis?',
      opts: ['Relay mengalami chattering (ON-OFF sangat cepat) sehingga kontak cepat rusak', 'Suhu menjadi 0 Kelvin', 'DS18B20 berubah menjadi sensor analog', 'ESP32 berubah tegangan logikanya menjadi 12V'],
      ans: 0,
      exp: 'Tanpa deadband hysteresis, fluktuasi kecil di sekitar setpoint memicu pensaklaran berulang dalam waktu singkat (chattering).'
    },
    {
      topic: 'MATERI 2 · DRIVER & PROTEKSI',
      q: 'Komponen pelindung yang dipasang paralel terbalik pada beban motor/kipas DC untuk meredam lonjakan tegangan balik induktif adalah...',
      opts: ['Resistor 4,7 kΩ', 'Dioda Flyback (mis. 1N4007)', 'Kapasitor keramik 1 pF', 'Potensiometer'],
      ans: 1,
      exp: 'Dioda flyback menyalurkan arus balik induktif (Back-EMF) saat sakelar MOSFET/relay membuka agar semikonduktor driver tidak jebol.'
    },
    {
      topic: 'MATERI 2 · ARSITEKTUR SISTEM',
      q: 'Urutan aliran sinyal dan energi yang tepat pada diagram blok sistem pengendalian suhu closed-loop adalah...',
      opts: ['Kipas → DS18B20 → ESP32 → Lingkungan', 'Lingkungan → DS18B20 → ESP32 → Driver Relay/MOSFET → Kipas DC → Lingkungan', 'ESP32 → DS18B20 → Kipas DC → Driver', 'Power Supply → DS18B20 → Lingkungan → ESP32'],
      ans: 1,
      exp: 'Suhu lingkungan dibaca DS18B20 (feedback), diproses ESP32, dikuatkan Driver Relay/MOSFET untuk menggerakkan Kipas DC yang memengaruhi kembali lingkungan.'
    },
    {
      topic: 'MATERI 2 · KONTROL PID',
      q: 'Jika sebuah oven industri membutuhkan pengendalian daya pemanas secara halus dan presisi tinggi menggunakan sinyal PWM, metode kendali dan driver yang paling cocok adalah...',
      opts: ['Kontrol PID dengan driver MOSFET', 'Kontrol Open-loop dengan sakelar manual', 'Kontrol ON-OFF dengan relay mekanik tiap 10 ms', 'Menghubungkan heater langsung ke GPIO ESP32'],
      ans: 0,
      exp: 'Kontrol PID menghasilkan nilai kontinu (PWM) yang dapat dieksekusi secara cepat dan halus oleh driver semikonduktor MOSFET.'
    },
    {
      topic: 'PROYEK AKHIR · INTEGRASI',
      q: 'Dalam struktur kurikulum THERMOLAB AR, kedudukan Proyek Akhir "Alat Pengontrol Suhu Otomatis" adalah sebagai...',
      opts: ['Materi pembelajaran ketiga yang terpisah', 'Output terintegrasi dari penerapan Materi 1 dan Materi 2 (PjBL)', 'Pengganti evaluasi akhir', 'Simulasi tanpa komponen fisik'],
      ans: 1,
      exp: 'Proyek Akhir bukan materi ketiga, melainkan output integrasi kompetensi Materi 1 (Sensor Suhu) dan Materi 2 (Sistem Pengendalian).'
    },
    {
      topic: 'PROYEK AKHIR · FAIL-SAFE PROGRAM',
      q: 'Pada firmware ESP32 Proyek Akhir, jika fungsi pembacaan sensor mengembalikan DEVICE_DISCONNECTED_C (-127°C), tindakan pengamanan (fail-safe) yang tepat adalah...',
      opts: ['Menyalakan pemanas 100% terus-menerus', 'Mematikan seluruh aktuator (kipas & heater) dan mencetak peringatan error di Serial Monitor', 'Mengabaikan nilai tersebut dan menganggap suhu 30°C', 'Mereset EEPROM pabrik'],
      ans: 1,
      exp: 'Fail-safe memastikan aktuator tidak menyala liar (terutama heater!) ketika sensor terputus.'
    },
    {
      topic: 'K3 & KESELAMATAN KELISTRIKAN',
      q: 'Ketika menggunakan adaptor 12V terpisah untuk kipas DC dengan driver MOSFET dan suplai USB 5V untuk ESP32, tindakan wajib yang harus dilakukan adalah...',
      opts: ['Menghubungkan +12V ke pin 3,3V ESP32', 'Menghubungkan GND ESP32 dengan GND adaptor 12V (Common Ground)', 'Melepas semua kabel ground', 'Mengganti kipas DC dengan beban AC 220V tanpa isolasi'],
      ans: 1,
      exp: 'Common Ground wajib ada agar sinyal kontrol Gate dari GPIO ESP32 memiliki referensi tegangan yang sama dengan rangkaian sumber daya 12V MOSFET.'
    },
    {
      topic: 'KURIKULUM KEJURUAN (SMK)',
      q: 'Aspek penilaian Project Based Learning (PjBL) yang mengukur kepatuhan siswa dalam pengecekan polaritas, isolasi kabel, dan pemisahan catu daya sebelum menyalakan alat termasuk dalam aspek...',
      opts: ['Presentasi', 'Keselamatan dan Kesehatan Kerja (K3)', 'Estetika font laporan', 'Kecepatan mengetik'],
      ans: 1,
      exp: 'Pengecekan polaritas, keamanan rangkaian daya, dan kerapian area kerja merupakan bagian utama rubrik K3 di SMK Teknik Elektronika.'
    }
  ];

  let evalState = {
    currentIdx: 0,
    answers: new Array(evalQuestions.length).fill(null),
    submitted: false
  };

  function initEvaluationQuiz() {
    const prevBtn = document.getElementById('evalPrevBtn');
    const nextBtn = document.getElementById('evalNextBtn');
    const finishBtn = document.getElementById('evalFinishBtn');
    const retryBtn = document.getElementById('evalRetryBtn');

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (evalState.currentIdx > 0) {
          evalState.currentIdx--;
          renderEvalQuestion();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (evalState.currentIdx < evalQuestions.length - 1) {
          evalState.currentIdx++;
          renderEvalQuestion();
        }
      });
    }
    if (finishBtn) {
      finishBtn.addEventListener('click', submitEvaluation);
    }
    if (retryBtn) {
      retryBtn.addEventListener('click', () => {
        evalState = {
          currentIdx: 0,
          answers: new Array(evalQuestions.length).fill(null),
          submitted: false
        };
        document.getElementById('evalQuestionView').classList.remove('hidden');
        document.getElementById('evalResultView').classList.add('hidden');
        renderEvalQuestion();
      });
    }

    renderEvalQuestion();
  }

  function renderEvalQuestion() {
    const idx = evalState.currentIdx;
    const item = evalQuestions[idx];
    const total = evalQuestions.length;

    document.getElementById('evalCounter').textContent = `SOAL ${String(idx + 1).padStart(2, '0')} / ${total}`;
    const answeredCount = evalState.answers.filter((a) => a !== null).length;
    document.getElementById('evalAnsweredCount').textContent = `Terjawab: ${answeredCount} / ${total}`;
    document.getElementById('evalProgressBar').style.width = `${((idx + 1) / total) * 100}%`;

    document.getElementById('evalTopic').textContent = item.topic;
    document.getElementById('evalQuestionText').textContent = `${idx + 1}. ${item.q}`;

    const listEl = document.getElementById('evalOptionsList');
    listEl.innerHTML = '';
    item.opts.forEach((optText, oIdx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eval-opt-btn' + (evalState.answers[idx] === oIdx ? ' selected' : '');
      btn.innerHTML = `<span class="opt-letter">${String.fromCharCode(65 + oIdx)}</span><span>${optText}</span>`;
      btn.addEventListener('click', () => {
        evalState.answers[idx] = oIdx;
        renderEvalQuestion();
      });
      listEl.appendChild(btn);
    });

    document.getElementById('evalPrevBtn').disabled = idx === 0;
    document.getElementById('evalNextBtn').disabled = idx === total - 1;

    // Number navigator grid
    const grid = document.getElementById('evalNumberGrid');
    grid.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const nb = document.createElement('button');
      nb.type = 'button';
      nb.className = 'q-num-btn';
      if (i === idx) nb.classList.add('current');
      if (evalState.answers[i] !== null) nb.classList.add('answered');
      nb.textContent = i + 1;
      nb.addEventListener('click', () => {
        evalState.currentIdx = i;
        renderEvalQuestion();
      });
      grid.appendChild(nb);
    }
  }

  function submitEvaluation() {
    let correct = 0;
    evalQuestions.forEach((q, i) => {
      if (evalState.answers[i] === q.ans) correct++;
    });
    const score = Math.round((correct / evalQuestions.length) * 100);
    evalState.submitted = true;

    if (appState.bestScore === null || score > appState.bestScore) {
      appState.bestScore = score;
    }
    if (score >= 75) {
      appState.progress.evaluasi = true;
    }
    saveState();
    syncProgressUI();

    document.getElementById('evalQuestionView').classList.add('hidden');
    document.getElementById('evalResultView').classList.remove('hidden');

    document.getElementById('evalFinalScore').textContent = score;
    const passed = score >= 75;
    document.getElementById('evalStatusTag').textContent = passed ? 'KOMPETEN / LULUS (≥ 75)' : 'PERLU PENGUATAN MATERI (< 75)';
    document.getElementById('evalResultHeading').textContent = passed ? 'Selamat! Anda Menguasai Materi dengan Baik' : 'Terus Berlatih untuk Mencapai Skor ≥ 75';
    document.getElementById('evalResultSummary').textContent = `Anda menjawab benar ${correct} dari ${evalQuestions.length} soal (Nilai: ${score}/100). Simak pembahasan di bawah ini.`;

    const reviewList = document.getElementById('evalReviewList');
    reviewList.innerHTML = '';
    evalQuestions.forEach((q, i) => {
      const userAns = evalState.answers[i];
      const isRight = userAns === q.ans;
      const div = document.createElement('div');
      div.className = 'review-item ' + (isRight ? 'rev-ok' : 'rev-bad');
      const userLabel = userAns !== null ? `${String.fromCharCode(65 + userAns)}. ${q.opts[userAns]}` : 'Belum dijawab';
      const rightLabel = `${String.fromCharCode(65 + q.ans)}. ${q.opts[q.ans]}`;
      div.innerHTML = `
        <h4>${i + 1}. ${q.q}</h4>
        <p><strong>Jawaban Anda:</strong> ${userLabel} ${isRight ? '✓ Benar' : '✗ Kurang Tepat'}</p>
        ${isRight ? '' : `<p><strong>Kunci Jawaban:</strong> ${rightLabel}</p>`}
        <p><strong>Pembahasan:</strong> ${q.exp}</p>
      `;
      reviewList.appendChild(div);
    });
  }

  // =========================================================================
  // 6. SIMULASI TEMPERATUR REAL-TIME (CHART.JS + HYSTERESIS PHYSICS)
  // =========================================================================
  function initTemperatureSimulation() {
    const startBtn = document.getElementById('simStartBtn');
    const pauseBtn = document.getElementById('simPauseBtn');
    const resetBtn = document.getElementById('simResetBtn');
    const modeSelect = document.getElementById('simControlMode');

    const sliderAmb = document.getElementById('sliderAmbient');
    const sliderSp = document.getElementById('sliderSetpoint');
    const sliderHigh = document.getElementById('sliderUpper');
    const sliderLow = document.getElementById('sliderLower');

    const valAmb = document.getElementById('valAmbient');
    const valSp = document.getElementById('valSetpoint');
    const valHigh = document.getElementById('valUpper');
    const valLow = document.getElementById('valLower');

    const tempEl = document.getElementById('simCurrentTemp');
    const zoneEl = document.getElementById('simZoneLabel');
    const fanCard = document.getElementById('simFanCard');
    const fanStatus = document.getElementById('simFanStatus');
    const fanHint = document.getElementById('simFanHint');
    const heaterCard = document.getElementById('simHeaterCard');
    const heaterStatus = document.getElementById('simHeaterStatus');
    const heaterHint = document.getElementById('simHeaterHint');
    const sysBadge = document.getElementById('simSystemBadge');
    const logicReason = document.getElementById('simLogicReason');

    const sim = {
      running: false,
      timer: null,
      tick: 0,
      temp: 30.5,
      fanOn: false,
      heaterOn: false,
      ambient: parseFloat(sliderAmb.value),
      setpoint: parseFloat(sliderSp.value),
      upper: parseFloat(sliderHigh.value),
      lower: parseFloat(sliderLow.value),
      mode: modeSelect.value
    };

    // Init Chart.js
    const chartCanvas = document.getElementById('tempChart');
    if (typeof Chart !== 'undefined' && chartCanvas) {
      tempChartInstance = new Chart(chartCanvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: ['0s'],
          datasets: [
            {
              label: 'Suhu Aktual (°C)',
              data: [sim.temp],
              borderColor: '#00D9FF',
              backgroundColor: 'rgba(0, 217, 255, 0.14)',
              borderWidth: 3,
              tension: 0.3,
              fill: true,
              pointRadius: 2
            },
            {
              label: 'Batas Atas (°C)',
              data: [sim.upper],
              borderColor: '#EF4444',
              borderDash: [6, 5],
              borderWidth: 1.8,
              pointRadius: 0
            },
            {
              label: 'Setpoint (°C)',
              data: [sim.setpoint],
              borderColor: '#F59E0B',
              borderDash: [3, 4],
              borderWidth: 1.5,
              pointRadius: 0
            },
            {
              label: 'Batas Bawah (°C)',
              data: [sim.lower],
              borderColor: '#10B981',
              borderDash: [6, 5],
              borderWidth: 1.8,
              pointRadius: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: {
            x: {
              ticks: { color: '#94A3B8', maxTicksLimit: 10 },
              grid: { color: 'rgba(148,163,184,0.08)' }
            },
            y: {
              min: 14,
              max: 48,
              ticks: { color: '#94A3B8', callback: (v) => v + '°C' },
              grid: { color: 'rgba(148,163,184,0.1)' }
            }
          },
          plugins: {
            legend: { display: false }
          }
        }
      });
    }

    function syncSliders() {
      sim.ambient = parseFloat(sliderAmb.value);
      sim.setpoint = parseFloat(sliderSp.value);
      sim.upper = parseFloat(sliderHigh.value);
      sim.lower = parseFloat(sliderLow.value);

      // Enforce lower < upper
      if (sim.lower >= sim.upper - 0.5) {
        sim.upper = Math.min(45, sim.lower + 1.0);
        sliderHigh.value = sim.upper;
      }

      valAmb.textContent = sim.ambient.toFixed(1) + ' °C';
      valSp.textContent = sim.setpoint.toFixed(1) + ' °C';
      valHigh.textContent = sim.upper.toFixed(1) + ' °C';
      valLow.textContent = sim.lower.toFixed(1) + ' °C';
    }

    function evaluateControlLogic() {
      let zoneText = '';
      if (sim.temp >= sim.upper) {
        sim.fanOn = true;
        sim.heaterOn = false;
        zoneText = `Suhu ≥ ${sim.upper.toFixed(1)}°C → Kipas Pendingin AKTIF`;
      } else if (sim.temp <= sim.lower) {
        sim.fanOn = false;
        if (sim.mode === 'dual') {
          sim.heaterOn = true;
          zoneText = `Suhu ≤ ${sim.lower.toFixed(1)}°C → Kipas OFF, Pemanas ON`;
        } else {
          sim.heaterOn = false;
          zoneText = `Suhu ≤ ${sim.lower.toFixed(1)}°C → Kipas MATI`;
        }
      } else {
        if (sim.mode === 'dual' && sim.heaterOn && sim.temp >= sim.setpoint) {
          sim.heaterOn = false;
        }
        zoneText = `Zona Hysteresis (${sim.lower.toFixed(1)}–${sim.upper.toFixed(1)}°C) → Status Dipertahankan`;
      }
      return zoneText;
    }

    function renderSimUI(reason) {
      tempEl.textContent = sim.temp.toFixed(2) + ' °C';
      zoneEl.textContent = reason;

      fanCard.classList.toggle('is-fan-on', sim.fanOn);
      fanStatus.textContent = sim.fanOn ? 'KIPAS ON' : 'KIPAS OFF';
      fanHint.textContent = sim.fanOn ? 'Pendinginan konveksi aktif' : `Aktif jika ≥ ${sim.upper.toFixed(1)}°C`;

      heaterCard.classList.toggle('is-heater-on', sim.heaterOn);
      heaterStatus.textContent = sim.heaterOn ? 'PEMANAS ON' : 'PEMANAS OFF';
      heaterHint.textContent =
        sim.mode === 'cooling'
          ? 'Nonaktif pada mode pendingin'
          : sim.heaterOn
          ? 'Elemen pemanas aktif menaikkan suhu'
          : `Aktif jika ≤ ${sim.lower.toFixed(1)}°C`;

      sysBadge.className = 'sys-status-badge ' + (sim.running ? 'running' : sim.tick > 0 ? 'paused' : '');
      sysBadge.textContent = sim.running ? 'RUNNING (LIVE)' : sim.tick > 0 ? 'PAUSED' : 'IDLE';
      logicReason.textContent = reason;
    }

    function stepSimulation() {
      sim.tick++;
      // Thermal model: pulls toward ambient + cooling effect (-0.55 C/s when fan ON) + heating (+0.60 C/s when heater ON)
      const ambPull = (sim.ambient - sim.temp) * 0.14;
      const fanEffect = sim.fanOn ? -0.58 : 0;
      const heatEffect = sim.heaterOn ? 0.65 : 0;
      const noise = (Math.random() - 0.5) * 0.08;

      sim.temp = Math.max(10, Math.min(50, sim.temp + ambPull + fanEffect + heatEffect + noise));
      const reason = evaluateControlLogic();
      renderSimUI(reason);

      if (tempChartInstance) {
        const ds = tempChartInstance.data;
        ds.labels.push(sim.tick + 's');
        ds.datasets[0].data.push(Number(sim.temp.toFixed(2)));
        ds.datasets[1].data.push(sim.upper);
        ds.datasets[2].data.push(sim.setpoint);
        ds.datasets[3].data.push(sim.lower);

        if (ds.labels.length > 45) {
          ds.labels.shift();
          ds.datasets.forEach((d) => d.data.shift());
        }
        tempChartInstance.update();
      }
    }

    startBtn.addEventListener('click', () => {
      if (sim.running) return;
      sim.running = true;
      renderSimUI(evaluateControlLogic());
      sim.timer = setInterval(stepSimulation, 650);
    });

    pauseBtn.addEventListener('click', () => {
      sim.running = false;
      clearInterval(sim.timer);
      renderSimUI('Simulasi dijeda sementara. Klik START untuk melanjutkan.');
    });

    resetBtn.addEventListener('click', () => {
      sim.running = false;
      clearInterval(sim.timer);
      sim.tick = 0;
      sim.temp = 30.5;
      sim.fanOn = false;
      sim.heaterOn = false;
      sliderAmb.value = 33;
      sliderSp.value = 30;
      sliderHigh.value = 32;
      sliderLow.value = 28;
      syncSliders();
      if (tempChartInstance) {
        const ds = tempChartInstance.data;
        ds.labels = ['0s'];
        ds.datasets[0].data = [sim.temp];
        ds.datasets[1].data = [sim.upper];
        ds.datasets[2].data = [sim.setpoint];
        ds.datasets[3].data = [sim.lower];
        tempChartInstance.update();
      }
      renderSimUI('Simulasi direset ke kondisi awal (30,5°C, batas 28–32°C).');
    });

    [sliderAmb, sliderSp, sliderHigh, sliderLow].forEach((s) => {
      s.addEventListener('input', () => {
        syncSliders();
        const r = evaluateControlLogic();
        renderSimUI(r);
      });
    });

    modeSelect.addEventListener('change', () => {
      sim.mode = modeSelect.value;
      if (sim.mode === 'cooling') sim.heaterOn = false;
      renderSimUI(evaluateControlLogic());
    });

    document.getElementById('simPresetHot').addEventListener('click', () => {
      sliderAmb.value = 36;
      syncSliders();
      renderSimUI(evaluateControlLogic());
    });
    document.getElementById('simPresetCool').addEventListener('click', () => {
      sliderAmb.value = 24;
      syncSliders();
      renderSimUI(evaluateControlLogic());
    });
    document.getElementById('simPresetDefault').addEventListener('click', () => {
      sliderAmb.value = 33;
      sliderSp.value = 30;
      sliderHigh.value = 32;
      sliderLow.value = 28;
      syncSliders();
      renderSimUI(evaluateControlLogic());
    });

    syncSliders();
    renderSimUI('Tekan START untuk menjalankan simulasi closed-loop.');
  }

  // =========================================================================
  // 7. THREE.JS INTERACTIVE VIEWER ENGINE + PROCEDURAL 3D MODELS + WEBAR
  // =========================================================================
  function createOrbitController(canvas, camera, defaultDist, defaultTarget) {
    const state = {
      theta: 0.65,
      phi: 1.12,
      radius: defaultDist,
      target: defaultTarget.clone(),
      defaultTheta: 0.65,
      defaultPhi: 1.12,
      defaultRadius: defaultDist,
      defaultTarget: defaultTarget.clone(),
      autoRotate: false,
      dragging: false,
      panning: false,
      lastX: 0,
      lastY: 0,
      movedDist: 0,
      pinchDist: 0
    };

    function updateCamera() {
      const sinPhi = Math.sin(state.phi);
      camera.position.x = state.target.x + state.radius * sinPhi * Math.sin(state.theta);
      camera.position.y = state.target.y + state.radius * Math.cos(state.phi);
      camera.position.z = state.target.z + state.radius * sinPhi * Math.cos(state.theta);
      camera.lookAt(state.target);
    }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      state.dragging = true;
      state.panning = e.button === 2 || e.shiftKey;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.movedDist = 0;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.movedDist += Math.hypot(dx, dy);
      state.lastX = e.clientX;
      state.lastY = e.clientY;

      if (state.panning) {
        const panSpeed = state.radius * 0.0018;
        const forward = new THREE.Vector3();
        camera.getWorldDirection(forward);
        const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        state.target.addScaledVector(right, -dx * panSpeed);
        state.target.addScaledVector(up, dy * panSpeed);
      } else {
        state.theta -= dx * 0.0085;
        state.phi = Math.max(0.18, Math.min(Math.PI - 0.18, state.phi - dy * 0.0085));
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      state.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.radius = Math.max(2.2, Math.min(18, state.radius + e.deltaY * 0.0045));
    }, { passive: false });

    // Touch pinch zoom support
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        state.pinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    }, { passive: true });

    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const diff = state.pinchDist - d;
        state.radius = Math.max(2.2, Math.min(18, state.radius + diff * 0.015));
        state.pinchDist = d;
      }
    }, { passive: true });

    updateCamera();

    return {
      state,
      update() {
        if (state.autoRotate && !state.dragging) {
          state.theta += 0.008;
        }
        updateCamera();
      },
      zoom(delta) {
        state.radius = Math.max(2.2, Math.min(18, state.radius + delta));
      },
      reset() {
        state.theta = state.defaultTheta;
        state.phi = state.defaultPhi;
        state.radius = state.defaultRadius;
        state.target.copy(state.defaultTarget);
      }
    };
  }

  function makeCanvasLabelTexture(text, bg, fg, w = 256, h = 128) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#00D9FF';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.font = 'bold 34px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  // ---- MODEL 1: DS18B20 WATERPROOF PROBE ----
  function buildDS18B20Model() {
    const group = new THREE.Group();
    const clickables = [];
    const anchors = {};

    const tagMesh = (mesh, partKey, keepMat = false) => {
      mesh.userData.partKey = partKey;
      if (!keepMat && mesh.material && mesh.material.emissive) {
        mesh.material = mesh.material.clone();
      }
      clickables.push(mesh);
      return mesh;
    };

    const matSteel = new THREE.MeshStandardMaterial({ color: 0xd0dce5, metalness: 0.88, roughness: 0.22 });
    const matSteelDark = new THREE.MeshStandardMaterial({ color: 0x7b8d9c, metalness: 0.8, roughness: 0.35 });
    const matRubber = new THREE.MeshStandardMaterial({ color: 0x161f2b, metalness: 0.1, roughness: 0.75 });
    const matIC = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.2, roughness: 0.5 });

    // 1. Stainless Steel Probe Tip
    const tipGeo = new THREE.SphereGeometry(0.32, 32, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    const tipMesh = tagMesh(new THREE.Mesh(tipGeo, matSteel), 'probeTip');
    tipMesh.position.set(0, 2.1, 0);
    group.add(tipMesh);
    anchors.probeTip = new THREE.Vector3(0, 2.35, 0);

    // 2. Stainless Steel Probe Body (translucent lower window optional via clearcoat feel, solid upper)
    const bodyGeo = new THREE.CylinderGeometry(0.32, 0.32, 2.2, 32);
    const bodyMesh = tagMesh(new THREE.Mesh(bodyGeo, matSteel), 'probeBody');
    bodyMesh.position.set(0, 1.0, 0);
    group.add(bodyMesh);
    anchors.probeBody = new THREE.Vector3(0.35, 1.1, 0);

    // Crimping rings
    [-0.02, 0.25].forEach((y) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.022, 12, 32), matSteelDark);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      group.add(ring);
    });

    // 3. Internal DS18B20 Sensor IC (visible at cutaway/side collar badge & floating indicator)
    const icGroup = new THREE.Group();
    const icBody = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.18), matIC), 'sensorIC');
    icBody.position.set(0.45, 1.75, 0.25);
    const icBadge = tagMesh(new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.22),
      new THREE.MeshBasicMaterial({ map: makeCanvasLabelTexture('DS18B20 IC', '#091a30', '#00D9FF', 256, 96), side: THREE.DoubleSide })
    ), 'sensorIC');
    icBadge.position.set(0.75, 1.75, 0.25);
    icGroup.add(icBody, icBadge);
    group.add(icGroup);
    anchors.sensorIC = new THREE.Vector3(0.65, 1.85, 0.25);

    // 4. Heat-Shrink Sleeve
    const shrinkGeo = new THREE.CylinderGeometry(0.27, 0.23, 0.65, 28);
    const shrinkMesh = tagMesh(new THREE.Mesh(shrinkGeo, matRubber), 'heatShrink');
    shrinkMesh.position.set(0, -0.4, 0);
    group.add(shrinkMesh);
    anchors.heatShrink = new THREE.Vector3(-0.32, -0.4, 0);

    // Main Black Cable Sheath
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.7, 0),
      new THREE.Vector3(0.05, -1.25, 0.08),
      new THREE.Vector3(-0.08, -1.75, 0.15)
    ]);
    const mainCable = tagMesh(new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 20, 0.15, 16, false), matRubber), 'heatShrink');
    group.add(mainCable);

    // 5. Three Colored Insulated Wires (Red=VCC, Yellow=DATA, Black=GND)
    const wireSpecs = [
      { key: 'wireRed', color: 0xef4444, xEnd: -0.55, zEnd: 0.25 },
      { key: 'wireYellow', color: 0xfacc15, xEnd: 0.0, zEnd: 0.32 },
      { key: 'wireBlack', color: 0x334155, xEnd: 0.55, zEnd: 0.25 }
    ];
    wireSpecs.forEach((ws) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, -1.75, 0.15),
        new THREE.Vector3(ws.xEnd * 0.5, -2.15, ws.zEnd * 0.8),
        new THREE.Vector3(ws.xEnd, -2.6, ws.zEnd)
      ]);
      const matW = new THREE.MeshStandardMaterial({ color: ws.color, roughness: 0.45, metalness: 0.1 });
      const tube = tagMesh(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.048, 12, false), matW), ws.key);
      group.add(tube);
      anchors[ws.key] = new THREE.Vector3(ws.xEnd, -2.25, ws.zEnd);
    });

    // 6. 3-Pin Connector Housing & Gold Pins
    const connGroup = new THREE.Group();
    const housing = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.36, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.2 })
    ), 'connector');
    housing.position.set(0, -2.75, 0.27);
    connGroup.add(housing);

    const matGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.2 });
    [-0.55, 0, 0.55].forEach((px) => {
      const pin = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.06), matGold), 'connector');
      pin.position.set(px, -3.05, 0.27);
      connGroup.add(pin);
    });
    group.add(connGroup);
    anchors.connector = new THREE.Vector3(0, -2.85, 0.45);

    // Center model vertically
    group.position.y = 0.25;
    return { group, clickables, anchors };
  }

  // ---- MODEL 2: FULL TEMPERATURE CONTROL SYSTEM ----

  function buildControlSystemModel() {
    const group = new THREE.Group();
    const clickables = [];
    const anchors = {};
    const parts = {};

    const tagMesh = (mesh, partKey, keepMat = false) => {
      mesh.userData.partKey = partKey;
      if (!keepMat && mesh.material && mesh.material.emissive) mesh.material = mesh.material.clone();
      clickables.push(mesh);
      return mesh;
    };

    const registerPart = (key, obj, basePos, explodeOffset) => {
      obj.position.copy(basePos);
      group.add(obj);
      parts[key] = { obj, basePos: basePos.clone(), explodeOffset: explodeOffset.clone() };
      anchors[key] = basePos.clone();
    };

    const makeScrew = (r = 0.055, h = 0.04, color = 0xcbd5e1) => {
      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, h, 18),
        new THREE.MeshStandardMaterial({ color, metalness: 0.95, roughness: 0.22 })
      );
      screw.rotation.x = Math.PI / 2;
      return screw;
    };

    const makeCable = (points, color, radius = 0.03, tubular = 22) => {
      const curve = new THREE.CatmullRomCurve3(points);
      return new THREE.Mesh(
        new THREE.TubeGeometry(curve, tubular, radius, 8, false),
        new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.08 })
      );
    };

    // Geometry helpers: use true openings and high resolution face artwork.
    const surface = (color, roughness=.48, metalness=.08) => new THREE.MeshStandardMaterial({color,roughness,metalness});
    const box = (parent,key,w,h,d,x,y,z,mat) => {
      const m=tagMesh(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat),key,true);
      m.position.set(x,y,z); parent.add(m); return m;
    };
    const artwork = (w,h,paint) => {
      const c=document.createElement('canvas'); c.width=w; c.height=h;
      paint(c.getContext('2d'),w,h); const t=new THREE.CanvasTexture(c);
      if (THREE.sRGBEncoding !== undefined) t.encoding=THREE.sRGBEncoding;
      if (THREE.SRGBColorSpace !== undefined) t.colorSpace=THREE.SRGBColorSpace;
      t.anisotropy=8; return t;
    };
    const topArt = (parent,key,w,d,x,y,z,tex) => {
      const m=tagMesh(new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({map:tex,toneMapped:false})),key);
      m.rotation.x=-Math.PI/2; m.position.set(x,y,z); parent.add(m); return m;
    };
    // Mounting base
    const basePlate = new THREE.Mesh(
      new THREE.BoxGeometry(10.1, 0.16, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x34465a, metalness: 0.08, roughness: 0.78 })
    );
    basePlate.position.set(0, -1.28, 0);
    group.add(basePlate);
    const baseGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(9.9, 6.0),
      new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
    );
    baseGlow.rotation.x = -Math.PI / 2;
    baseGlow.position.set(0, -1.195, 0);
    group.add(baseGlow);

    // 1. Chamber / Ruang uji
    const chamberGroup = new THREE.Group();
    const acrylicMat = new THREE.MeshStandardMaterial({color:0xa4dce4, transparent:true, opacity:0.085, depthWrite:false, roughness:.24, metalness:0, side:THREE.DoubleSide});
    [[3.3,2.2,0,0,-1.4,0],[3.3,2.2,0,0,1.4,0],[2.8,2.2,-1.65,0,0,Math.PI/2],[2.8,2.2,1.65,0,0,Math.PI/2],[3.3,2.8,0,1.1,0,0]].forEach(([w,h,x,y,z,rot],i)=>{
      const pane=tagMesh(new THREE.Mesh(new THREE.PlaneGeometry(w,h),acrylicMat),'chamber',true);
      pane.position.set(x,y,z); if(i===4) pane.rotation.x=-Math.PI/2; else pane.rotation.y=rot;
      pane.renderOrder=5; chamberGroup.add(pane);
    });
    const chamberEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.32, 2.22, 2.82)),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
    );
    chamberGroup.add(chamberEdges);
    const chamberFloor = new THREE.Mesh(
      new THREE.BoxGeometry(2.95, 0.08, 2.45),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.22, roughness: 0.58 })
    );
    chamberFloor.position.set(0, -1.03, 0);
    chamberGroup.add(chamberFloor);
    // Slim acrylic corner posts, not a solid wall over the electronics.
    for(const x of [-1.64,1.64]) for(const z of [-1.39,1.39]) box(chamberGroup,'chamber',.045,2.2,.045,x,0,z,surface(0x9fb9c5));
    const screenCanvas = document.createElement('canvas');
    screenCanvas.width = 360; screenCanvas.height = 150;
    const sctx = screenCanvas.getContext('2d');
    sctx.fillStyle = '#041220'; sctx.fillRect(0, 0, 360, 150);
    sctx.fillStyle = '#22c55e'; sctx.font = 'bold 26px sans-serif'; sctx.fillText('SUHU', 22, 38);
    sctx.fillStyle = '#67e8f9'; sctx.font = 'bold 58px sans-serif'; sctx.fillText('32.4°C', 120, 92);
    sctx.fillStyle = '#93c5fd'; sctx.font = '24px sans-serif'; sctx.fillText('THERMOLAB', 148, 126);
    const screenTex = new THREE.CanvasTexture(screenCanvas);
    const screenMesh = tagMesh(new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 0.42),
      new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })
    ), 'chamber');
    screenMesh.position.set(0.05, 0.75, 1.42);
    chamberGroup.add(screenMesh);
    registerPart('chamber', chamberGroup, new THREE.Vector3(2.05, -0.02, 0), new THREE.Vector3(1.0, 0.95, 0));

    // 2. Fan DC axial
    const fanGroup = new THREE.Group();
    const fanFrameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.25 });
    const fanShape=new THREE.Shape(); fanShape.moveTo(-.86,-.86);fanShape.lineTo(.86,-.86);fanShape.lineTo(.86,.86);fanShape.lineTo(-.86,.86);fanShape.closePath();
    const aperture=new THREE.Path(); aperture.absarc(0,0,.72,0,Math.PI*2,true); fanShape.holes.push(aperture);
    const frameGeo=new THREE.ExtrudeGeometry(fanShape,{depth:.18,bevelEnabled:false,curveSegments:40}); frameGeo.translate(0,0,-.09);frameGeo.rotateY(Math.PI/2);
    const fanFrame=tagMesh(new THREE.Mesh(frameGeo,fanFrameMat),'fan');fanGroup.add(fanFrame);
    const fanOpening = tagMesh(new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.2, 36, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, side: THREE.DoubleSide, roughness: 0.38, metalness: 0.22 })
    ), 'fan');
    fanOpening.rotation.z = Math.PI / 2;
    fanGroup.add(fanOpening);
    [-0.68, 0.68].forEach(y => {
      [-0.68, 0.68].forEach(z => {
        const hole = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 20), new THREE.MeshStandardMaterial({ color: 0x0b1220 })), 'fan');
        hole.rotation.z = Math.PI / 2;
        hole.position.set(0, y, z);
        fanGroup.add(hole);
        const screw = makeScrew(0.04, 0.04, 0x94a3b8);
        screw.position.set(0.1, y, z);
        fanGroup.add(screw);
      });
    });
    // Four support spokes behind the rotor, like a real axial fan.
    for(let i=0;i<4;i++) {const a=i*Math.PI/2+Math.PI/4;const spoke=box(fanGroup,'fan',.065,.70,.075,-.11,Math.cos(a)*.36,Math.sin(a)*.36,fanFrameMat);spoke.rotation.x=a;}
    const fanRotor = new THREE.Group();
    const hub = tagMesh(new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.2, 24),
      new THREE.MeshStandardMaterial({ color: 0x93c5fd, metalness: 0.52, roughness: 0.25 })
    ), 'fan');
    hub.rotation.z = Math.PI / 2;
    fanRotor.add(hub);
    for (let i = 0; i < 7; i++) {
      const blade = tagMesh(new THREE.Mesh(
        new THREE.BoxGeometry(0.045, 0.5, 0.16),
        new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.32, metalness: 0.16 })
      ), 'fan');
      const ang = (i * Math.PI * 2) / 7;
      blade.position.set(0, Math.cos(ang) * 0.33, Math.sin(ang) * 0.33);
      blade.rotation.x = ang;
      blade.rotation.y = 0.58;
      fanRotor.add(blade);
    }
    fanGroup.add(fanRotor);
    const fanCable1 = makeCable([
      new THREE.Vector3(0.03, -0.3, -0.1), new THREE.Vector3(0.42, -0.55, -0.15), new THREE.Vector3(0.82, -0.8, -0.2)
    ], 0xef4444, 0.018);
    const fanCable2 = makeCable([
      new THREE.Vector3(0.03, -0.24, -0.05), new THREE.Vector3(0.42, -0.5, -0.08), new THREE.Vector3(0.82, -0.73, -0.11)
    ], 0x111827, 0.018);
    fanGroup.add(fanCable1, fanCable2);
    const airParticles = [];
    const partMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.82 });
    for (let i = 0; i < 16; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), partMat);
      p.position.set(0.25 + (i * 0.12), (Math.random() - 0.5) * 0.76, (Math.random() - 0.5) * 0.76);
      fanGroup.add(p);
      airParticles.push(p);
    }
    registerPart('fan', fanGroup, new THREE.Vector3(3.81, -0.02, 0), new THREE.Vector3(2.1, 0.35, 0));

    // 3. Heater PTC style
    const heaterGroup = new THREE.Group();
    const heaterShell=surface(0x1d2329,.66);
    box(heaterGroup,'heater',1.48,.10,.68,0,-.20,0,heaterShell);
    for(const z of [-.30,.30]) box(heaterGroup,'heater',1.48,.37,.09,0,0,z,heaterShell);
    for(const x of [-.70,.70]) box(heaterGroup,'heater',.12,.37,.68,x,0,0,heaterShell);
    const finMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.28, metalness: 0.76, emissive: new THREE.Color(0xff6b00), emissiveIntensity: 0.0 });
    for (let i = -12; i <= 12; i++) {
      const fin = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.34, 0.50), finMat), 'heater', true);
      fin.position.set(i * 0.049, 0.0, 0);
      heaterGroup.add(fin);
    }
    const heaterBracketL = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.74), new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45 })), 'heater');
    heaterBracketL.position.set(-0.63, -0.22, 0);
    const heaterBracketR = heaterBracketL.clone(); heaterBracketR.position.x = 0.63;
    heaterGroup.add(heaterBracketL, heaterBracketR);
    const heaterCableA = makeCable([new THREE.Vector3(-0.52, -0.1, 0.12), new THREE.Vector3(-0.82, -0.25, 0.16), new THREE.Vector3(-1.18, -0.38, 0.22)], 0x111827, 0.016);
    const heaterCableB = makeCable([new THREE.Vector3(-0.52, -0.1, -0.12), new THREE.Vector3(-0.82, -0.28, -0.12), new THREE.Vector3(-1.18, -0.42, -0.18)], 0x334155, 0.016);
    heaterGroup.add(heaterCableA, heaterCableB);
    registerPart('heater', heaterGroup, new THREE.Vector3(2.05, -0.83, 0.55), new THREE.Vector3(0.95, -0.62, 1.28));

    // 4. DS18B20 waterproof probe
    const sensorGroup = new THREE.Group();
    const dsCable = makeCable([
      new THREE.Vector3(-0.6, 0.0, 0.02), new THREE.Vector3(-0.35, 0.16, 0.04), new THREE.Vector3(0.02, 0.26, 0.02)
    ], 0x0f172a, 0.045, 20);
    sensorGroup.add(dsCable);
    const probeSleeve = tagMesh(new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.24, 18),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6, metalness: 0.08 })
    ), 'ds18b20');
    probeSleeve.rotation.z = Math.PI / 2;
    probeSleeve.position.set(0.02, 0.26, 0.02);
    const probeSteel = tagMesh(new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.9, 20),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.95, roughness: 0.18 })
    ), 'ds18b20');
    probeSteel.rotation.z = Math.PI / 2;
    probeSteel.position.set(0.56, 0.26, 0.02);
    sensorGroup.add(probeSleeve, probeSteel);
    ['#ef4444','#facc15','#111827'].forEach((col, idx) => {
      const wire = makeCable([
        new THREE.Vector3(-0.88, 0.02 + idx*0.02, -0.05 + idx*0.05), new THREE.Vector3(-0.98, 0.08 + idx*0.03, -0.05 + idx*0.05), new THREE.Vector3(-1.12, 0.14 + idx*0.02, -0.06 + idx*0.05)
      ], parseInt(col.slice(1), 16), 0.01, 10);
      sensorGroup.add(wire);
    });
    registerPart('ds18b20', sensorGroup, new THREE.Vector3(0.72, 0.26, 0.2), new THREE.Vector3(-0.05, 1.35, 0.5));

    // MB-102 style 30-column solderless board. Both modules are on this board.
    const breadboardGroup=new THREE.Group();
    const bbPlastic=surface(0xe7e8e4,.72);
    box(breadboardGroup,'breadboard',4.10,.23,2.52,0,0,0,bbPlastic);
    const bbTop=artwork(2048,1260,(c,W,H)=>{
      c.fillStyle='#eeeee9';c.fillRect(0,0,W,H);
      c.fillStyle='#d4d7d5';c.fillRect(0,H*.475,W,H*.05);
      const hole=(x,y)=>{c.fillStyle='#b5b8b6';c.fillRect(x-15,y-15,30,30);c.fillStyle='#43484b';c.fillRect(x-9,y-9,18,18);c.fillStyle='#15191b';c.fillRect(x-6,y-6,12,12);};
      const rowY=[.22,.265,.31,.355,.40,.60,.645,.69,.735,.78];
      c.font='22px sans-serif';c.textAlign='center';c.fillStyle='#51565a';
      for(let i=0;i<30;i++){const x=W*(.065+.03*i);c.fillStyle='#51565a';c.fillText(String(i+1),x,H*.187);c.fillText(String(i+1),x,H*.82);rowY.forEach(y=>hole(x,H*y));}
      c.font='26px sans-serif'; rowY.forEach((y,i)=>{c.fillStyle='#4b5563';c.fillText('abcdefghij'[i],W*.027,H*y+8);c.fillText('abcdefghij'[i],W*.966,H*y+8);});
      [.055,.945].forEach(y=>{c.fillStyle='#b9423a';c.fillRect(W*.045,H*y,W*.91,5);});
      [.14,.86].forEach(y=>{c.fillStyle='#37649d';c.fillRect(W*.045,H*y,W*.91,5);});
      for(let i=0;i<30;i++){if(i%6===5)continue;const x=W*(.065+.03*i);[.082,.115,.885,.918].forEach(y=>hole(x,H*y));}
      c.font='bold 32px sans-serif';c.fillStyle='#b9423a';c.fillText('+',30,75);c.fillText('+',30,1195);c.fillStyle='#37649d';c.fillText('−',30,175);c.fillText('−',30,1090);
    });
    topArt(breadboardGroup,'breadboard',4.08,2.50,0,.116,0,bbTop);
    registerPart('breadboard',breadboardGroup,new THREE.Vector3(-2.55,-1.08,1.22),new THREE.Vector3(-.5,-.05,.5));

    // 5. ESP32 dev board
    const espGroup = new THREE.Group();
    const espPcb = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(1.65, 0.09, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.46, metalness: 0.18 })
    ), 'esp32');
    espGroup.add(espPcb);
    const espHoles = [[-0.72,-0.39],[0.72,-0.39],[-0.72,0.39],[0.72,0.39]];
    espHoles.forEach(([x,z]) => {
      const hole = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.1,18), new THREE.MeshStandardMaterial({ color: 0x1e293b })), 'esp32');
      hole.position.set(x,.047,z); espGroup.add(hole);
    });
    const espShield = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.12, 0.58),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.88, roughness: 0.24 })
    ), 'esp32');
    espShield.position.set(-0.12, 0.1, 0.02);
    espGroup.add(espShield);
    const shieldLabel = tagMesh(new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.46),
      new THREE.MeshBasicMaterial({ map: makeCanvasLabelTexture('ESP32', '#d1d5db', '#111827', 256, 128), toneMapped: false })
    ), 'esp32');
    shieldLabel.rotation.x = -Math.PI / 2;
    shieldLabel.position.set(-0.12, 0.166, 0.02);
    espGroup.add(shieldLabel);
    const usbPort = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.11, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.22 })
    ), 'esp32');
    usbPort.position.set(0.76, 0.08, 0);
    espGroup.add(usbPort);
    const chip = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.22,0.07,0.22), new THREE.MeshStandardMaterial({ color: 0x111827 })), 'esp32');
    chip.position.set(0.38,0.09,0.13);
    espGroup.add(chip);
    const led = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.08,0.05,0.08), new THREE.MeshBasicMaterial({ color: 0xf59e0b })), 'esp32');
    led.position.set(0.25,0.08,-0.18);
    espGroup.add(led);
    const pinMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.88, roughness: 0.22 });
    for (let i = 0; i < 15; i++) {
      const x = -0.63 + i * 0.09;
      [-0.42, 0.42].forEach(z => {
        const pin = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.03), pinMat), 'esp32');
        pin.position.set(x, -0.12, z);
        espGroup.add(pin);
      });
    }
    // Silkscreen, antenna traces, solder pads, and surface mounted parts.
    const boardSilk=artwork(1024,576,(c,W,H)=>{c.fillStyle='#161b21';c.fillRect(0,0,W,H);c.font='18px monospace';c.textAlign='center';for(let i=0;i<15;i++){const x=110+i*56;c.fillStyle='#a3a8aa';[32,544].forEach(y=>{c.fillRect(x-13,y-10,26,20);});c.fillStyle='#f2f3f4';c.fillText(['EN','VP','VN','34','35','32','33','25','26','27','14','12','13','GND','VIN'][i],x,68);c.fillText(['23','22','TX','RX','21','19','18','5','17','16','4','0','2','15','3V3'][i],x,518);}c.strokeStyle='#ac9752';c.lineWidth=5;c.beginPath();c.moveTo(36,130);for(let i=0;i<6;i++){c.lineTo(36+(i%2)*88,130+i*58);}c.stroke();c.fillStyle='#b9bec0';c.fillText('ESP32 DEVKIT V1',750,420);});
    topArt(espGroup,'esp32',1.64,.94,0,.046,0,boardSilk);
    for(let i=0;i<9;i++)box(espGroup,'esp32',.07,.032,.035,.28+(i%3)*.095,.062,-.28+Math.floor(i/3)*.09,surface(i%2?0x92816b:0x24272b));
    for(const z of [-.32,.32])box(espGroup,'esp32',.12,.07,.11,.58,.08,z,surface(0x32373c));
    registerPart('esp32', espGroup, new THREE.Vector3(-3.48, -0.75, 1.25), new THREE.Vector3(-.75, 1.25, .3));

    // 6. Relay/MOSFET module
    const drvGroup = new THREE.Group();
    const drvPcb = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.08, 0.92),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.44, metalness: 0.16 })
    ), 'driver');
    drvGroup.add(drvPcb);
    const relayCube = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.54, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.26, metalness: 0.1 })
    ), 'driver');
    relayCube.position.set(-0.12, 0.31, -0.02);
    drvGroup.add(relayCube);
    const relayLabel = tagMesh(new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.28),
      new THREE.MeshBasicMaterial({ map: artwork(512,256,(c,W,H)=>{c.fillStyle='#2459bd';c.fillRect(0,0,W,H);c.fillStyle='#fff';c.font='bold 48px sans-serif';c.fillText('5V RELAY',32,70);c.font='28px sans-serif';c.fillText('SRD-05VDC',32,120);c.fillText('NO  COM  NC',32,195);}), toneMapped: false })
    ), 'driver');
    relayLabel.rotation.x = -Math.PI/2;
    relayLabel.position.set(-0.12, 0.59, -0.02);
    drvGroup.add(relayLabel);
    const termBlock = tagMesh(new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.18, 0.68),
      new THREE.MeshStandardMaterial({ color: 0x245bb1, roughness: 0.45, metalness: 0.12 })
    ), 'driver');
    termBlock.position.set(0.52, 0.1, 0);
    drvGroup.add(termBlock);
    const ledGreen = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.12,14), new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x14532d, emissiveIntensity: 0.7 })), 'driver');
    ledGreen.rotation.x = Math.PI/2; ledGreen.position.set(0.38,0.12,0.22);
    const ledRed = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.12,14), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.7 })), 'driver');
    ledRed.rotation.x = Math.PI/2; ledRed.position.set(0.54,0.12,0.22);
    const transistor = tagMesh(new THREE.Mesh(new THREE.BoxGeometry(0.16,0.16,0.16), new THREE.MeshStandardMaterial({ color: 0x0f172a })), 'driver');
    transistor.position.set(0.36,0.12,-0.15);
    const diode = tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.18,12), new THREE.MeshStandardMaterial({ color: 0x111827 })), 'driver');
    diode.rotation.z = Math.PI/2; diode.position.set(0.1,0.09,0.28);
    drvGroup.add(ledGreen, ledRed, transistor, diode);
    for(let i=0;i<3;i++){const z=-.22+i*.22;const terminal=tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(.064,.064,.025,18),surface(0xadb4bd,.3,.45)),'driver');terminal.position.set(.52,.205,z);drvGroup.add(terminal);box(drvGroup,'driver',.09,.007,.018,.52,.22,z,surface(0x303942));box(drvGroup,'driver',.045,.20,.045,-.64,-.09,z,surface(0xc8aa5a,.3,.3));}
    for(const x of [-.62,.62]) for(const z of [-.37,.37]) box(drvGroup,'driver',.09,.08,.09,x,-.075,z,surface(0x20252b));
    registerPart('driver', drvGroup, new THREE.Vector3(-1.48, -0.84, 1.25), new THREE.Vector3(.1, 1.5, .6));

    // Dual-channel bench power supply, front panel based on supplied reference.
    const psuGroup=new THREE.Group(); const caseMat=surface(0xb4b9bd,.55,.08), bezelMat=surface(0xd4d7d8,.55), darkMat=surface(0x20272d,.46);
    box(psuGroup,'psu',2.70,1.48,1.45,0,0,0,caseMat);
    box(psuGroup,'psu',2.68,1.45,.09,0,0,.75,bezelMat);
    for(const x of [-.83,.83])for(const z of [-.47,.47])box(psuGroup,'psu',.26,.09,.24,x,-.77,z,darkMat);
    for(const x of [-.30,.30])box(psuGroup,'psu',.14,.23,.18,x,.84,0,bezelMat);
    box(psuGroup,'psu',.74,.14,.22,0,.99,0,bezelMat);
    for(let i=0;i<12;i++) {box(psuGroup,'psu',.013,.045,.88,-1.355,.44-i*.063,0,darkMat);box(psuGroup,'psu',.013,.045,.88,1.355,.44-i*.063,0,darkMat);}
    const panelTex=artwork(2048,1120,(c,W,H)=>{
      c.fillStyle='#cdd0d2';c.fillRect(0,0,W,H);c.fillStyle='#151a20';c.fillRect(54,48,1100,74);c.fillStyle='#f8fafc';c.font='bold 35px sans-serif';c.fillText('THERMOLAB  •  DC BENCH POWER SUPPLY',78,98);
      c.fillStyle='#22272b';c.fillRect(55,158,1225,665);c.fillStyle='#090e13';c.fillRect(78,181,1179,619);
      for(let i=0;i<2;i++){const x=112+i*562;const col=i?'#f4d04c':'#35bf78';c.fillStyle=col;c.fillRect(x,220,522,68);c.fillStyle='#101820';c.font='bold 38px sans-serif';c.fillText('CH'+(i+1)+'   CV',x+20,266);c.fillStyle='#11241f';c.fillRect(x,300,522,422);c.strokeStyle=col;c.lineWidth=5;c.strokeRect(x,300,522,422);c.fillStyle='#f4f8f8';c.font='bold 88px monospace';c.fillText(i?'5.000':'12.000',x+20,431);c.font='44px monospace';c.fillText('V',x+460,430);c.font='bold 69px monospace';c.fillText('0.000',x+20,565);c.font='40px monospace';c.fillText('A',x+460,563);c.font='29px sans-serif';c.fillStyle='#9ab9b0';c.fillText('SET OUTPUT  /  SIM',x+20,680);}
      c.fillStyle='#939ba2';c.fillRect(1310,150,360,670);c.fillStyle='#414c56';c.font='bold 29px sans-serif';c.fillText('ADJUST',1740,170);c.fillText('CH1 / CH2',1390,720);
      const labels=['MENU','STORE','SET','TIMER','PARA','ON/OFF'];for(let i=0;i<6;i++){const x=1330+(i%2)*166,y=175+Math.floor(i/2)*110;c.fillStyle='#e9edef';c.fillRect(x,y,146,78);c.fillStyle='#374151';c.font='bold 25px sans-serif';c.fillText(labels[i],x+10,y+47);}
      c.fillStyle='#626b73';c.fillRect(52,848,1944,4);c.font='bold 25px sans-serif';c.fillText('POWER',70,929);c.fillText('CH1 OUTPUT',390,912);c.fillText('CH2 OUTPUT',1010,912);c.fillText('AUX 5V',1670,912);c.fillStyle='#2b3439';c.font='24px sans-serif';c.fillText('−        +        GND',420,970);c.fillText('−        +',1030,970);
    });
    const panel=tagMesh(new THREE.Mesh(new THREE.PlaneGeometry(2.65,1.43),new THREE.MeshBasicMaterial({map:panelTex,toneMapped:false})),'psu');panel.position.set(0,0,.799);psuGroup.add(panel);
    const knob=tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(.18,.18,.13,40),bezelMat),'psu');knob.rotation.x=Math.PI/2;knob.position.set(1.03,.32,.855);psuGroup.add(knob);
    for(let i=0;i<24;i++){const a=i*Math.PI/12;const rib=box(psuGroup,'psu',.021,.021,.10,1.03+Math.cos(a)*.175,.32+Math.sin(a)*.175,.86,caseMat);rib.rotation.z=a;}
    for(const [x,col] of [[-.84,0x15191d],[-.59,0xc53030],[-.27,0x23854d],[.04,0x15191d],[.30,0xc53030],[.79,0x15191d],[1.06,0xc53030]]){
      const washer=tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(.082,.082,.075,24),surface(col,.42,.03)),'psu');washer.rotation.x=Math.PI/2;washer.position.set(x,-.54,.83);psuGroup.add(washer);
      const socket=tagMesh(new THREE.Mesh(new THREE.CylinderGeometry(.038,.038,.01,20),darkMat),'psu');socket.rotation.x=Math.PI/2;socket.position.set(x,-.54,.873);psuGroup.add(socket);
    }
    box(psuGroup,'psu',.20,.11,.07,-1.13,-.48,.84,bezelMat);
    registerPart('psu',psuGroup,new THREE.Vector3(-2.50,-.36,-1.48),new THREE.Vector3(-.7,.8,-.9));

    // Connecting wires
    const wireGroup = new THREE.Group();
    const addWire = (pts, color, radius = 0.032) => {
      const mesh = makeCable(pts, color, radius, 28);
      wireGroup.add(mesh);
    };
    addWire([new THREE.Vector3(.13,.52,.22),new THREE.Vector3(-.48,.32,.38),new THREE.Vector3(-2.55,-.58,.62),new THREE.Vector3(-3.12,-.68,.80)],0xe9b940,.025);
    addWire([new THREE.Vector3(-3.12,-.68,1.69),new THREE.Vector3(-2.6,-.46,2.02),new THREE.Vector3(-1.93,-.65,1.50)],0x2496bb,.024);
    addWire([new THREE.Vector3(-3.09,-.90,-.60),new THREE.Vector3(-3.1,-.98,-.12),new THREE.Vector3(-2.15,-.86,.12),new THREE.Vector3(-.96,-.63,1.03)],0xc73737,.028);
    addWire([new THREE.Vector3(-3.34,-.90,-.60),new THREE.Vector3(-3.45,-.98,.05),new THREE.Vector3(-2.98,-.91,.22),new THREE.Vector3(-3.4,-.68,.80)],0x303944,.028);
    addWire([new THREE.Vector3(-.96,-.63,1.25),new THREE.Vector3(-.35,-.90,2.03),new THREE.Vector3(2.9,-.96,2.22),new THREE.Vector3(4.25,-.51,.20)],0xc73737,.028);
    addWire([new THREE.Vector3(-.96,-.63,1.47),new THREE.Vector3(-.32,-.88,1.75),new THREE.Vector3(.63,-.88,.83),new THREE.Vector3(1.28,-.84,.67)],0x8b65be,.028);
    wireGroup.visible = true;
    group.add(wireGroup);

    const labelOffsets={chamber:new THREE.Vector3(.2,1.12,0),breadboard:new THREE.Vector3(0,.15,1.2),esp32:new THREE.Vector3(0,.30,0),driver:new THREE.Vector3(0,.66,0),psu:new THREE.Vector3(0,1.0,0),fan:new THREE.Vector3(0,.86,0),heater:new THREE.Vector3(0,.34,0),ds18b20:new THREE.Vector3(.45,.42,0)};
    return {
      labelOffsets,
      group,
      clickables,
      anchors,
      parts,
      wireGroup,
      fanRotor,
      airParticles,
      heaterMat: finMat,
      chamberScreen: screenTex
    };
  }


  // ---- UNIFIED STUDIO + MARKER-BASED AR MANAGER ----
  function createStudioViewer(opts) {
    const canvas = document.getElementById(opts.canvasId);
    const stage = document.getElementById(opts.stageId);
    const gateEl = document.getElementById(opts.gateId);
    const labelsLayer = document.getElementById(opts.labelsId);
    const aframeHost = document.getElementById(opts.aframeHostId);
    const modeBadge = document.getElementById(opts.modeBadgeId);
    const statusBanner = document.getElementById(opts.statusId);
    const stopBtn = document.getElementById(opts.stopBtnId);
    const trackingHud = document.getElementById(opts.trackingHudId);
    const trackingText = document.getElementById(opts.trackingTextId);
    const tempHud = opts.tempHudId ? document.getElementById(opts.tempHudId) : null;
    const scanGuide = opts.scanGuideId ? document.getElementById(opts.scanGuideId) : null;
    const fullscreenBtn = opts.fullscreenBtnId ? document.getElementById(opts.fullscreenBtnId) : null;

    if (!canvas || !stage) return null;

    if (typeof THREE === 'undefined') {
      if (statusBanner) {
        statusBanner.textContent = 'Library 3D (Three.js/A-Frame) gagal dimuat. Pastikan koneksi internet aktif saat memuat halaman.';
      }
      return null;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, Math.max(1, stage.clientWidth) / Math.max(1, stage.clientHeight), 0.1, 100);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2.5));
    renderer.setSize(Math.max(1, stage.clientWidth), Math.max(1, stage.clientHeight));
    renderer.setClearColor(0x000000, 0);
    if(THREE.sRGBEncoding!==undefined) renderer.outputEncoding=THREE.sRGBEncoding;
    if(THREE.SRGBColorSpace!==undefined) renderer.outputColorSpace=THREE.SRGBColorSpace;
    if(THREE.ACESFilmicToneMapping!==undefined){renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;}

    // Lighting
    scene.add(new THREE.HemisphereLight(0xf5f7fa, 0x68717b, .85));
    scene.add(new THREE.AmbientLight(0xffffff, 0.24));
    const dirLight = new THREE.DirectionalLight(0xffffff, .95);
    dirLight.position.set(5, 8, 6);
    scene.add(dirLight);
    const rimLight = new THREE.PointLight(0xffffff, .30, 24);
    rimLight.position.set(-4, 3, -4);
    scene.add(rimLight);

    // Subtle Grid Floor
    const grid = new THREE.GridHelper(12, 18, 0x00d9ff, 0x1e3a5f);
    grid.position.y = opts.gridY;
    grid.material.opacity = 0.25;
    grid.material.transparent = true;
    scene.add(grid);

    const modelData = opts.buildModel();
    scene.add(modelData.group);

    const orbit = createOrbitController(canvas, camera, opts.defaultDist, opts.defaultTarget);
    if (opts.viewAngle !== undefined) { orbit.state.theta=orbit.state.defaultTheta=opts.viewAngle; orbit.state.phi=orbit.state.defaultPhi=.98; orbit.update(); }
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let selectedMeshList = [];
    let showLabels = true;
    let arActiveMode = 'idle'; // 'idle' (gate shown, NO 3D model yet!) | '3d' (fallback) | 'hiro' (live AR)
    let arInteractiveState = {
      rotX: 0,
      rotY: 0,
      scaleMult: 1,
      dragging: false,
      lastX: 0,
      lastY: 0
    };


    let scanLockTimer = null;
    function setScanGuideVisible(visible, found = false) {
      if (!scanGuide) return;
      clearTimeout(scanLockTimer);
      scanGuide.classList.toggle('hidden', !visible);
      scanGuide.classList.toggle('found', visible && found);
      scanGuide.classList.remove('locked');
      const text = scanGuide.querySelector('.scan-guide-text');
      if (text) text.textContent = found ? 'Marker terdeteksi — tahan posisi kamera.' : 'Masukkan seluruh marker ke dalam bingkai. Jangan potong border hitam.';
      if (visible && found) scanLockTimer = setTimeout(() => scanGuide.classList.add('locked'), 750);
    }

    const fullPanel = stage.closest('.viewport-card') || stage;
    function syncFullscreenButton() {
      if (!fullscreenBtn) return;
      const active = document.fullscreenElement === fullPanel;
      fullscreenBtn.setAttribute('aria-pressed', String(active));
      fullscreenBtn.innerHTML = `<i data-lucide="${active ? 'minimize' : 'maximize'}"></i><span>${active ? 'Keluar Full' : 'Mode Full'}</span>`;
      if (typeof lucide !== 'undefined') lucide.createIcons();
      requestAnimationFrame(() => { resize(); if (arActiveMode === 'hiro') attachAframeFeed(); });
    }
    async function toggleFullscreen() {
      try {
        if (document.fullscreenElement === fullPanel) await document.exitFullscreen();
        else if (fullPanel.requestFullscreen) await fullPanel.requestFullscreen();
        else throw new Error('Fullscreen tidak didukung');
      } catch (err) {
        if (statusBanner) statusBanner.textContent = 'Layar penuh tidak tersedia. Coba gunakan F11 di browser desktop.';
      }
    }
    document.addEventListener('fullscreenchange', syncFullscreenButton);

    // Build HTML 3D projected labels (used in Fallback 3D)
    const labelEls = {};
    Object.entries(opts.labelNames).forEach(([key, labelText]) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pin-label-3d';
      el.textContent = labelText;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        selectPart(key);
      });
      labelsLayer.appendChild(el);
      labelEls[key] = el;
    });

    function clearHighlight() {
      selectedMeshList.forEach((m) => {
        if (m.material && m.material.emissive && m.userData._origEmissive !== undefined) {
          m.material.emissive.setHex(m.userData._origEmissive);
        }
      });
      selectedMeshList = [];
    }

    function selectPart(partKey) {
      clearHighlight();
      modelData.clickables.forEach((m) => {
        if (m.userData.partKey === partKey && m.material && m.material.emissive) {
          if (m.userData._origEmissive === undefined) {
            m.userData._origEmissive = m.material.emissive.getHex();
          }
          m.material.emissive.setHex(0x10232b);
          selectedMeshList.push(m);
        }
      });

      Object.entries(labelEls).forEach(([k, el]) => {
        el.classList.toggle('selected', k === partKey);
      });
      opts.onSelectPart(partKey);
    }

    canvas.addEventListener('pointerup', (e) => {
      if (arActiveMode !== '3d' || orbit.state.movedDist > 6) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(modelData.clickables, false);
      const hit=hits.find(h=>h.object.userData.partKey!=='chamber') || hits[0];
      if (hit && hit.object.userData.partKey) {
        selectPart(hit.object.userData.partKey);
      }
    });

    // Touch / drag rotation directly on A-Frame AR host when marker is visible
    if (aframeHost) {
      aframeHost.addEventListener('pointerdown', (e) => {
        arInteractiveState.dragging = true;
        arInteractiveState.lastX = e.clientX;
        arInteractiveState.lastY = e.clientY;
      });
      aframeHost.addEventListener('pointermove', (e) => {
        if (!arInteractiveState.dragging) return;
        const dx = e.clientX - arInteractiveState.lastX;
        const dy = e.clientY - arInteractiveState.lastY;
        arInteractiveState.lastX = e.clientX;
        arInteractiveState.lastY = e.clientY;
        arInteractiveState.rotY += dx * 0.012;
        arInteractiveState.rotX = Math.max(-0.9, Math.min(0.9, arInteractiveState.rotX + dy * 0.01));
      });
      window.addEventListener('pointerup', () => {
        arInteractiveState.dragging = false;
      });
    }

    function updateProjectedLabels() {
      if (!showLabels || arActiveMode !== '3d') {
        labelsLayer.style.display = 'none';
        return;
      }
      labelsLayer.style.display = 'block';
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const v = new THREE.Vector3();

      const placed=[];
      Object.entries(labelEls).forEach(([key, el]) => {
        const anchor = modelData.anchors[key];
        if (!anchor) return;
        v.copy(anchor);
        if (modelData.parts && modelData.parts[key]) {
          v.copy(modelData.parts[key].obj.position);
        }
        if(modelData.labelOffsets?.[key]) v.add(modelData.labelOffsets[key]);
        v.add(modelData.group.position);
        v.project(camera);
        if (v.z > 1 || Math.abs(v.x)>1.08 || Math.abs(v.y)>1.08) {
          el.style.display = 'none';
        } else {
          el.style.display = 'block';
          const bw=el.offsetWidth,bh=el.offsetHeight;
          let x=Math.max(bw/2+3,Math.min(w-bw/2-3,(v.x*.5+.5)*w));
          let y=Math.max(bh+4,Math.min(h-42,(-v.y*.5+.5)*h));
          if(opts.viewAngle!==undefined){
            for(let attempt=0;attempt<6;attempt++){
              const hit=placed.find(r=>Math.abs(x-r.x)<(bw+r.w)/2+4 && y-bh<r.y+3 && y>r.y-r.h-3);
              if(!hit)break;
              y=Math.max(bh+4,hit.y-hit.h-5);
            }
          }
          placed.push({x,y,w:bw,h:bh});
          el.style.left = `${x}px`;el.style.top = `${y}px`;
        }
      });
    }

    function animate() {
      requestAnimationFrame(animate);
      if (arActiveMode !== '3d') return;
      orbit.update();
      if (opts.onFrame) opts.onFrame(modelData);
      updateProjectedLabels();
      renderer.render(scene, camera);
    }
    animate();

    let fittedDefault=false;
    function resize() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      if(opts.viewAngle !== undefined && !fittedDefault){
        const r=Math.min(17.8,opts.defaultDist*Math.max(1,1.12/camera.aspect));
        orbit.state.radius=orbit.state.defaultRadius=r; fittedDefault=true; orbit.update();
      }
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', resize);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(stage);

    let arFeedObserver = null;
    let arFeedVideo = null;
    let arFeedResize = null;
    function attachAframeFeed() {
      if (arActiveMode !== 'hiro' || !aframeHost) return;
      const v = arFeedVideo || document.getElementById('arjs-video') || document.querySelector('body > video');
      const arScene = aframeHost.querySelector('a-scene');
      if (!v || !arScene) return;
      if (!arFeedVideo) {
        arFeedVideo = v;
        v.addEventListener('loadedmetadata', attachAframeFeed);
        v.addEventListener('resize', attachAframeFeed);
      }
      if (v.parentNode !== aframeHost) aframeHost.prepend(v);
      if (!v.videoWidth || !v.videoHeight) return;
      const w = aframeHost.clientWidth, h = aframeHost.clientHeight;
      if (!w || !h) return;
      const scale = Math.max(w/v.videoWidth, h/v.videoHeight);
      const rw = Math.round(v.videoWidth*scale), rh = Math.round(v.videoHeight*scale);
      const style = {position:'absolute', width:rw+'px', height:rh+'px', left:(w-rw)/2+'px', top:(h-rh)/2+'px', margin:'0px', maxWidth:'none', maxHeight:'none', transform:'none'};
      Object.assign(v.style,style,{zIndex:'0',objectFit:'fill'});
      Object.assign(arScene.style,{position:'absolute',inset:'0',width:'100%',height:'100%',zIndex:'1',background:'transparent'});
      if (arScene.renderer && arScene.canvas) {
        arScene.renderer.setSize(rw,rh,false);
        Object.assign(arScene.canvas.style,style,{zIndex:'1'});
      }
      document.body.style.marginLeft = ''; document.body.style.marginTop = '';
      document.body.style.width = ''; document.body.style.height = '';
    }
    function cleanupAframeAndCamera() {
      if (arFeedObserver) { arFeedObserver.disconnect(); arFeedObserver = null; }
      if (arFeedResize) { arFeedResize.disconnect(); arFeedResize = null; }
      if (arFeedVideo) {
        arFeedVideo.removeEventListener('loadedmetadata',attachAframeFeed);
        arFeedVideo.removeEventListener('resize',attachAframeFeed);
        arFeedVideo.srcObject?.getTracks().forEach(t=>t.stop());
        arFeedVideo.remove(); arFeedVideo = null;
      }
      if (aframeHost) {
        aframeHost.innerHTML = '';
        aframeHost.classList.add('hidden');
      }
      document.querySelectorAll('body > video, #arjs-video').forEach((v) => {
        if (v.srcObject && v.srcObject.getTracks) {
          v.srcObject.getTracks().forEach((t) => t.stop());
        }
        v.remove();
      });
      document.body.style.marginLeft = '';
      document.body.style.marginTop = '';
      document.body.style.width = '';
      document.body.style.height = '';
    }

    // Stop AR or Fallback 3D and return to Marker Scanner Gate
    function stopAR() {
      cleanupAframeAndCamera();
      canvas.classList.add('hidden');
      labelsLayer.style.display = 'none';
      if (trackingHud) {
        trackingHud.classList.add('hidden');
        trackingHud.classList.remove('found');
      }
      setScanGuideVisible(false, false);
      if (tempHud) tempHud.classList.add('hidden');
      if (gateEl) gateEl.classList.remove('hidden');

      arActiveMode = 'idle';
      if (stopBtn) stopBtn.classList.add('hidden');
      if (modeBadge) modeBadge.innerHTML = opts.badgeIdleHtml;
      if (statusBanner) {
        statusBanner.textContent = 'Klik "Aktifkan Kamera AR" dan pindai Marker ThermoLab agar model 3D muncul.';
      }
    }

    function openFallback3D(customMsg) {
      cleanupAframeAndCamera();
      if (gateEl) gateEl.classList.add('hidden');
      if (trackingHud) trackingHud.classList.add('hidden');
      setScanGuideVisible(false, false);
      if (tempHud) tempHud.classList.remove('hidden');
      grid.visible = true;
      canvas.classList.remove('hidden');
      arActiveMode = '3d';
      if (stopBtn) stopBtn.classList.remove('hidden');
      if (modeBadge) modeBadge.innerHTML = opts.badge3dHtml;
      if (statusBanner) {
        statusBanner.textContent = customMsg || 'Fallback Viewer 3D aktif. Model sudah diperjelas dan dibuat lebih detail. Putar 360°, zoom, atau klik komponen untuk inspeksi.';
      }
      setTimeout(resize, 40);
    }

    async function startHiroAR() {
      cleanupAframeAndCamera();
      canvas.classList.add('hidden');
      labelsLayer.style.display = 'none';

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        openFallback3D('Kamera AR memerlukan koneksi HTTPS atau localhost. Menampilkan Fallback Viewer 3D interaktif.');
        return;
      }

      if (typeof AFRAME === 'undefined') {
        openFallback3D('Library AR.js belum termuat (cek koneksi internet). Menampilkan Fallback Viewer 3D.');
        return;
      }

      const compName = opts.aframeComponentName;
      if (!AFRAME.components[compName]) {
        AFRAME.registerComponent(compName, {
          init: function () {
            const arModel = opts.buildModel();
            arModel.group.scale.setScalar(opts.arScale);
            if(opts.arBaseHeight) arModel.group.position.y=opts.arBaseHeight*opts.arScale;
            this.el.object3D.add(arModel.group);
            this.arModel = arModel;
          },
          tick: function () {
            if (!this.arModel) return;
            if (orbit.state.autoRotate && !arInteractiveState.dragging) {
              arInteractiveState.rotY += 0.015;
            }
            this.arModel.group.rotation.y = arInteractiveState.rotY;
            this.arModel.group.rotation.x = arInteractiveState.rotX;
            this.arModel.group.scale.setScalar(opts.arScale * arInteractiveState.scaleMult);
            if(opts.arBaseHeight) this.arModel.group.position.y=opts.arBaseHeight*opts.arScale*arInteractiveState.scaleMult;
            if (opts.onFrame) opts.onFrame(this.arModel);
          }
        });
      }

      if (gateEl) gateEl.classList.add('hidden');
      if (tempHud) tempHud.classList.add('hidden');
      aframeHost.classList.remove('hidden');
      arActiveMode = 'hiro';
      arInteractiveState.rotX = 0;
      arInteractiveState.rotY = 0;
      arInteractiveState.scaleMult = 1;

      if (stopBtn) stopBtn.classList.remove('hidden');
      if (trackingHud) {
        trackingHud.classList.remove('hidden', 'found');
        if (trackingText) trackingText.textContent = 'Kamera Aktif · Mencari Marker ThermoLab...';
      }
      setScanGuideVisible(true, false);
      if (modeBadge) modeBadge.innerHTML = '<span>●</span> Mode: AR Marker-Based (ThermoLab)';
      if (statusBanner) {
        statusBanner.textContent = 'Kamera aktif! Letakkan barcode / Marker ThermoLab tepat di dalam kotak scan sampai penuh agar AR lebih stabil dan gambar 3D lebih jelas.';
      }

      aframeHost.innerHTML = `
        <a-scene embedded arjs="sourceType: webcam; trackingMethod: best; detectionMode: mono; patternRatio: 0.5; maxDetectionRate: 30; sourceWidth: 1280; sourceHeight: 960; displayWidth: 1280; displayHeight: 960; canvasWidth: 640; canvasHeight: 480; debugUIEnabled: false;" vr-mode-ui="enabled: false" light="defaultLightsEnabled: false" renderer="antialias: true; alpha: true; logarithmicDepthBuffer: true; colorManagement: true; precision: mediump;">
          <a-marker type="pattern" preset="custom" url="thermolab-marker.patt" emitevents="true" smooth="true" smoothCount="8" smoothTolerance="0.01" smoothThreshold="3" id="${opts.markerId}">
            <a-entity ${compName} position="0 ${opts.arBaseHeight ? 0 : 0.1} 0"></a-entity>
          </a-marker>
          <a-entity light="type: hemisphere; color: #ffffff; groundColor: #88939d; intensity: 0.9"></a-entity>
          <a-entity light="type: directional; color: #ffffff; intensity: 0.85" position="3 6 4"></a-entity>
          <a-entity camera></a-entity>
        </a-scene>
      `;

      const arScene = aframeHost.querySelector('a-scene');
      arFeedObserver = new MutationObserver(attachAframeFeed);
      arFeedObserver.observe(document.body,{childList:true});
      if (typeof ResizeObserver !== 'undefined') {
        arFeedResize = new ResizeObserver(attachAframeFeed);
        arFeedResize.observe(aframeHost);
      }
      if (arScene) {
        arScene.addEventListener('renderstart',attachAframeFeed,{once:true});
        arScene.addEventListener('loaded',attachAframeFeed,{once:true});
      }
      attachAframeFeed();
      const onCameraError = () => { if (arActiveMode === 'hiro') openFallback3D('Kamera AR tidak tersedia atau izin ditolak. Gunakan HTTPS/localhost dan izinkan kamera.'); };
      if (arScene) arScene.addEventListener('camera-error', onCameraError, {once:true});
      const markerEl = document.getElementById(opts.markerId);
      if (markerEl) {
        let markerLostTimer = null;
        markerEl.addEventListener('markerFound', () => {
          if (markerLostTimer) {
            clearTimeout(markerLostTimer);
            markerLostTimer = null;
          }
          if (trackingHud) trackingHud.classList.add('found');
          setScanGuideVisible(true, true);
          if (trackingText) trackingText.textContent = 'Marker ThermoLab Terdeteksi — Model 3D Aktif';
          if (tempHud) tempHud.classList.remove('hidden');
          if (statusBanner) {
            statusBanner.textContent = 'Marker ThermoLab terdeteksi. Pertahankan marker tetap penuh di dalam kotak scan agar objek AR stabil, jelas, dan tidak mudah goyang.';
          }
        });
        markerEl.addEventListener('markerLost', () => {
          if (markerLostTimer) clearTimeout(markerLostTimer);
          markerLostTimer = setTimeout(() => {
            if(arActiveMode!=='hiro' || !markerEl.isConnected) return;
            if (trackingHud) trackingHud.classList.remove('found');
            setScanGuideVisible(true, false);
            if (trackingText) trackingText.textContent = 'Marker Hilang · Arahkan Kembali ke Marker ThermoLab';
            if (tempHud) tempHud.classList.add('hidden');
            if (statusBanner) {
              statusBanner.textContent = 'Marker keluar dari pandangan kamera. Kembalikan barcode ke dalam kotak scan dan usahakan posisinya rata dengan kamera.';
            }
          }, 220);
        });
      }
    }

    if (stopBtn) stopBtn.addEventListener('click', stopAR);
    if (fullscreenBtn) fullscreenBtn.addEventListener('click', toggleFullscreen);

    return {
      modelData,
      orbit,
      resize,
      selectPart,
      toggleLabels() {
        showLabels = !showLabels;
        return showLabels;
      },
      zoom(delta) {
        if (arActiveMode === 'hiro') {
          arInteractiveState.scaleMult = Math.max(0.45, Math.min(2.4, arInteractiveState.scaleMult - delta * 0.2));
        } else {
          orbit.zoom(delta);
        }
      },
      resetView() {
        arInteractiveState.rotX = 0;
        arInteractiveState.rotY = 0;
        arInteractiveState.scaleMult = 1;
        orbit.reset();
      },
      openFallback3D,
      startHiroAR,
      stopAR,
      isARActive() {
        return arActiveMode !== 'idle';
      },
      toggleFullscreen,
      syncFullscreenButton
    };
  }

  // ---- INIT AR 1 (DS18B20) ----
  function initAR1Viewer() {
    const partDetails = {
      probeTip: {
        name: 'Ujung Probe Stainless Steel',
        tag: 'Sensing End · Konduksi Termal Cepat',
        desc: 'Bagian ujung tertutup berbahan baja tahan karat 304 yang bersentuhan langsung dengan objek atau cairan. Menghantarkan panas secara cepat menuju chip DS18B20 di dalamnya.'
      },
      probeBody: {
        name: 'Tabung Selongsong Stainless Steel',
        tag: 'Proteksi Mekanis & Tahan Air (IP68)',
        desc: 'Silinder logam berdiameter ~6 mm dan panjang ~50 mm berisi resin epoksi konduktif termal untuk melindungi rangkaian internal dari kelembapan, korosi, dan benturan.'
      },
      sensorIC: {
        name: 'Chip Sensor Digital DS18B20',
        tag: 'IC Semikonduktor 1-Wire · Resolusi 9–12 bit',
        desc: 'Inti sensor buatan Maxim/Analog Devices yang berisi osilator suhu dan ADC 12-bit internal. Mengukur −55°C s.d. +125°C dengan akurasi ±0,5°C serta memiliki alamat ROM unik 64-bit.'
      },
      heatShrink: {
        name: 'Pelindung Heat-Shrink & Jaket Kabel',
        tag: 'Isolasi Sambungan & Strain Relief',
        desc: 'Selongsong penyusut panas yang menyegel sambungan antara tabung logam dan kabel PVC/silikon agar air tidak merembes masuk ke ruang sensor.'
      },
      wireRed: {
        name: 'Kabel Merah — VCC / VDD',
        tag: 'Catu Daya 3,0V – 5,5V DC',
        desc: 'Menyuplai tegangan operasi sensor. Pada proyek dengan ESP32, kabel merah dihubungkan ke pin 3.3V.'
      },
      wireYellow: {
        name: 'Kabel Kuning/Putih — DATA (DQ)',
        tag: 'Jalur Komunikasi 1-Wire → GPIO 4',
        desc: 'Mengirimkan data suhu digital dua arah (half-duplex) ke GPIO 4 ESP32. Wajib diberi resistor pull-up 4,7 kΩ ke jalur VCC 3,3V.'
      },
      wireBlack: {
        name: 'Kabel Hitam — GND',
        tag: 'Referensi Tegangan 0V (Ground)',
        desc: 'Dihubungkan langsung ke pin GND pada mikrokontroler ESP32 dan catu daya.'
      },
      connector: {
        name: 'Konektor Header 3-Pin',
        tag: 'Antarmuka Breadboard / Terminal',
        desc: 'Mempermudah penyambungan kabel sensor ke breadboard atau soket PCB tanpa penyolderan permanen.'
      }
    };

    viewer1 = createStudioViewer({
      canvasId: 'ar1Canvas',
      stageId: 'ar1Stage',
      gateId: 'ar1Gate',
      labelsId: 'ar1LabelsLayer',
      aframeHostId: 'ar1AframeHost',
      modeBadgeId: 'ar1ModeBadge',
      statusId: 'ar1StatusMsg',
      stopBtnId: 'ar1StopAr',
      trackingHudId: 'ar1TrackingHud',
      trackingTextId: 'ar1TrackingText',
      scanGuideId: 'ar1ScanGuide',
      fullscreenBtnId: 'ar1FullscreenBtn',
      markerId: 'ar1Marker',
      badgeIdleHtml: '<span>●</span> Status: Menunggu Pemindaian Marker ThermoLab',
      badge3dHtml: '<span>●</span> Mode: Fallback Viewer 3D Interaktif',
      gridY: -3.25,
      defaultDist: 7.4,
      defaultTarget: new THREE.Vector3(0, -0.2, 0),
      aframeComponentName: 'thermolab-ds18b20',
      arScale: 0.38,
      buildModel: buildDS18B20Model,
      labelNames: {
        probeTip: 'Ujung Probe',
        probeBody: 'Tabung Stainless',
        sensorIC: 'Chip DS18B20',
        heatShrink: 'Heat-Shrink',
        wireRed: 'VCC (Merah)',
        wireYellow: 'DATA (Kuning)',
        wireBlack: 'GND (Hitam)',
        connector: 'Konektor 3-Pin'
      },
      onSelectPart(key) {
        const info = partDetails[key];
        if (!info) return;
        document.getElementById('ar1PartName').textContent = info.name;
        document.getElementById('ar1PartTag').textContent = info.tag;
        document.getElementById('ar1PartDesc').textContent = info.desc;
        document.querySelectorAll('[data-ar1-part]').forEach((b) => {
          b.classList.toggle('active', b.dataset.ar1Part === key);
        });
      }
    });

    if (!viewer1) return;

    const rotBtn = document.getElementById('ar1RotateToggle');
    const lblBtn = document.getElementById('ar1LabelsToggle');
    rotBtn.addEventListener('click', () => {
      viewer1.orbit.state.autoRotate = !viewer1.orbit.state.autoRotate;
      rotBtn.classList.toggle('active', viewer1.orbit.state.autoRotate);
    });
    lblBtn.addEventListener('click', () => {
      const visible = viewer1.toggleLabels();
      lblBtn.classList.toggle('active', visible);
    });
    document.getElementById('ar1ZoomIn').addEventListener('click', () => viewer1.zoom(-0.9));
    document.getElementById('ar1ZoomOut').addEventListener('click', () => viewer1.zoom(0.9));
    document.getElementById('ar1ResetBtn').addEventListener('click', () => viewer1.resetView());
    document.getElementById('ar1StartHiro').addEventListener('click', () => viewer1.startHiroAR());
    document.getElementById('ar1GateStartBtn').addEventListener('click', () => viewer1.startHiroAR());
    document.getElementById('ar1FallbackBtn').addEventListener('click', () => viewer1.openFallback3D());
    document.getElementById('ar1GateFallbackBtn').addEventListener('click', () => viewer1.openFallback3D());
    document.getElementById('ar1GateMarkerBtn').addEventListener('click', () => {
      document.getElementById('hiroModal').classList.remove('hidden');
    });

    document.querySelectorAll('[data-ar1-part]').forEach((btn) => {
      btn.addEventListener('click', () => viewer1.selectPart(btn.dataset.ar1Part));
    });
  }

  // ---- INIT AR 2 (FULL CONTROL SYSTEM) ----
  function initAR2Viewer() {
    const partDetails = {
      breadboard: {name:'Breadboard 30 Kolom',tag:'Papan Prototyping',func:'Menopang ESP32 dan modul relay di luar ruang uji.',principle:'Lubang terminal dan rel daya menghubungkan komponen tanpa solder.',rel:'Model tata letak visual; kabel dan posisi pin bukan panduan wiring lengkap.'},
      chamber: {
        name: 'Ruang / Objek Uji Temperatur',
        tag: 'Plant Sistem Kendali Closed-Loop',
        func: 'Ruang tertutup akrilik yang suhunya dikendalikan agar stabil mendekati setpoint 30°C.',
        principle: 'Menjadi media terjadinya perpindahan panas dari elemen pemanas dan pembuangan panas oleh kipas DC.',
        rel: 'Memuat probe DS18B20 di sisi kiri, elemen pemanas di bawah, dan kipas DC di sisi kanan.'
      },
      esp32: {
        name: 'ESP32 DevKit V1 (Controller)',
        tag: 'Unit Pemroses Logika Hysteresis',
        func: 'Membaca data suhu digital DS18B20, membandingkan dengan batas 28–32°C, dan mengirim sinyal kendali ke driver.',
        principle: 'Mikrokontroler 3,3V Dual-Core mengeksekusi algoritma closed-loop secara berulang tiap detik.',
        rel: 'Menerima input dari DS18B20 (GPIO 4) dan mengirim output sinyal kontrol ke Driver Relay/MOSFET (GPIO 26).'
      },
      ds18b20: {
        name: 'Sensor Suhu DS18B20 (Feedback)',
        tag: 'Transduser Input 1-Wire',
        func: 'Mengukur temperatur aktual di dalam ruang uji sebagai sinyal umpan balik (feedback).',
        principle: 'Mengonversi suhu ruang menjadi data digital 12-bit dengan pull-up resistor 4,7 kΩ.',
        rel: 'Ujung probe berada di dalam ruang uji dan kabel datanya terhubung ke GPIO 4 ESP32.'
      },
      driver: {
        name: 'Modul Driver Relay 5V / MOSFET',
        tag: 'Antarmuka Daya & Isolasi Proteksi',
        func: 'Menghubungkan atau memutus arus daya besar 12V ke kipas dan pemanas berdasarkan sinyal lemah 3,3V ESP32.',
        principle: 'Memanfaatkan optocoupler/relay atau gerbang semikonduktor MOSFET + dioda flyback 1N4007 untuk proteksi Back-EMF.',
        rel: 'Menerima sinyal kontrol dari ESP32 dan menyalurkan daya dari PSU 12V ke Kipas DC / Heater.'
      },
      fan: {
        name: 'Kipas DC 12V (Aktuator Pendingin)',
        tag: 'Konveksi Paksa Pendinginan',
        func: 'Membuang udara panas keluar dari ruang uji ketika suhu melewati batas atas ≥ 32°C.',
        principle: 'Motor brushless DC memutar 7 bilah kipas menghasilkan aliran udara bertekanan.',
        rel: 'Digerakkan oleh Driver Relay/MOSFET dengan suplai daya dari Power Supply 12V (bukan langsung dari GPIO).'
      },
      heater: {
        name: 'Elemen Pemanas (Aktuator Pemanas)',
        tag: 'Pembangkit Energi Termal (Efek Joule)',
        func: 'Menaikkan suhu ruang uji saat terlalu dingin atau sebagai beban uji simulasi panas.',
        principle: 'Arus listrik melewati elemen resistif (P = I²R) mengubah energi listrik menjadi panas.',
        rel: 'Terpasang di dasar ruang uji dan dikendalikan melalui jalur daya terproteksi pada driver.'
      },
      psu: {
        name: 'Power Supply Unit (12V & 5V)',
        tag: 'Catu Daya Terpisah & Common Ground',
        func: 'Menyediakan sumber energi stabil: 5V/3,3V untuk logika ESP32 & sensor, serta 12V untuk kipas & pemanas.',
        principle: 'Pemisahan catu daya mencegah drop tegangan atau gangguan reset pada mikrokontroler saat aktuator menyala.',
        rel: 'Menyuplai Driver dan Aktuator pada tegangan 12V dengan Common Ground ke rangkaian kontrol.'
      }
    };

    const ar2CtrlState = {
      fanOn: true,
      heaterOn: false,
      exploded: false,
      explodeFactor: 0,
      simTemp: 32.4
    };

    viewer2 = createStudioViewer({
      canvasId: 'ar2Canvas',
      stageId: 'ar2Stage',
      gateId: 'ar2Gate',
      labelsId: 'ar2LabelsLayer',
      aframeHostId: 'ar2AframeHost',
      modeBadgeId: 'ar2ModeBadge',
      statusId: 'ar2StatusMsg',
      stopBtnId: 'ar2StopAr',
      trackingHudId: 'ar2TrackingHud',
      trackingTextId: 'ar2TrackingText',
      tempHudId: 'ar2TempHud',
      scanGuideId: 'ar2ScanGuide',
      fullscreenBtnId: 'ar2FullscreenBtn',
      markerId: 'ar2Marker',
      badgeIdleHtml: '<span>●</span> Status: Menunggu Pemindaian Marker ThermoLab',
      badge3dHtml: '<span>●</span> Mode: Fallback Viewer 3D Sistem Utuh',
      gridY: -1.35,
      defaultDist: 13.0,
      defaultTarget: new THREE.Vector3(0, -0.15, 0),
      aframeComponentName: 'thermolab-control-system',
      arScale: 0.22,
      arBaseHeight: 1.36,
      viewAngle: -0.28,
      buildModel: buildControlSystemModel,
      labelNames: {
        chamber: 'Ruang Uji',
        breadboard: 'Breadboard',
        esp32: 'ESP32',
        ds18b20: 'DS18B20',
        driver: 'Driver Relay/MOSFET',
        fan: 'Kipas DC',
        heater: 'Elemen Pemanas',
        psu: 'Power Supply'
      },
      onSelectPart(key) {
        const info = partDetails[key];
        if (!info) return;
        document.getElementById('ar2PartName').textContent = info.name;
        document.getElementById('ar2PartTag').textContent = info.tag;
        document.getElementById('ar2PartFunc').textContent = info.func;
        document.getElementById('ar2PartPrinciple').textContent = info.principle;
        document.getElementById('ar2PartRel').textContent = info.rel;
        document.querySelectorAll('[data-ar2-part]').forEach((b) => {
          b.classList.toggle('active', b.dataset.ar2Part === key);
        });
      },
      onFrame(m) {
        // Animate Fan & Airflow Particles
        if (ar2CtrlState.fanOn && m.fanRotor) {
          m.fanRotor.rotation.x += 0.22;
        }
        if (m.airParticles) {
          m.airParticles.forEach((p) => {
            p.visible = ar2CtrlState.fanOn;
            if (ar2CtrlState.fanOn) {
              p.position.x += 0.045;
              if (p.position.x > 2.2) p.position.x = 0.25;
            }
          });
        }
        // Animate Heater Glow
        if (m.heaterMat) {
          const targetGlow = ar2CtrlState.heaterOn ? 1.55 : 0.0;
          m.heaterMat.emissiveIntensity += (targetGlow - m.heaterMat.emissiveIntensity) * 0.1;
        }
        // Smooth Exploded View
        const targetExp = ar2CtrlState.exploded ? 1 : 0;
        ar2CtrlState.explodeFactor += (targetExp - ar2CtrlState.explodeFactor) * 0.1;
        if (m.parts) {
          Object.values(m.parts).forEach(({ obj, basePos, explodeOffset }) => {
            obj.position.copy(basePos).addScaledVector(explodeOffset, ar2CtrlState.explodeFactor);
          });
          if (m.wireGroup) m.wireGroup.visible = ar2CtrlState.explodeFactor < 0.25;
        }
        // Update subtle temperature drift for realism
        if (ar2CtrlState.fanOn) ar2CtrlState.simTemp = Math.max(27.5, ar2CtrlState.simTemp - 0.015);
        else if (ar2CtrlState.heaterOn) ar2CtrlState.simTemp = Math.min(40.0, ar2CtrlState.simTemp + 0.02);
        else ar2CtrlState.simTemp += (30.5 - ar2CtrlState.simTemp) * 0.005;

        if (m.chamberScreen && (m.lastScreenUpdate === undefined || performance.now()-m.lastScreenUpdate>200)) {
          m.lastScreenUpdate=performance.now();
          const c = m.chamberScreen.image;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.clearRect(0,0,c.width,c.height);
            ctx.fillStyle = '#041220'; ctx.fillRect(0,0,c.width,c.height);
            ctx.fillStyle = '#22c55e'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('SUHU', 22, 38);
            ctx.fillStyle = '#67e8f9'; ctx.font = 'bold 58px sans-serif'; ctx.fillText(ar2CtrlState.simTemp.toFixed(1) + '°C', 98, 92);
            ctx.fillStyle = '#93c5fd'; ctx.font = '24px sans-serif'; ctx.fillText(ar2CtrlState.fanOn ? 'FAN ON' : (ar2CtrlState.heaterOn ? 'HEAT ON' : 'STANDBY'), 120, 126);
            m.chamberScreen.needsUpdate = true;
          }
        }
        const readoutEl = document.getElementById('ar2TempReadout');
        const stateEl = document.getElementById('ar2StateReadout');
        if (readoutEl) readoutEl.textContent = ar2CtrlState.simTemp.toFixed(1) + ' °C';
        if (stateEl) {
          if (ar2CtrlState.fanOn) {
            stateEl.textContent = 'Kipas ON · Pendinginan Aktif';
            stateEl.className = 'hud-state-cooling';
          } else if (ar2CtrlState.heaterOn) {
            stateEl.textContent = 'Pemanas ON · Pemanasan Aktif';
            stateEl.className = 'hud-state-heating';
          } else {
            stateEl.textContent = 'Standby · Zona Hysteresis';
            stateEl.className = 'hud-state-cooling';
          }
        }
      }
    });

    if (!viewer2) return;

    const fanBtn = document.getElementById('ar2FanToggle');
    const heatBtn = document.getElementById('ar2HeaterToggle');
    const expBtn = document.getElementById('ar2ExplodeToggle');
    const lblBtn = document.getElementById('ar2LabelsToggle');
    const rotBtn = document.getElementById('ar2RotateToggle');

    fanBtn.addEventListener('click', () => {
      ar2CtrlState.fanOn = !ar2CtrlState.fanOn;
      fanBtn.classList.toggle('active', ar2CtrlState.fanOn);
      fanBtn.querySelector('span').textContent = ar2CtrlState.fanOn ? 'Kipas: ON' : 'Kipas: OFF';
    });

    heatBtn.addEventListener('click', () => {
      ar2CtrlState.heaterOn = !ar2CtrlState.heaterOn;
      heatBtn.classList.toggle('active', ar2CtrlState.heaterOn);
      heatBtn.querySelector('span').textContent = ar2CtrlState.heaterOn ? 'Pemanas: ON' : 'Pemanas: OFF';
    });

    expBtn.addEventListener('click', () => {
      ar2CtrlState.exploded = !ar2CtrlState.exploded;
      expBtn.classList.toggle('active', ar2CtrlState.exploded);
    });

    lblBtn.addEventListener('click', () => {
      const visible = viewer2.toggleLabels();
      lblBtn.classList.toggle('active', visible);
    });

    rotBtn.addEventListener('click', () => {
      viewer2.orbit.state.autoRotate = !viewer2.orbit.state.autoRotate;
      rotBtn.classList.toggle('active', viewer2.orbit.state.autoRotate);
    });

    document.getElementById('ar2ZoomIn').addEventListener('click', () => viewer2.zoom(-1.0));
    document.getElementById('ar2ZoomOut').addEventListener('click', () => viewer2.zoom(1.0));
    document.getElementById('ar2ResetBtn').addEventListener('click', () => {
      ar2CtrlState.exploded = false;
      expBtn.classList.remove('active');
      viewer2.resetView();
    });

    document.getElementById('ar2StartHiro').addEventListener('click', () => viewer2.startHiroAR());
    document.getElementById('ar2GateStartBtn').addEventListener('click', () => viewer2.startHiroAR());
    document.getElementById('ar2FallbackBtn').addEventListener('click', () => viewer2.openFallback3D());
    document.getElementById('ar2GateFallbackBtn').addEventListener('click', () => viewer2.openFallback3D());
    document.getElementById('ar2GateMarkerBtn').addEventListener('click', () => {
      document.getElementById('hiroModal').classList.remove('hidden');
    });

    document.querySelectorAll('[data-ar2-part]').forEach((btn) => {
      btn.addEventListener('click', () => viewer2.selectPart(btn.dataset.ar2Part));
    });
  }

  // =========================================================================
  // 8. SIMULASI BREADBOARD VIRTUAL (NETLIST UNION-FIND + INTERAKTIF SVG)
  // =========================================================================
  function initBreadboardLab() {
    const svg = document.getElementById('bbWorkbenchSvg');
    if (!svg) return;

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const checkBtn = document.getElementById('bbCheckBtn');
    const startBtn = document.getElementById('bbStartBtn');
    const pauseBtn = document.getElementById('bbPauseBtn');
    const resetSimBtn = document.getElementById('bbResetSimBtn');
    const delSelBtn = document.getElementById('bbDeleteSelectedBtn');
    const autoWireBtn = document.getElementById('bbAutoWireBtn');
    const clearBtn = document.getElementById('bbClearBtn');
    const wireModeBtn = document.getElementById('bbWireModeBtn');
    const saveResultBtn = document.getElementById('bbSaveResultBtn');

    const actionStatus = document.getElementById('bbActionStatus');
    const selInfo = document.getElementById('bbSelectionInfo');
    const diagPanel = document.getElementById('bbDiagPanel');
    const diagTitle = document.getElementById('bbDiagTitle');
    const diagBadge = document.getElementById('bbDiagBadge');
    const diagList = document.getElementById('bbDiagList');

    const tempSlider = document.getElementById('bbTempSlider');
    const tempSliderVal = document.getElementById('bbTempSliderVal');
    const spInput = document.getElementById('bbSpInput');
    const lowInput = document.getElementById('bbLowInput');
    const highInput = document.getElementById('bbHighInput');
    const tempReadout = document.getElementById('bbTempReadout');
    const spReadout = document.getElementById('bbSpReadout');
    const fanReadout = document.getElementById('bbFanReadout');
    const logicMsg = document.getElementById('bbLogicMsg');
    const savedLogEl = document.getElementById('bbSavedLog');

    const COMP_DEFS = {
      breadboard: {
        label: 'Breadboard 30-Kolom',
        w: 500,
        h: 230,
        pins: []
      },
      esp32: {
        label: 'ESP32 DevKit',
        w: 175,
        h: 130,
        pins: [
          { name: '3V3', dx: 162, dy: 28, color: '#ef4444' },
          { name: 'GND', dx: 162, dy: 54, color: '#64748b' },
          { name: 'GPIO4', dx: 162, dy: 80, color: '#facc15' },
          { name: 'GPIO26', dx: 162, dy: 106, color: '#00d9ff' }
        ]
      },
      ds18b20: {
        label: 'Sensor DS18B20',
        w: 72,
        h: 68,
        snapBreadboard: true,
        pins: [
          { name: 'VCC', dx: 21, dy: 62, color: '#ef4444' },
          { name: 'DATA', dx: 36, dy: 62, color: '#facc15' },
          { name: 'GND', dx: 51, dy: 62, color: '#64748b' }
        ]
      },
      resistor: {
        label: 'Resistor 4,7 kΩ',
        w: 66,
        h: 26,
        snapBreadboard: true,
        pins: [
          { name: 'R1', dx: 10, dy: 18, color: '#38bdf8' },
          { name: 'R2', dx: 55, dy: 18, color: '#38bdf8' }
        ]
      },
      mosfet: {
        label: 'MOSFET IRLZ44N',
        w: 72,
        h: 64,
        snapBreadboard: true,
        pins: [
          { name: 'G', dx: 21, dy: 58, color: '#00d9ff' },
          { name: 'D', dx: 36, dy: 58, color: '#a855f7' },
          { name: 'S', dx: 51, dy: 58, color: '#64748b' }
        ]
      },
      fan: {
        label: 'Kipas DC 12V',
        w: 132,
        h: 122,
        pins: [
          { name: '+12V', dx: 12, dy: 38, color: '#ef4444' },
          { name: '-', dx: 12, dy: 82, color: '#a855f7' }
        ]
      },
      psu: {
        label: 'Sumber 12V DC',
        w: 145,
        h: 96,
        pins: [
          { name: '+12V', dx: 133, dy: 32, color: '#ef4444' },
          { name: 'GND', dx: 133, dy: 66, color: '#64748b' }
        ]
      }
    };

    const DEFAULT_POS = {
      breadboard: { x: 245, y: 150 },
      esp32: { x: 35, y: 135 },
      ds18b20: { x: 324, y: 201 },
      resistor: { x: 350, y: 216 },
      mosfet: { x: 519, y: 277 },
      fan: { x: 805, y: 210 },
      psu: { x: 35, y: 345 }
    };

    const state = {
      components: [{ id: 'comp_bb', type: 'breadboard', x: 245, y: 150 }],
      wires: [],
      wireMode: true,
      wireColor: '#ef4444',
      pendingStart: null,
      selected: null,
      circuitValid: false,
      simRunning: false,
      simTimer: null,
      fanAnimId: null,
      fanAngle: 0,
      tick: 0,
      temp: 30.0,
      fanOn: false,
      drag: null
    };

    // Init Chart.js for Breadboard
    const bbCanvas = document.getElementById('bbTempChart');
    if (typeof Chart !== 'undefined' && bbCanvas) {
      bbChartInstance = new Chart(bbCanvas.getContext('2d'), {
        type: 'line',
        data: {
          labels: ['0s'],
          datasets: [
            {
              label: 'Suhu DS18B20 (°C)',
              data: [30],
              borderColor: '#00D9FF',
              backgroundColor: 'rgba(0,217,255,0.14)',
              borderWidth: 2.5,
              fill: true,
              tension: 0.25,
              pointRadius: 2
            },
            {
              label: 'Batas Atas',
              data: [32],
              borderColor: '#EF4444',
              borderDash: [5, 4],
              borderWidth: 1.5,
              pointRadius: 0
            },
            {
              label: 'Batas Bawah',
              data: [28],
              borderColor: '#10B981',
              borderDash: [5, 4],
              borderWidth: 1.5,
              pointRadius: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: {
            x: { ticks: { color: '#94A3B8', maxTicksLimit: 8 }, grid: { color: 'rgba(148,163,184,0.08)' } },
            y: { min: 15, max: 45, ticks: { color: '#94A3B8', callback: (v) => v + '°C' }, grid: { color: 'rgba(148,163,184,0.1)' } }
          },
          plugins: { legend: { labels: { color: '#CBD5E1', boxWidth: 10, font: { size: 10 } } } }
        }
      });
    }

    if (appState.breadboardLog && savedLogEl) {
      const lg = appState.breadboardLog;
      savedLogEl.innerHTML = `<strong>Hasil Tersimpan (${lg.time}):</strong> Rangkaian ${lg.valid ? 'BENAR' : 'BELUM VALID'} · Suhu terakhir ${lg.temp}°C · Kipas ${lg.fanOn ? 'ON' : 'OFF'}`;
    }

    function svgEl(tag, attrs = {}) {
      const el = document.createElementNS(SVG_NS, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
      return el;
    }

    function getBreadboardHoles(bb) {
      if (!bb) return [];
      const holes = [];
      const x0 = bb.x + 32;
      const dx = 15;

      // Top + and - rails (cols 2..27)
      for (let c = 2; c <= 27; c++) {
        holes.push({ key: `BB_TOP_PLUS_${c}`, bus: 'RAIL_TOP_PLUS', x: x0 + (c - 1) * dx, y: bb.y + 18, label: `Rail Atas + (Kol ${c})` });
        holes.push({ key: `BB_TOP_MINUS_${c}`, bus: 'RAIL_TOP_MINUS', x: x0 + (c - 1) * dx, y: bb.y + 33, label: `Rail Atas − (Kol ${c})` });
      }
      // Upper terminal rows a..e (cols 1..30) -> share bus BB_<c>_T
      const topRows = ['a', 'b', 'c', 'd', 'e'];
      for (let c = 1; c <= 30; c++) {
        topRows.forEach((r, idx) => {
          holes.push({
            key: `BB_${c}_${r}`,
            bus: `BB_${c}_T`,
            x: x0 + (c - 1) * dx,
            y: bb.y + 56 + idx * 12,
            label: `Kolom ${c} Baris ${r}`
          });
        });
      }
      // Lower terminal rows f..j (cols 1..30) -> share bus BB_<c>_B
      const botRows = ['f', 'g', 'h', 'i', 'j'];
      for (let c = 1; c <= 30; c++) {
        botRows.forEach((r, idx) => {
          holes.push({
            key: `BB_${c}_${r}`,
            bus: `BB_${c}_B`,
            x: x0 + (c - 1) * dx,
            y: bb.y + 130 + idx * 12,
            label: `Kolom ${c} Baris ${r}`
          });
        });
      }
      // Bottom + and - rails
      for (let c = 2; c <= 27; c++) {
        holes.push({ key: `BB_BOT_PLUS_${c}`, bus: 'RAIL_BOT_PLUS', x: x0 + (c - 1) * dx, y: bb.y + 198, label: `Rail Bawah + (Kol ${c})` });
        holes.push({ key: `BB_BOT_MINUS_${c}`, bus: 'RAIL_BOT_MINUS', x: x0 + (c - 1) * dx, y: bb.y + 213, label: `Rail Bawah − (Kol ${c})` });
      }
      return holes;
    }

    function getNodePoint(nodeKey) {
      const bb = state.components.find((c) => c.type === 'breadboard');
      if (nodeKey.startsWith('BB_')) {
        const holes = getBreadboardHoles(bb);
        const h = holes.find((item) => item.key === nodeKey);
        return h ? { x: h.x, y: h.y, bus: h.bus, label: h.label } : null;
      }
      if (nodeKey.startsWith('PIN:')) {
        const [, type, pinName] = nodeKey.split(':');
        const comp = state.components.find((c) => c.type === type);
        const def = COMP_DEFS[type];
        if (!comp || !def) return null;
        const pin = def.pins.find((p) => p.name === pinName);
        if (!pin) return null;
        return {
          x: comp.x + pin.dx,
          y: comp.y + pin.dy,
          bus: nodeKey,
          label: `${def.label} (${pin.name})`
        };
      }
      return null;
    }

    function svgClientToPoint(evt) {
      const rect = svg.getBoundingClientRect();
      return {
        x: ((evt.clientX - rect.left) / rect.width) * 980,
        y: ((evt.clientY - rect.top) / rect.height) * 540
      };
    }

    function invalidateCircuit(reason) {
      state.circuitValid = false;
      startBtn.disabled = true;
      pauseBtn.disabled = true;
      if (state.simRunning) stopSimLoop();
      diagPanel.classList.remove('diag-ok', 'diag-err');
      diagBadge.className = 'pill pill-off';
      diagBadge.textContent = 'PERLU CEK ULANG';
      diagTitle.innerHTML = 'Status Validasi Rangkaian: Perlu Pemeriksaan';
      diagList.innerHTML = `<li>${reason || 'Rangkaian berubah. Klik tombol <strong>CEK RANGKAIAN</strong> untuk memvalidasi.'}</li>`;
      updateStepChecklist({});
    }

    function renderWorkbench() {
      svg.innerHTML = '';

      // Subtle Workbench Grid
      const bg = svgEl('rect', { x: 0, y: 0, width: 980, height: 540, fill: '#06101e', rx: 12 });
      svg.appendChild(bg);

      const bb = state.components.find((c) => c.type === 'breadboard');
      const holes = getBreadboardHoles(bb);

      // 1. Render Breadboard First (bottom layer)
      if (bb) {
        const g = svgEl('g', {
          class: 'bb-comp-group' + (state.selected?.kind === 'comp' && state.selected.id === bb.id ? ' selected' : ''),
          'data-comp-id': bb.id
        });
        g.appendChild(svgEl('rect', {
          class: 'bb-comp-outline',
          x: bb.x, y: bb.y, width: 500, height: 230, rx: 12,
          fill: '#e2e8f0', stroke: '#94a3b8', 'stroke-width': 2
        }));
        // Power rail colored lines
        g.appendChild(svgEl('line', { x1: bb.x + 26, y1: bb.y + 11, x2: bb.x + 472, y2: bb.y + 11, stroke: '#ef4444', 'stroke-width': 2 }));
        g.appendChild(svgEl('line', { x1: bb.x + 26, y1: bb.y + 40, x2: bb.x + 472, y2: bb.y + 40, stroke: '#2563eb', 'stroke-width': 2 }));
        g.appendChild(svgEl('line', { x1: bb.x + 26, y1: bb.y + 190, x2: bb.x + 472, y2: bb.y + 190, stroke: '#ef4444', 'stroke-width': 2 }));
        g.appendChild(svgEl('line', { x1: bb.x + 26, y1: bb.y + 221, x2: bb.x + 472, y2: bb.y + 221, stroke: '#2563eb', 'stroke-width': 2 }));

        // Center ravine
        g.appendChild(svgEl('rect', { x: bb.x + 14, y: bb.y + 112, width: 472, height: 10, rx: 3, fill: '#cbd5e1' }));

        // Rail +/- symbols & row/col labels
        const labels = [
          ['+', bb.x + 16, bb.y + 21, '#dc2626'],
          ['−', bb.x + 16, bb.y + 36, '#2563eb'],
          ['+', bb.x + 16, bb.y + 201, '#dc2626'],
          ['−', bb.x + 16, bb.y + 216, '#2563eb']
        ];
        labels.forEach(([txt, lx, ly, col]) => {
          const t = svgEl('text', { x: lx, y: ly, fill: col, 'font-size': 11, 'font-weight': 800 });
          t.textContent = txt;
          g.appendChild(t);
        });
        for (let c = 1; c <= 30; c += 5) {
          const colTxt = svgEl('text', { x: bb.x + 32 + (c - 1) * 15, y: bb.y + 49, fill: '#475569', 'font-size': 8.5, 'text-anchor': 'middle', 'font-weight': 700 });
          colTxt.textContent = c;
          g.appendChild(colTxt);
        }
        ['a', 'b', 'c', 'd', 'e'].forEach((r, idx) => {
          const rt = svgEl('text', { x: bb.x + 16, y: bb.y + 59 + idx * 12, fill: '#475569', 'font-size': 8.5, 'font-weight': 700 });
          rt.textContent = r;
          g.appendChild(rt);
        });
        ['f', 'g', 'h', 'i', 'j'].forEach((r, idx) => {
          const rt = svgEl('text', { x: bb.x + 16, y: bb.y + 133 + idx * 12, fill: '#475569', 'font-size': 8.5, 'font-weight': 700 });
          rt.textContent = r;
          g.appendChild(rt);
        });

        // Holes
        holes.forEach((h) => {
          const circle = svgEl('circle', {
            cx: h.x, cy: h.y, r: 3.6,
            fill: '#1e293b',
            class: 'bb-hole' + (state.pendingStart === h.key ? ' wire-start' : ''),
            'data-hole-key': h.key,
            'data-bus': h.bus
          });
          circle.addEventListener('mouseenter', () => {
            svg.querySelectorAll(`.bb-hole[data-bus="${h.bus}"]`).forEach((el) => el.classList.add('net-hover'));
            actionStatus.textContent = `Titik Breadboard: ${h.label} (Jalur terhubung otomatis menyala)`;
          });
          circle.addEventListener('mouseleave', () => {
            svg.querySelectorAll('.bb-hole.net-hover').forEach((el) => el.classList.remove('net-hover'));
          });
          circle.addEventListener('click', (e) => {
            e.stopPropagation();
            handleNodeClick(h.key, h.label);
          });
          g.appendChild(circle);
        });

        enableDragOnGroup(g, bb);
        svg.appendChild(g);
      }

      // 2. Render Other Components
      state.components.filter((c) => c.type !== 'breadboard').forEach((comp) => {
        const def = COMP_DEFS[comp.type];
        const isSel = state.selected?.kind === 'comp' && state.selected.id === comp.id;
        const g = svgEl('g', {
          class: 'bb-comp-group' + (isSel ? ' selected' : ''),
          'data-comp-id': comp.id
        });

        if (comp.type === 'esp32') {
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x, y: comp.y, width: def.w, height: def.h, rx: 10, fill: '#0f2942', stroke: '#00d9ff', 'stroke-width': 1.8 }));
          g.appendChild(svgEl('rect', { x: comp.x + 14, y: comp.y + 26, width: 68, height: 78, rx: 4, fill: '#94a3b8', stroke: '#cbd5e1' }));
          const t1 = svgEl('text', { x: comp.x + 48, y: comp.y + 68, fill: '#0f172a', 'font-size': 10, 'font-weight': 800, 'text-anchor': 'middle' });
          t1.textContent = 'ESP32';
          g.appendChild(t1);
          const led = svgEl('circle', { id: 'bbEspLed', cx: comp.x + 102, cy: comp.y + 106, r: 5, fill: state.fanOn && state.simRunning ? '#10b981' : '#334155' });
          g.appendChild(led);
        } else if (comp.type === 'ds18b20') {
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x + 14, y: comp.y + 4, width: 44, height: 34, rx: 8, fill: '#1e293b', stroke: '#38bdf8', 'stroke-width': 1.5 }));
          const t = svgEl('text', { x: comp.x + 36, y: comp.y + 24, fill: '#e2e8f0', 'font-size': 8.5, 'font-weight': 700, 'text-anchor': 'middle' });
          t.textContent = 'DS18B20';
          g.appendChild(t);
          def.pins.forEach((p) => {
            g.appendChild(svgEl('line', { x1: comp.x + p.dx, y1: comp.y + 38, x2: comp.x + p.dx, y2: comp.y + p.dy, stroke: '#cbd5e1', 'stroke-width': 2 }));
          });
        } else if (comp.type === 'resistor') {
          g.appendChild(svgEl('line', { x1: comp.x + 10, y1: comp.y + 18, x2: comp.x + 55, y2: comp.y + 18, stroke: '#cbd5e1', 'stroke-width': 2 }));
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x + 17, y: comp.y + 7, width: 31, height: 14, rx: 4, fill: '#d97706', stroke: '#fde68a', 'stroke-width': 1.2 }));
          const t = svgEl('text', { x: comp.x + 32, y: comp.y + 4, fill: '#7dd3fc', 'font-size': 8.5, 'font-weight': 700, 'text-anchor': 'middle' });
          t.textContent = '4,7 kΩ';
          g.appendChild(t);
        } else if (comp.type === 'mosfet') {
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x + 12, y: comp.y + 4, width: 48, height: 34, rx: 5, fill: '#312e81', stroke: '#a855f7', 'stroke-width': 1.5 }));
          g.appendChild(svgEl('rect', { x: comp.x + 20, y: comp.y - 4, width: 32, height: 10, rx: 2, fill: '#94a3b8' }));
          const t = svgEl('text', { x: comp.x + 36, y: comp.y + 24, fill: '#f3e8ff', 'font-size': 8.5, 'font-weight': 700, 'text-anchor': 'middle' });
          t.textContent = 'MOSFET';
          g.appendChild(t);
          def.pins.forEach((p) => {
            g.appendChild(svgEl('line', { x1: comp.x + p.dx, y1: comp.y + 38, x2: comp.x + p.dx, y2: comp.y + p.dy, stroke: '#cbd5e1', 'stroke-width': 2 }));
          });
        } else if (comp.type === 'fan') {
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x, y: comp.y, width: def.w, height: def.h, rx: 14, fill: '#0f2744', stroke: state.fanOn && state.simRunning ? '#10b981' : '#38bdf8', 'stroke-width': 2 }));
          const cx = comp.x + 74;
          const cy = comp.y + 61;
          g.appendChild(svgEl('circle', { cx, cy, r: 42, fill: '#071528', stroke: '#1e3a5f', 'stroke-width': 2 }));
          const rotor = svgEl('g', { id: 'bbFanRotor', transform: `rotate(${state.fanAngle} ${cx} ${cy})` });
          for (let i = 0; i < 4; i++) {
            rotor.appendChild(svgEl('rect', {
              x: cx - 5, y: cy - 34, width: 10, height: 28, rx: 4,
              fill: state.fanOn && state.simRunning ? '#00d9ff' : '#64748b',
              transform: `rotate(${i * 90} ${cx} ${cy})`
            }));
          }
          rotor.appendChild(svgEl('circle', { cx, cy, r: 9, fill: '#e2e8f0' }));
          g.appendChild(rotor);
          const ft = svgEl('text', { x: cx, y: comp.y + 114, fill: '#cbd5e1', 'font-size': 9, 'font-weight': 700, 'text-anchor': 'middle' });
          ft.textContent = 'KIPAS DC 12V';
          g.appendChild(ft);
        } else if (comp.type === 'psu') {
          g.appendChild(svgEl('rect', { class: 'bb-comp-outline', x: comp.x, y: comp.y, width: def.w, height: def.h, rx: 10, fill: '#1e293b', stroke: '#f59e0b', 'stroke-width': 1.8 }));
          const pt = svgEl('text', { x: comp.x + 58, y: comp.y + 44, fill: '#fcd34d', 'font-size': 11, 'font-weight': 800, 'text-anchor': 'middle' });
          pt.textContent = 'PSU 12V DC';
          const ps = svgEl('text', { x: comp.x + 58, y: comp.y + 62, fill: '#94a3b8', 'font-size': 9, 'text-anchor': 'middle' });
          ps.textContent = 'Daya Aktuator';
          g.appendChild(pt);
          g.appendChild(ps);
        }

        // Render Labeled Pins
        def.pins.forEach((p) => {
          const px = comp.x + p.dx;
          const py = comp.y + p.dy;
          const nodeKey = `PIN:${comp.type}:${p.name}`;

          // Label offset
          let lx = px - 10;
          let ly = py + 3;
          let anchor = 'end';
          if (comp.type === 'fan') { lx = px + 10; anchor = 'start'; }
          if (def.snapBreadboard) { lx = px; ly = py + 12; anchor = 'middle'; }

          const lbl = svgEl('text', { x: lx, y: ly, fill: '#f1f5f9', 'font-size': 8.5, 'font-weight': 700, 'text-anchor': anchor });
          lbl.textContent = p.name;
          g.appendChild(lbl);

          const dot = svgEl('circle', {
            cx: px, cy: py, r: 5.5,
            fill: p.color,
            stroke: '#07111f',
            'stroke-width': 1.5,
            class: 'bb-pin-dot' + (state.pendingStart === nodeKey ? ' wire-start' : ''),
            'data-pin-key': nodeKey
          });
          dot.addEventListener('click', (e) => {
            e.stopPropagation();
            handleNodeClick(nodeKey, `${def.label} (${p.name})`);
          });
          g.appendChild(dot);
        });

        enableDragOnGroup(g, comp);
        svg.appendChild(g);
      });

      // 3. Render Jumper Wires (top layer)
      state.wires.forEach((w) => {
        const p1 = getNodePoint(w.fromKey);
        const p2 = getNodePoint(w.toKey);
        if (!p1 || !p2) return;
        const midX = (p1.x + p2.x) / 2;
        const arch = Math.min(48, Math.max(18, Math.abs(p1.x - p2.x) * 0.18));
        const ctrlY = Math.min(p1.y, p2.y) - arch;
        const d = `M ${p1.x} ${p1.y} Q ${midX} ${ctrlY} ${p2.x} ${p2.y}`;

        const path = svgEl('path', {
          d,
          stroke: w.color,
          class: 'bb-wire-path' + (state.selected?.kind === 'wire' && state.selected.id === w.id ? ' selected' : ''),
          'data-wire-id': w.id
        });
        path.addEventListener('click', (e) => {
          e.stopPropagation();
          state.selected = { kind: 'wire', id: w.id };
          selInfo.textContent = `Terpilih: Kabel (${p1.label} ↔ ${p2.label})`;
          renderWorkbench();
        });
        svg.appendChild(path);
      });

      // Preview wire while connecting
      if (state.pendingStart) {
        const p1 = getNodePoint(state.pendingStart);
        if (p1) {
          svg.appendChild(svgEl('path', {
            id: 'bbPreviewWire',
            d: `M ${p1.x} ${p1.y} L ${p1.x} ${p1.y}`,
            stroke: state.wireColor,
            'stroke-width': 2.5,
            'stroke-dasharray': '5 4',
            fill: 'none',
            'pointer-events': 'none'
          }));
        }
      }
    }

    function enableDragOnGroup(g, comp) {
      g.addEventListener('pointerdown', (e) => {
        if (e.target.classList.contains('bb-hole') || e.target.classList.contains('bb-pin-dot')) return;
        e.stopPropagation();
        const pt = svgClientToPoint(e);
        state.selected = { kind: 'comp', id: comp.id };
        selInfo.textContent = `Terpilih: ${COMP_DEFS[comp.type].label}`;
        state.drag = {
          comp,
          offsetX: pt.x - comp.x,
          offsetY: pt.y - comp.y,
          moved: false
        };
        renderWorkbench();
      });
    }

    svg.addEventListener('pointermove', (e) => {
      const pt = svgClientToPoint(e);
      if (state.drag) {
        state.drag.moved = true;
        const def = COMP_DEFS[state.drag.comp.type];
        state.drag.comp.x = Math.max(8, Math.min(970 - def.w, pt.x - state.drag.offsetX));
        state.drag.comp.y = Math.max(8, Math.min(530 - def.h, pt.y - state.drag.offsetY));
        renderWorkbench();
        return;
      }
      const prev = document.getElementById('bbPreviewWire');
      if (prev && state.pendingStart) {
        const p1 = getNodePoint(state.pendingStart);
        if (p1) prev.setAttribute('d', `M ${p1.x} ${p1.y} L ${pt.x} ${pt.y}`);
      }
    });

    window.addEventListener('pointerup', () => {
      if (!state.drag) return;
      const { comp, moved } = state.drag;
      state.drag = null;
      if (moved) {
        // Snap breadboard-mountable parts to nearest breadboard hole if nearby
        const def = COMP_DEFS[comp.type];
        const bb = state.components.find((c) => c.type === 'breadboard');
        if (def.snapBreadboard && bb) {
          const holes = getBreadboardHoles(bb).filter((h) => !h.bus.startsWith('RAIL_'));
          const p0 = def.pins[0];
          const px = comp.x + p0.dx;
          const py = comp.y + p0.dy;
          let best = null;
          let bestD = 22;
          holes.forEach((h) => {
            const d = Math.hypot(h.x - px, h.y - py);
            if (d < bestD) { bestD = d; best = h; }
          });
          if (best) {
            comp.x = best.x - p0.dx;
            comp.y = best.y - p0.dy;
            actionStatus.textContent = `${def.label} terpasang rapi di breadboard (${best.label}).`;
          }
        }
        invalidateCircuit('Posisi komponen diubah. Klik CEK RANGKAIAN untuk memvalidasi.');
        renderWorkbench();
      }
    });

    svg.addEventListener('click', () => {
      if (state.pendingStart) {
        state.pendingStart = null;
        actionStatus.textContent = 'Pemasangan kabel dibatalkan.';
      } else {
        state.selected = null;
        selInfo.textContent = 'Terpilih: Tidak ada';
      }
      renderWorkbench();
    });

    function handleNodeClick(nodeKey, label) {
      if (!state.wireMode) return;
      if (!state.pendingStart) {
        state.pendingStart = nodeKey;
        actionStatus.textContent = `Titik awal kabel: ${label}. Klik pin atau lubang tujuan...`;
        renderWorkbench();
      } else if (state.pendingStart === nodeKey) {
        state.pendingStart = null;
        actionStatus.textContent = 'Kabel dibatalkan (titik awal & akhir sama).';
        renderWorkbench();
      } else {
        state.wires.push({
          id: 'w_' + Date.now() + '_' + Math.random().toString(16).slice(2, 6),
          fromKey: state.pendingStart,
          toKey: nodeKey,
          color: state.wireColor
        });
        state.pendingStart = null;
        actionStatus.textContent = `Kabel jumper terpasang ke ${label}.`;
        invalidateCircuit('Kabel baru ditambahkan. Klik CEK RANGKAIAN untuk memvalidasi.');
        renderWorkbench();
      }
    }

    // Palette Add Components
    document.querySelectorAll('#bbPalette .bb-part-btn[data-add-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.addPart;
        const exists = state.components.find((c) => c.type === type);
        if (exists) {
          state.selected = { kind: 'comp', id: exists.id };
          selInfo.textContent = `Terpilih: ${COMP_DEFS[type].label}`;
          actionStatus.textContent = `${COMP_DEFS[type].label} sudah berada di meja kerja — seret untuk memindahkannya.`;
          renderWorkbench();
          return;
        }
        const pos = DEFAULT_POS[type] || { x: 400, y: 200 };
        const id = 'comp_' + type + '_' + Date.now();
        state.components.push({ id, type, x: pos.x, y: pos.y });
        state.selected = { kind: 'comp', id };
        actionStatus.textContent = `${COMP_DEFS[type].label} diletakkan di area kerja.`;
        invalidateCircuit();
        renderWorkbench();
      });
    });

    // Wire Colors & Mode
    document.querySelectorAll('#bbWireColors .wire-swatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        document.querySelectorAll('#bbWireColors .wire-swatch').forEach((s) => s.classList.remove('active'));
        sw.classList.add('active');
        state.wireColor = sw.dataset.color;
      });
    });

    wireModeBtn.addEventListener('click', () => {
      state.wireMode = !state.wireMode;
      state.pendingStart = null;
      wireModeBtn.querySelector('span').textContent = state.wireMode ? 'Mode Pasang Kabel: AKTIF' : 'Mode Pasang Kabel: NONAKTIF';
      renderWorkbench();
    });

    function deleteSelected() {
      if (!state.selected) return;
      if (state.selected.kind === 'wire') {
        state.wires = state.wires.filter((w) => w.id !== state.selected.id);
        actionStatus.textContent = 'Kabel jumper dihapus.';
      } else if (state.selected.kind === 'comp') {
        const comp = state.components.find((c) => c.id === state.selected.id);
        if (comp) {
          const prefix = `PIN:${comp.type}:`;
          state.wires = state.wires.filter((w) => !w.fromKey.startsWith(prefix) && !w.toKey.startsWith(prefix));
          state.components = state.components.filter((c) => c.id !== comp.id);
          actionStatus.textContent = `${COMP_DEFS[comp.type].label} beserta kabel terkait telah dihapus.`;
        }
      }
      state.selected = null;
      selInfo.textContent = 'Terpilih: Tidak ada';
      invalidateCircuit();
      renderWorkbench();
    }

    delSelBtn.addEventListener('click', deleteSelected);
    window.addEventListener('keydown', (e) => {
      const bbPage = document.getElementById('breadboard');
      if (!bbPage || !bbPage.classList.contains('active')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
        deleteSelected();
      }
      if (e.key === 'Escape') {
        state.pendingStart = null;
        renderWorkbench();
      }
    });

    clearBtn.addEventListener('click', () => {
      state.components = [{ id: 'comp_bb', type: 'breadboard', x: 245, y: 150 }];
      state.wires = [];
      state.selected = null;
      state.pendingStart = null;
      actionStatus.textContent = 'Meja kerja dibersihkan (hanya Breadboard tersisa).';
      invalidateCircuit();
      renderWorkbench();
    });

    // Auto-build valid example circuit for learning verification
    autoWireBtn.addEventListener('click', () => {
      state.components = Object.entries(DEFAULT_POS).map(([type, pos]) => ({
        id: 'comp_' + type,
        type,
        x: pos.x,
        y: pos.y
      }));
      // Note: DEFAULT_POS snaps DS18B20 to cols 5-7 (x:324 -> pins at 345,360,375), resistor R1 at 360(col6) & R2 at 405(col9), mosfet at cols 18-20
      // Let's align DEFAULT_POS exact to breadboard columns so snap & wires match visually & electrically!
      const bb = state.components.find((c) => c.type === 'breadboard');
      const colX = (c) => bb.x + 32 + (c - 1) * 15;
      const rowY = (r) => {
        const top = ['a', 'b', 'c', 'd', 'e'];
        const bot = ['f', 'g', 'h', 'i', 'j'];
        if (top.includes(r)) return bb.y + 56 + top.indexOf(r) * 12;
        return bb.y + 130 + bot.indexOf(r) * 12;
      };
      const ds = state.components.find((c) => c.type === 'ds18b20');
      ds.x = colX(5) - 21; ds.y = rowY('e') - 62; // pins at col 5(VCC), 6(DATA), 7(GND)
      const res = state.components.find((c) => c.type === 'resistor');
      res.x = colX(6) - 10; res.y = rowY('b') - 18; // R1 at col 6 (DATA!), R2 at col 9
      const mos = state.components.find((c) => c.type === 'mosfet');
      mos.x = colX(18) - 21; mos.y = rowY('f') - 58; // G=col 18, D=col 19, S=col 20

      state.wires = [
        // 3.3V Rail on Top +
        { id: 'aw1', fromKey: 'PIN:esp32:3V3', toKey: 'BB_TOP_PLUS_2', color: '#ef4444' },
        { id: 'aw2', fromKey: 'BB_TOP_PLUS_5', toKey: 'BB_5_a', color: '#ef4444' },   // DS18B20 VCC (col 5)
        { id: 'aw3', fromKey: 'BB_TOP_PLUS_9', toKey: 'BB_9_a', color: '#ef4444' },   // Resistor R2 (col 9) to 3.3V
        // DATA DS18B20 (col 6) -> ESP32 GPIO4
        { id: 'aw4', fromKey: 'PIN:esp32:GPIO4', toKey: 'BB_6_a', color: '#facc15' },
        // GND Rail on Top -
        { id: 'aw5', fromKey: 'PIN:esp32:GND', toKey: 'BB_TOP_MINUS_2', color: '#64748b' },
        { id: 'aw6', fromKey: 'BB_TOP_MINUS_7', toKey: 'BB_7_a', color: '#64748b' },  // DS18B20 GND (col 7)
        // Common Ground: PSU GND -> Bottom - rail -> Top - rail & MOSFET Source (col 20)
        { id: 'aw7', fromKey: 'PIN:psu:GND', toKey: 'BB_BOT_MINUS_2', color: '#64748b' },
        { id: 'aw8', fromKey: 'BB_BOT_MINUS_3', toKey: 'BB_TOP_MINUS_3', color: '#64748b' },
        { id: 'aw9', fromKey: 'BB_BOT_MINUS_20', toKey: 'BB_20_j', color: '#64748b' }, // MOSFET Source (col 20)
        // ESP32 GPIO26 -> MOSFET Gate (col 18)
        { id: 'aw10', fromKey: 'PIN:esp32:GPIO26', toKey: 'BB_18_j', color: '#00d9ff' },
        // PSU +12V -> Kipas +12V
        { id: 'aw11', fromKey: 'PIN:psu:+12V', toKey: 'PIN:fan:+12V', color: '#ef4444' },
        // MOSFET Drain (col 19) -> Kipas -
        { id: 'aw12', fromKey: 'BB_19_j', toKey: 'PIN:fan:-', color: '#a855f7' }
      ];
      state.selected = null;
      actionStatus.textContent = 'Contoh rangkaian standar berhasil disusun! Klik CEK RANGKAIAN untuk memverifikasi.';
      renderWorkbench();
      validateCircuit();
    });

    // ---- UNION-FIND ELECTRICAL NETLIST VALIDATOR ----
    function buildElectricalNetlist() {
      const parent = {};
      const find = (x) => {
        if (!(x in parent)) parent[x] = x;
        if (parent[x] !== x) parent[x] = find(parent[x]);
        return parent[x];
      };
      const union = (a, b) => {
        const ra = find(a);
        const rb = find(b);
        if (ra !== rb) parent[ra] = rb;
      };

      const bb = state.components.find((c) => c.type === 'breadboard');
      const holes = getBreadboardHoles(bb);
      holes.forEach((h) => union(h.key, h.bus));

      // Bind snapped component pins to breadboard holes within 9px
      state.components.forEach((comp) => {
        const def = COMP_DEFS[comp.type];
        if (!def) return;
        def.pins.forEach((p) => {
          const pinKey = `PIN:${comp.type}:${p.name}`;
          find(pinKey);
          if (def.snapBreadboard && bb) {
            const px = comp.x + p.dx;
            const py = comp.y + p.dy;
            holes.forEach((h) => {
              if (Math.hypot(h.x - px, h.y - py) <= 9) {
                union(pinKey, h.bus);
              }
            });
          }
        });
      });

      // Union all jumper wires
      state.wires.forEach((w) => {
        union(w.fromKey, w.toKey);
      });

      const sameNet = (a, b) => find(a) === find(b);
      return { find, sameNet };
    }

    function updateStepChecklist(flags) {
      document.querySelectorAll('#bbGuideSteps li[data-step]').forEach((li) => {
        li.classList.toggle('step-ok', Boolean(flags[li.dataset.step]));
      });
    }

    function validateCircuit() {
      const required = ['breadboard', 'esp32', 'ds18b20', 'resistor', 'mosfet', 'fan', 'psu'];
      const missing = required.filter((t) => !state.components.some((c) => c.type === t));
      const errors = [];
      const flags = { placed: missing.length === 0, ds18b20: false, pullup: false, cground: false, driver: false, checked: false };

      if (missing.length > 0) {
        errors.push(`Komponen belum lengkap di area kerja: ${missing.map((m) => COMP_DEFS[m].label).join(', ')}. Tambahkan dari Panel Komponen.`);
      }

      if (missing.length === 0) {
        const { sameNet } = buildElectricalNetlist();

        // Short-circuit & K3 checks
        if (sameNet('PIN:esp32:3V3', 'PIN:esp32:GND')) {
          errors.push('BAHAYA SHORT CIRCUIT: Pin 3V3 ESP32 terhubung langsung ke GND! Periksa kembali kabel dan posisi pin di breadboard.');
        }
        if (sameNet('PIN:psu:+12V', 'PIN:psu:GND')) {
          errors.push('BAHAYA SHORT CIRCUIT: Terminal +12V Sumber Tegangan terhubung langsung ke GND!');
        }
        if (sameNet('PIN:psu:+12V', 'PIN:esp32:3V3') || sameNet('PIN:psu:+12V', 'PIN:esp32:GPIO4') || sameNet('PIN:psu:+12V', 'PIN:esp32:GPIO26')) {
          errors.push('BAHAYA OVER-VOLTAGE K3: Jalur +12V tidak boleh terhubung ke pin 3V3 atau GPIO ESP32 (maks 3,3V)!');
        }
        if (sameNet('PIN:resistor:R1', 'PIN:resistor:R2')) {
          errors.push('Resistor 4,7 kΩ mengalami hubung singkat karena kedua kakinya berada pada jalur kolom breadboard yang sama.');
        }

        // DS18B20 checks
        const dsVcc = sameNet('PIN:ds18b20:VCC', 'PIN:esp32:3V3');
        const dsGnd = sameNet('PIN:ds18b20:GND', 'PIN:esp32:GND');
        const dsData = sameNet('PIN:ds18b20:DATA', 'PIN:esp32:GPIO4');
        if (!dsVcc) errors.push('Koneksi DS18B20 VCC salah/putus: Hubungkan pin VCC DS18B20 ke pin 3V3 ESP32.');
        if (!dsGnd) errors.push('Koneksi DS18B20 GND salah/putus: Hubungkan pin GND DS18B20 ke pin GND ESP32.');
        if (!dsData) errors.push('Koneksi DS18B20 DATA salah/putus: Hubungkan pin DATA DS18B20 ke pin GPIO4 ESP32.');
        flags.ds18b20 = dsVcc && dsGnd && dsData;

        // Pull-up 4.7k check
        const pullupOk =
          (sameNet('PIN:resistor:R1', 'PIN:esp32:GPIO4') && sameNet('PIN:resistor:R2', 'PIN:esp32:3V3')) ||
          (sameNet('PIN:resistor:R2', 'PIN:esp32:GPIO4') && sameNet('PIN:resistor:R1', 'PIN:esp32:3V3'));
        if (!pullupOk) {
          errors.push('Resistor Pull-Up 4,7 kΩ belum benar: Pastikan satu kaki resistor terhubung ke jalur DATA (GPIO4) dan kaki lainnya ke 3V3.');
        }
        flags.pullup = pullupOk;

        // Common Ground check
        const commonGnd = sameNet('PIN:psu:GND', 'PIN:esp32:GND');
        if (!commonGnd) {
          errors.push('Common Ground belum terhubung: Sambungkan GND Sumber Tegangan 12V ke GND ESP32 agar sinyal Gate MOSFET memiliki referensi yang sama.');
        }
        flags.cground = commonGnd;

        // Direct GPIO Fan prohibition + MOSFET driver check
        if (sameNet('PIN:fan:+12V', 'PIN:esp32:GPIO26') || sameNet('PIN:fan:-', 'PIN:esp32:GPIO26')) {
          errors.push('KESALAHAN K3 & DESAIN: Dilarang menghubungkan Kipas DC langsung ke pin GPIO26 ESP32! Gunakan Driver MOSFET (G→GPIO26, D→Kipas −, S→GND).');
        }
        const mosGate = sameNet('PIN:mosfet:G', 'PIN:esp32:GPIO26');
        const mosSrc = sameNet('PIN:mosfet:S', 'PIN:esp32:GND');
        const fanPos = sameNet('PIN:fan:+12V', 'PIN:psu:+12V');
        const fanNeg = sameNet('PIN:fan:-', 'PIN:mosfet:D');
        if (!mosGate) errors.push('Driver MOSFET Gate (G) belum terhubung ke GPIO26 ESP32.');
        if (!mosSrc) errors.push('Driver MOSFET Source (S) belum terhubung ke jalur GND.');
        if (!fanPos) errors.push('Terminal +12V Kipas DC belum terhubung ke terminal +12V Sumber Tegangan.');
        if (!fanNeg) errors.push('Terminal (−) Kipas DC belum terhubung ke Drain (D) MOSFET.');
        flags.driver = mosGate && mosSrc && fanPos && fanNeg;
      }

      if (errors.length === 0) {
        flags.checked = true;
        state.circuitValid = true;
        startBtn.disabled = false;
        pauseBtn.disabled = false;
        diagPanel.classList.remove('diag-err');
        diagPanel.classList.add('diag-ok');
        diagBadge.className = 'pill pill-on';
        diagBadge.textContent = 'RANGKAIAN BENAR';
        diagTitle.innerHTML = 'Validasi Sukses: Rangkaian Terhubung Benar &amp; Aman (K3 Terpenuhi)';
        diagList.innerHTML = '<li>Sensor DS18B20 + Pull-Up 4,7 kΩ terhubung ke 3V3, GND, dan GPIO4.</li><li>Common Ground aktif; Driver MOSFET mengendalikan Kipas DC 12V secara aman. Klik <strong>START</strong> untuk menjalankan simulasi!</li>';
        logicMsg.textContent = 'Rangkaian valid! Tekan START untuk menjalankan simulasi sensor & kipas.';
      } else {
        state.circuitValid = false;
        startBtn.disabled = true;
        pauseBtn.disabled = true;
        if (state.simRunning) stopSimLoop();
        diagPanel.classList.remove('diag-ok');
        diagPanel.classList.add('diag-err');
        diagBadge.className = 'pill pill-off';
        diagBadge.textContent = `${errors.length} KESALAHAN`;
        diagTitle.innerHTML = 'Ditemukan Kesalahan Koneksi — Periksa Petunjuk Perbaikan:';
        diagList.innerHTML = errors.map((err) => `<li>${err}</li>`).join('');
      }
      updateStepChecklist(flags);
      return state.circuitValid;
    }

    checkBtn.addEventListener('click', validateCircuit);

    // ---- LIVE BREADBOARD SIMULATION ----
    function evaluateHysteresis() {
      const sp = parseFloat(spInput.value) || 30;
      let low = parseFloat(lowInput.value) || 28;
      let high = parseFloat(highInput.value) || 32;
      if (low >= high) {
        high = low + 1;
        highInput.value = high;
      }

      if (state.temp >= high) {
        state.fanOn = true;
        logicMsg.textContent = `Suhu (${state.temp.toFixed(1)}°C) ≥ Batas Atas (${high}°C) → GPIO26 HIGH → MOSFET ON → Kipas DC BERPUTAR`;
      } else if (state.temp <= low) {
        state.fanOn = false;
        logicMsg.textContent = `Suhu (${state.temp.toFixed(1)}°C) ≤ Batas Bawah (${low}°C) → GPIO26 LOW → MOSFET OFF → Kipas DC MATI`;
      } else {
        logicMsg.textContent = `Zona Hysteresis (${low}–${high}°C) → Status Kipas dipertahankan (${state.fanOn ? 'ON' : 'OFF'})`;
      }

      tempReadout.textContent = state.temp.toFixed(1) + ' °C';
      spReadout.textContent = sp.toFixed(1) + ' °C';
      fanReadout.textContent = state.fanOn ? 'ON (AKTIF)' : 'OFF';
      fanReadout.className = state.fanOn ? 'state-on' : 'state-off';

      const ledEl = document.getElementById('bbEspLed');
      if (ledEl) ledEl.setAttribute('fill', state.fanOn && state.simRunning ? '#10b981' : '#334155');
    }

    function animateFanSvg() {
      if (!state.simRunning) return;
      if (state.fanOn) {
        state.fanAngle = (state.fanAngle + 16) % 360;
        const rotor = document.getElementById('bbFanRotor');
        if (rotor) {
          const fanComp = state.components.find((c) => c.type === 'fan');
          if (fanComp) {
            rotor.setAttribute('transform', `rotate(${state.fanAngle} ${fanComp.x + 74} ${fanComp.y + 61})`);
          }
        }
      }
      state.fanAnimId = requestAnimationFrame(animateFanSvg);
    }

    function stepBreadboardSim() {
      state.tick++;
      const targetSlider = parseFloat(tempSlider.value);
      // Slight cooling pull when fan is ON while respecting slider input
      if (state.fanOn) {
        state.temp += (targetSlider - 2.5 - state.temp) * 0.12;
      } else {
        state.temp += (targetSlider - state.temp) * 0.2;
      }
      evaluateHysteresis();

      if (bbChartInstance) {
        const ds = bbChartInstance.data;
        ds.labels.push(state.tick + 's');
        ds.datasets[0].data.push(Number(state.temp.toFixed(2)));
        ds.datasets[1].data.push(parseFloat(highInput.value) || 32);
        ds.datasets[2].data.push(parseFloat(lowInput.value) || 28);
        if (ds.labels.length > 35) {
          ds.labels.shift();
          ds.datasets.forEach((d) => d.data.shift());
        }
        bbChartInstance.update();
      }
    }

    function stopSimLoop() {
      state.simRunning = false;
      clearInterval(state.simTimer);
      cancelAnimationFrame(state.fanAnimId);
      renderWorkbench();
    }

    startBtn.addEventListener('click', () => {
      if (!state.circuitValid || state.simRunning) return;
      state.simRunning = true;
      evaluateHysteresis();
      renderWorkbench();
      state.simTimer = setInterval(stepBreadboardSim, 700);
      animateFanSvg();
    });

    pauseBtn.addEventListener('click', () => {
      stopSimLoop();
      logicMsg.textContent = 'Simulasi dijeda. Tekan START untuk melanjutkan.';
    });

    resetSimBtn.addEventListener('click', () => {
      stopSimLoop();
      state.tick = 0;
      state.temp = 30.0;
      state.fanOn = false;
      tempSlider.value = 30;
      tempSliderVal.textContent = '30.0 °C';
      spInput.value = 30;
      lowInput.value = 28;
      highInput.value = 32;
      if (bbChartInstance) {
        const ds = bbChartInstance.data;
        ds.labels = ['0s'];
        ds.datasets[0].data = [30];
        ds.datasets[1].data = [32];
        ds.datasets[2].data = [28];
        bbChartInstance.update();
      }
      evaluateHysteresis();
      logicMsg.textContent = state.circuitValid ? 'Simulasi direset. Tekan START untuk memulai ulang.' : 'Validasi rangkaian terlebih dahulu dengan tombol CEK RANGKAIAN.';
    });

    tempSlider.addEventListener('input', () => {
      const val = parseFloat(tempSlider.value);
      tempSliderVal.textContent = val.toFixed(1) + ' °C';
      state.temp = val;
      if (state.circuitValid) evaluateHysteresis();
    });

    [spInput, lowInput, highInput].forEach((inp) => {
      inp.addEventListener('change', () => {
        if (state.circuitValid) evaluateHysteresis();
      });
    });

    saveResultBtn.addEventListener('click', () => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      appState.breadboardLog = {
        time: timeStr,
        valid: state.circuitValid,
        temp: state.temp.toFixed(1),
        fanOn: state.fanOn
      };
      if (state.circuitValid) {
        appState.progress.breadboard = true;
      }
      saveState();
      syncProgressUI();
      if (savedLogEl) {
        savedLogEl.innerHTML = `<strong>Hasil Tersimpan (${timeStr}):</strong> Rangkaian ${state.circuitValid ? 'BENAR' : 'BELUM VALID'} · Suhu ${state.temp.toFixed(1)}°C · Kipas ${state.fanOn ? 'ON' : 'OFF'}`;
      }
      actionStatus.textContent = 'Hasil & progres praktikum breadboard berhasil disimpan ke browser!';
    });

    renderWorkbench();
  }

  // =========================================================================
  // 9. BOOTSTRAP APPLICATION
  // =========================================================================
  document.addEventListener('DOMContentLoaded', () => {
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
    initNavigation();
    initProgressTracker();
    initCopyButtons();
    initProjectTabs();
    initBlockDiagram();
    initHiroModal();
    renderPracticeQuiz('practiceQuiz1', practiceQuestions1);
    renderPracticeQuiz('practiceQuiz2', practiceQuestions2);
    initEvaluationQuiz();
    initTemperatureSimulation();
    initBreadboardLab();
    document.getElementById("bbLegacyLab")?.addEventListener("toggle", e => { if (e.target.open && bbChartInstance) setTimeout(() => bbChartInstance.resize(), 80); });
  });
})();
