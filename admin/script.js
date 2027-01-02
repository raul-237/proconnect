document.addEventListener("DOMContentLoaded", () => {
  gsap.registerPlugin(Draggable);

  // DOM Elements
  const body = document.body;
  const cordBead = document.getElementById("cordBead");
  const cordHit = document.getElementById("cordHit");
  const elasticCord = document.getElementById("elasticCord");
  const shadeAssembly = document.getElementById("shadeAssembly");
  const soundToggle = document.getElementById("soundToggle");
  const soundOnIcon = soundToggle.querySelector(".sound-on");
  const soundOffIcon = soundToggle.querySelector(".sound-off");

  // Form Elements
  const loginCard = document.getElementById("loginCard");
  const tabSignIn = document.getElementById("tabSignIn");
  const tabRegister = document.getElementById("tabRegister");
  const authTabs = document.querySelector(".auth-tabs");
  const cardTitle = document.querySelector(".card-title");
  const cardSubtitle = document.querySelector(".card-subtitle");
  const submitBtn = document.getElementById("submitBtn");
  const btnText = submitBtn.querySelector(".btn-text");
  const btnSpinner = document.getElementById("btnSpinner");
  const eyeToggle = document.getElementById("eyeToggle");
  const passField = document.getElementById("passField");
  const eyeShow = eyeToggle.querySelector(".eye-show");
  const eyeHide = eyeToggle.querySelector(".eye-hide");
  const successOverlay = document.getElementById("successOverlay");

  // State
  let isOn = false;
  let isSoundEnabled = true;
  let activeTab = "signin";
  let isSimulatingPull = false;

  // Elastic String Geometry
  const ANCHOR_X = 245;
  const ANCHOR_Y = 212;
  const REST_X = 245;
  const REST_Y = 300;
  const MAX_STRETCH = 120;
  const TRIGGER_PULL = 32;

  gsap.set(cordBead, { x: REST_X, y: REST_Y });

  let twangAmp = 0;
  let twangStartTime = 0;

  function renderElasticString(curX, curY) {
    let twangOffset = 0;
    if (twangAmp > 0.05) {
      const elapsed = performance.now() - twangStartTime;
      twangOffset = Math.sin(elapsed * 0.05) * twangAmp;
    }

    const midX = (ANCHOR_X + curX) / 2 + twangOffset;
    const midY = (ANCHOR_Y + curY) / 2;

    // Dynamic rubber cord thinning as it stretches
    const stretchRatio = Math.max(1, (curY - ANCHOR_Y) / (REST_Y - ANCHOR_Y));
    const strokeWidth = Math.max(1.6, 2.6 / Math.sqrt(stretchRatio));

    elasticCord.setAttribute("d", `M ${ANCHOR_X} ${ANCHOR_Y} Q ${midX} ${midY} ${curX} ${curY}`);
    elasticCord.setAttribute("stroke-width", strokeWidth.toFixed(2));
  }

  // Web Audio Synthesizer
  let audioCtx = null;

  function initAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playElasticPluckSound(pullDist, turningOn) {
    if (!isSoundEnabled) return;
    try {
      initAudio();
      if (!audioCtx) return;

      const now = audioCtx.currentTime;

      // Pluck tone
      const osc = audioCtx.createOscillator();
      const oscGain = audioCtx.createGain();
      osc.type = "triangle";

      const startFreq = 480 + Math.min(260, pullDist * 3);
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);

      oscGain.gain.setValueAtTime(0.4, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      osc.connect(oscGain);
      oscGain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.15);

      // Switch snap
      if (pullDist >= TRIGGER_PULL) {
        const snap = audioCtx.createOscillator();
        const snapGain = audioCtx.createGain();
        snap.type = "sine";
        snap.frequency.setValueAtTime(turningOn ? 1800 : 1500, now + 0.02);
        snap.frequency.exponentialRampToValueAtTime(320, now + 0.06);

        snapGain.gain.setValueAtTime(0.35, now + 0.02);
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

        snap.connect(snapGain);
        snapGain.connect(audioCtx.destination);
        snap.start(now + 0.02);
        snap.stop(now + 0.07);

        // Power hum
        if (turningOn) {
          const hum = audioCtx.createOscillator();
          const humGain = audioCtx.createGain();
          hum.type = "sine";
          hum.frequency.setValueAtTime(120, now + 0.05);
          humGain.gain.setValueAtTime(0.001, now);
          humGain.gain.linearRampToValueAtTime(0.06, now + 0.08);
          humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

          hum.connect(humGain);
          humGain.connect(audioCtx.destination);
          hum.start(now + 0.05);
          hum.stop(now + 0.38);
        }
      }
    } catch (e) {
      console.warn("AudioContext error:", e);
    }
  }

  // Sound Toggle
  soundToggle.addEventListener("click", () => {
    isSoundEnabled = !isSoundEnabled;
    soundOnIcon.classList.toggle("hidden", !isSoundEnabled);
    soundOffIcon.classList.toggle("hidden", isSoundEnabled);
    if (isSoundEnabled) initAudio();
  });

  function playColorSwitchSound() {
    if (!isSoundEnabled) return;
    try {
      initAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.05);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch (e) { }
  }

  // Color Palette Switcher
  const colorDots = document.querySelectorAll(".color-dot-btn");
  let currentColor = "amber";

  colorDots.forEach((btn) => {
    btn.addEventListener("click", () => {
      const selectedColor = btn.getAttribute("data-color");
      if (selectedColor === currentColor) return;

      colorDots.forEach((d) => d.classList.remove("active"));
      btn.classList.add("active");

      currentColor = selectedColor;
      body.setAttribute("data-color", currentColor);
      activeParticleTheme = particleThemes[currentColor] || particleThemes.amber;

      playColorSwitchSound();

      if (isOn) {
        gsap.fromTo(".svg-light-beam, .ambient-glow",
          { opacity: 0.65 },
          {
            opacity: 1,
            duration: 0.45,
            ease: "power1.out",
            onComplete: () => {
              gsap.set([".svg-light-beam", ".ambient-glow"], { clearProps: "opacity,visibility" });
            }
          }
        );
      }
    });
  });

  // Elastic Cord Draggable Interaction
  Draggable.create(cordBead, {
    type: "x,y",
    bounds: {
      minY: REST_Y,
      maxY: REST_Y + MAX_STRETCH,
      minX: REST_X - 45,
      maxX: REST_X + 45,
    },
    cursor: "grab",
    activeCursor: "grabbing",
    onPress() {
      initAudio();
      twangAmp = 0;
    },
    onDrag() {
      renderElasticString(this.x, this.y);

      // Shade tilts slightly under tension
      const pullDist = this.y - REST_Y;
      const shadeTilt = (pullDist / MAX_STRETCH) * 1.8;
      gsap.set(shadeAssembly, {
        rotation: shadeTilt,
        transformOrigin: "215px 175px"
      });
    },
    onRelease() {
      handleElasticRelease(this.x, this.y);
    }
  });

  function handleElasticRelease(curX, curY) {
    const pullDist = curY - REST_Y;
    const isTriggered = pullDist >= TRIGGER_PULL;

    if (isTriggered) {
      toggleLamp();
    }

    playElasticPluckSound(pullDist, isOn);

    // Bead rebound snap
    gsap.to(cordBead, {
      x: REST_X,
      y: REST_Y,
      duration: 1.15,
      ease: "elastic.out(2.2, 0.16)",
      onUpdate: () => {
        const bx = gsap.getProperty(cordBead, "x");
        const by = gsap.getProperty(cordBead, "y");
        renderElasticString(bx, by);
      }
    });

    // String twang vibration
    twangAmp = (curX - REST_X) * 0.4 + (pullDist * 0.3);
    twangStartTime = performance.now();
    gsap.to({ val: twangAmp }, {
      val: 0,
      duration: 0.9,
      ease: "power2.out",
      onUpdate: function () {
        twangAmp = this.targets()[0].val;
      }
    });

    // Shade bounce back
    gsap.to(shadeAssembly, {
      rotation: 0,
      duration: 0.7,
      ease: "back.out(2.2)",
      transformOrigin: "215px 175px"
    });
  }

  cordHit.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!isSimulatingPull && !event.repeat) performSimulatedPull();
    }
  });

  // Pull cord click trigger
  cordHit.addEventListener("click", () => {
    if (isSimulatingPull) return;
    performSimulatedPull();
  });

  function performSimulatedPull() {
    isSimulatingPull = true;
    initAudio();

    gsap.to(cordBead, {
      y: REST_Y + 50,
      duration: 0.22,
      ease: "power2.in",
      onUpdate: () => {
        const by = gsap.getProperty(cordBead, "y");
        renderElasticString(REST_X, by);
      },
      onComplete: () => {
        handleElasticRelease(REST_X, REST_Y + 50);
        setTimeout(() => {
          isSimulatingPull = false;
        }, 500);
      }
    });

    gsap.to(shadeAssembly, {
      rotation: 1.8,
      duration: 0.22,
      ease: "power2.in",
      transformOrigin: "230px 188px"
    });
  }

  // Lamp State Controller
  function toggleLamp() {
    setLampState(!isOn);
  }

  function setLampState(targetState) {
    isOn = targetState;
    cordHit.setAttribute("aria-checked", String(isOn));
    body.setAttribute("data-on", isOn ? "true" : "false");

    gsap.killTweensOf([
      ".bulb-glow-core",
      ".bulb-filament",
      ".svg-light-beam",
      ".ambient-glow",
      ".shade-reflector-on",
      loginCard,
      "#loginCard *"
    ]);

    gsap.set([".svg-light-beam", ".ambient-glow", ".shade-reflector-on"], { clearProps: "opacity,visibility" });

    const filament = document.querySelector(".bulb-filament");
    const bulbGlow = document.querySelector(".bulb-glow-core");

    if (isOn) {
      // Lamp ON
      gsap.timeline()
        .to(filament, { stroke: "#fff", duration: 0.05 })
        .to(bulbGlow, { opacity: 0.95, duration: 0.1, ease: "power2.out" });

      gsap.fromTo(loginCard,
        { y: 24, scale: 0.96, opacity: 0 },
        { y: 0, scale: 1, opacity: 1, duration: 0.5, ease: "power2.out" }
      );

      gsap.fromTo(
        ".card-header, .auth-tabs, .form-group, .options-row, .submit-btn, .auth-divider, .social-row",
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, stagger: 0.04, ease: "power2.out", delay: 0.08 }
      );
    } else {
      // Lamp OFF
      gsap.set(bulbGlow, { opacity: 0, clearProps: "opacity" });
      gsap.set(filament, { stroke: "#555", filter: "none", clearProps: "all" });

      gsap.to(loginCard, {
        y: 16,
        opacity: 0,
        scale: 0.96,
        duration: 0.22,
        ease: "power2.in",
        onComplete: () => {
          gsap.set(loginCard, { clearProps: "all" });
        }
      });

      gsap.set(loginCard, { rotateX: 0, rotateY: 0 });
    }
  }

  // Canvas Dust Particles
  const canvas = document.getElementById("dustCanvas");
  const ctx = canvas.getContext("2d");
  let width, height;
  let particles = [];
  const PARTICLE_COUNT = 60;

  const particleThemes = {
    amber: { fill: "255, 205, 120", glow: "255, 185, 80" },
    cyan: { fill: "140, 245, 255", glow: "0, 240, 255" },
    rose: { fill: "255, 160, 200", glow: "255, 51, 133" },
    mint: { fill: "160, 255, 200", glow: "0, 230, 118" },
    moonlight: { fill: "220, 235, 255", glow: "200, 220, 255" }
  };
  let activeParticleTheme = particleThemes.amber;

  function resizeCanvas() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  class Particle {
    constructor() {
      this.reset();
    }
    reset() {
      this.x = Math.random() * width;
      this.y = Math.random() * height;
      this.radius = Math.random() * 2 + 0.6;
      this.vx = (Math.random() - 0.4) * 0.35;
      this.vy = -Math.random() * 0.4 - 0.15;
      this.alpha = Math.random() * 0.6 + 0.2;
      this.pulseSpeed = Math.random() * 0.03 + 0.01;
      this.pulse = Math.random() * Math.PI;
    }
    update() {
      this.x += this.vx;
      this.y += this.vy;
      this.pulse += this.pulseSpeed;
      if (this.y < 0) this.y = height;
      if (this.x < 0) this.x = width;
      if (this.x > width) this.x = 0;
    }
    draw() {
      const currentAlpha = (Math.sin(this.pulse) * 0.3 + 0.7) * this.alpha;
      const factor = isOn ? 1 : 0.08;
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${activeParticleTheme.fill}, ${currentAlpha * factor})`;
      if (isOn) {
        ctx.shadowBlur = 7;
        ctx.shadowColor = `rgba(${activeParticleTheme.glow}, 0.5)`;
      }
      ctx.fill();
      ctx.restore();
    }
  }

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push(new Particle());
  }

  function renderParticles() {
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < particles.length; i++) {
      particles[i].update();
      particles[i].draw();
    }
    requestAnimationFrame(renderParticles);
  }
  renderParticles();

  // Form Tabs & Controls
  const form = document.getElementById("authForm");
  const email = document.getElementById("userField");
  const name = document.getElementById("fullName");
  const confirm = document.getElementById("confirmPass");
  const message = document.getElementById("feedback");
  const forgot = document.getElementById("forgotLink");
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#reset=")) location.reload();
  });
  let resetToken = new URLSearchParams(location.hash.slice(1)).get("reset");
  let busy = false;

  async function api(action, body) {
    const response = await fetch('/api/auth/' + action, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    } : {});
    const result = await response.json().catch(() => null);
    if (!result || typeof result !== 'object') {
      throw new Error('Le service de connexion ne répond pas correctement (HTTP ' + response.status + '). Réessayez plus tard.');
    }
    if (!response.ok) throw new Error(result.message || 'Service de connexion indisponible.');
    return result;
  }

  function switchTab(tab) {
    if (busy) return;
    activeTab = tab;
    const register = tab === 'register';
    const reset = tab === 'reset';
    const recovery = tab === 'forgot';
    const copy = {
      login: ['Bienvenue', 'Connectez-vous à votre espace PROCONNECT', 'Connexion'],
      register: ['Inscription', 'Créez votre compte PROCONNECT', 'Créer mon compte'],
      forgot: ['Mot de passe oublié ?', 'Indiquez l’adresse e-mail de votre compte.', 'Envoyer le lien'],
      reset: ['Nouveau mot de passe', 'Choisissez au moins 12 caractères.', 'Enregistrer']
    };
    [cardTitle.textContent, cardSubtitle.textContent, btnText.textContent] = copy[tab];
    message.textContent = '';
    authTabs.dataset.active = register ? 'register' : 'signin';
    tabSignIn.classList.toggle('active', !register);
    tabRegister.classList.toggle('active', register);
    forgot.hidden = tab !== 'login';
    document.querySelector('.options-row').hidden = tab !== 'login';
    for (const [field, visible] of [[name, register], [email, !reset], [passField, !recovery], [confirm, register || reset]]) {
      field.disabled = !visible;
      field.closest('.form-group').hidden = !visible;
    }
    passField.value = confirm.value = '';
    passField.type = 'password';
    eyeShow.classList.remove('hidden');
    eyeHide.classList.add('hidden');
    passField.autocomplete = tab === 'login' ? 'current-password' : 'new-password';
    passField.placeholder = tab === 'login' ? 'Votre mot de passe' : '12 caractères minimum';
    gsap.fromTo(".card-title, .card-subtitle", {opacity: 0.6, y: -4}, {opacity: 1, y: 0, duration: 0.3});
  }

  function redirectUser(user) {
    location.replace(user.role === 'ADMIN' ? '/dashboard' : '/products');
  }

  async function connected(user) {
    if (!isOn) setLampState(true);
    form.reset();
    form.inert = authTabs.inert = true;
    successOverlay.querySelector('h3').textContent =
      activeTab === 'register' ? 'Inscription réussie' : 'Connexion réussie';
    successOverlay.querySelector('p').textContent = 'Bienvenue, ' + user.name;
    successOverlay.classList.remove('hidden');
    const animations = successOverlay.getAnimations({ subtree: true });
    await Promise.allSettled(animations.map(animation => animation.finished));
    redirectUser(user);
  }

  tabSignIn.onclick = () => switchTab('login');
  tabRegister.onclick = () => switchTab('register');
  forgot.onclick = event => { event.preventDefault(); switchTab('forgot'); };
  eyeToggle.onclick = () => {
    const reveal = passField.type === 'password';
    passField.type = reveal ? 'text' : 'password';
    eyeShow.classList.toggle('hidden', reveal);
    eyeHide.classList.toggle('hidden', !reveal);
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (!confirm.disabled && passField.value !== confirm.value) {
      message.textContent = 'Les mots de passe ne correspondent pas.';
      return;
    }
    const body = {};
    if (!email.disabled) body.email = email.value;
    if (!passField.disabled) body.password = passField.value;
    if (activeTab === 'register') body.name = name.value;
    if (activeTab === 'reset') body.token = resetToken;
    if (activeTab === 'login') body.remember = document.getElementById('rememberMe').checked;
    message.textContent = '';
    busy = submitBtn.disabled = true;
    btnText.parentElement.classList.add('hidden');
    btnSpinner.classList.remove('hidden');
    try {
      const result = await api(activeTab, body);
      if (result.user) await connected(result.user);
      else {
        if (activeTab === 'reset') {
          resetToken = null;
          busy = false;
          switchTab('login');
        }
        message.textContent = result.message;
      }
    } catch (error) {
      message.textContent = error instanceof TypeError ? 'Serveur inaccessible.' : error.message;
    } finally {
      busy = submitBtn.disabled = false;
      btnText.parentElement.classList.remove('hidden');
      btnSpinner.classList.add('hidden');
    }
  };
  if (resetToken) {
    history.replaceState(null, '', location.pathname);
    switchTab('reset');
    setLampState(true);
  } else {
    switchTab('login');
    api('session').then(({user}) => {
      if (user && !busy) redirectUser(user);
    }).catch(() => { message.textContent = 'Serveur inaccessible.'; });
  }

  // 3D Tilt on Mouse Move
  const card = document.getElementById("loginCard");
  const formStage = document.querySelector(".form-stage");

  formStage.addEventListener("mousemove", (e) => {
    if (!isOn) return;
    const rect = formStage.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;

    gsap.to(card, {
      rotateX: -(y / rect.height) * 9,
      rotateY: (x / rect.width) * 9,
      duration: 0.5,
      ease: "power1.out",
      transformPerspective: 900
    });
  });

  formStage.addEventListener("mouseleave", () => {
    gsap.to(card, {
      rotateX: 0,
      rotateY: 0,
      duration: 0.7,
      ease: "power2.out"
    });
  });

  // Render initial string
  renderElasticString(REST_X, REST_Y);
});