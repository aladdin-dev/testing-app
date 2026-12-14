<script lang="ts">
  import Logo from '../lib/components/Logo.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import { theme } from '../lib/theme.svelte';
</script>

<div class="page landing">
  <header class="landing-header">
    <div class="container landing-nav">
      <Logo />
      <nav class="landing-links">
        <button
          class="btn btn-ghost btn-sm btn-icon"
          type="button"
          aria-label={theme.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          title={theme.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          onclick={() => theme.toggle()}
        >
          <Icon name={theme.theme === 'dark' ? 'sun' : 'moon'} size={16} />
        </button>
        <a class="btn btn-ghost btn-sm" href="#/demo">
          <Icon name="sparkles" size={15} />
          <span class="nav-label">Демо-режим</span>
        </a>
        <a class="btn btn-secondary btn-sm" href="#/admin">
          <Icon name="settings" size={15} />
          <span class="nav-label">Панель учителя</span>
        </a>
      </nav>
    </div>
  </header>

  <main class="landing-main container">
    <section class="hero">
      <div class="hero-copy reveal">
        <span class="chip chip-primary hero-badge">
          <Icon name="sparkles" size={14} />
          Svelte 5 · WebRTC · без сервера
        </span>

        <h1>
          Тестируйте класс
          <span class="text-gradient">без сервера и регистрации</span>
        </h1>

        <p class="hero-lead">
          Конструктор тестов, комната с кодом и live-журнал учеников. Тест передаётся напрямую
          с устройства учителя на устройства учеников — база данных не нужна.
        </p>

        <div class="hero-actions">
          <a class="btn btn-primary btn-lg" href="#/admin/new">
            <Icon name="plus" size={19} />
            Создать тест
          </a>
          <a class="btn btn-secondary btn-lg" href="#/join">
            <Icon name="arrow-right" size={18} />
            Присоединиться к тесту
          </a>
        </div>

        <p class="hero-note">
          <Icon name="shield" size={15} />
          Тесты, ответы и оценки остаются на вашем устройстве
        </p>

        <div class="hero-stats">
          <div>
            <b>0</b>
            <span>серверов и БД</span>
          </div>
          <div>
            <b>5 сек</b>
            <span>порог по умолчанию</span>
          </div>
          <div>
            <b>5</b>
            <span>балльная оценка</span>
          </div>
        </div>
      </div>

      <div class="hero-visual reveal reveal-2" aria-hidden="true">
        <div class="mock-window">
          <div class="mock-bar">
            <span class="mock-dots"><i></i><i></i><i></i></span>
            <span class="mock-pill">Вопрос 3 из 8</span>
            <span class="mock-timer"><Icon name="timer" size={13} /> 12:40</span>
          </div>
          <div class="mock-content">
            <div class="mock-question">
              Каким прибором регулируют силу тока в электрической цепи?
            </div>
            <div class="mock-options">
              <span class="mock-option"><i class="mock-radio"></i>Амперметром</span>
              <span class="mock-option selected"><i class="mock-radio"></i>Реостатом<span class="mock-check"><Icon name="check" size={11} /></span></span>
              <span class="mock-option"><i class="mock-radio"></i>Вольтметром</span>
            </div>
            <div class="mock-footer">
              <div class="mock-progress"><i></i></div>
              <span>3 / 8</span>
            </div>
          </div>
        </div>

        <div class="mock-palette">
          {#each [1, 2, 3, 4, 5, 6, 7, 8] as n (n)}
            <span class="mock-tile" class:answered={n < 3} class:active={n === 3}>{n}</span>
          {/each}
        </div>

        <div class="float-card float-grade">
          <span class="float-icon success"><Icon name="check-circle" size={20} /></span>
          <div>
            <b>Оценка 5</b>
            <span>92% верных ответов</span>
          </div>
        </div>
      </div>
    </section>

    <section class="steps reveal reveal-2">
      <div class="step">
        <span class="step-num">01</span>
        <h3>Соберите тест</h3>
        <p>Вопросы, варианты, правильные ответы и таймер. Сохранение — в браузере.</p>
      </div>
      <div class="step">
        <span class="step-num">02</span>
        <h3>Поделитесь кодом</h3>
        <p>Ученики вводят код комнаты или открывают ссылку — и сразу попадают в тест.</p>
      </div>
      <div class="step">
        <span class="step-num">03</span>
        <h3>Следите и получайте оценки</h3>
        <p>В журнале видно, кто проходит тест, кто закончил, и какая оценка получилась.</p>
      </div>
    </section>

    <section class="features">
      <article class="feature">
        <span class="feature-icon teal"><Icon name="wifi" size={20} /></span>
        <h3>Прямая P2P-связь</h3>
        <p>WebRTC DataChannel через PeerJS. Работает в классе и удалённо, без бэкенда.</p>
      </article>
      <article class="feature">
        <span class="feature-icon primary"><Icon name="shuffle" size={20} /></span>
        <h3>Свои варианты каждому</h3>
        <p>Порядок вопросов и ответов перемешивается индивидуально для каждого ученика.</p>
      </article>
      <article class="feature">
        <span class="feature-icon amber"><Icon name="shield" size={20} /></span>
        <h3>Контроль списывания</h3>
        <p>Запрет копирования, контроль уходов на стороне учителя: настраиваемый порог времени и максимум два выхода.</p>
      </article>
      <article class="feature">
        <span class="feature-icon success"><Icon name="chart" size={20} /></span>
        <h3>Оценка и разбор</h3>
        <p>Процент, оценка по 5-балльной шкале и подробная таблица ответов с подсветкой.</p>
      </article>
    </section>

    <section class="demo-cta">
      <div>
        <span class="chip chip-teal"><Icon name="sparkles" size={14} /> Демонстрация</span>
        <h2>Посмотрите тест глазами ученика</h2>
        <p>Готовый тест по физике, 9 вопросов. результат никуда не передаётся.</p>
      </div>
      <a class="btn btn-primary btn-lg" href="#/demo">
        <Icon name="play" size={18} />
        Открыть демо
      </a>
    </section>
  </main>

  <footer class="landing-footer">
    <div class="container footer-inner">
      <span>© 2026 Тест-класс · Svelte 5 · P2P</span>
      <div class="footer-links">
        <a href="#/demo">Демо</a>
        <a href="#/join">Ученику</a>
        <a href="#/admin">Учителю</a>
        <a href="https://github.com/aladdin-dev/testing-app" target="_blank" rel="noreferrer">GitHub ↗</a>
      </div>
    </div>
  </footer>
</div>

<style>
  .landing-header {
    padding: 1.1rem 0;
  }

  .landing-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .landing-links {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .landing-main {
    padding-bottom: 3rem;
  }

  /* -------------------------------- герой ------------------------------- */

  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
    gap: 2.5rem;
    align-items: center;
    padding: 2.4rem 0 3.6rem;
  }

  .hero-badge {
    background: linear-gradient(100deg, #eef0ff, #e7f8f5);
    color: var(--primary-ink);
  }

  .hero h1 {
    margin-top: 1.1rem;
    font-size: clamp(2.2rem, 5vw, 3.7rem);
    line-height: 1.04;
    letter-spacing: -0.045em;
    font-weight: 830;
  }

  .hero-lead {
    margin-top: 1.1rem;
    max-width: 34rem;
    font-size: clamp(1rem, 1.4vw, 1.12rem);
    line-height: 1.6;
    color: var(--ink-2);
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.7rem;
    margin-top: 1.7rem;
  }

  .hero-note {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 1rem;
    font-size: 0.8rem;
    color: var(--muted);
  }

  .hero-stats {
    display: flex;
    gap: 1.6rem;
    margin-top: 1.9rem;
    padding-top: 1.3rem;
    border-top: 1px solid var(--line);
  }

  .hero-stats div {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
  }

  .hero-stats b {
    font-size: 1.15rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .hero-stats span {
    font-size: 0.72rem;
    color: var(--muted);
    font-weight: 600;
  }

  /* ------------------------------- макет -------------------------------- */

  .hero-visual {
    position: relative;
    min-height: 24rem;
    display: flex;
    justify-content: center;
    align-items: center;
  }

  .hero-visual::before {
    content: '';
    position: absolute;
    inset: 8% 6%;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(99 102 241 / 0.22), transparent 62%);
    filter: blur(20px);
  }

  .mock-window {
    position: relative;
    width: min(100%, 24rem);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 18px;
    box-shadow: var(--shadow-3);
    transform: rotate(-2.2deg);
    overflow: hidden;
  }

  .mock-bar {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 0.75rem;
    border-bottom: 1px solid var(--line);
    background: var(--surface-2);
  }

  .mock-dots {
    display: flex;
    gap: 0.25rem;
  }

  .mock-dots i {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: #e2e8f0;
  }

  .mock-dots i:first-child {
    background: #fca5a5;
  }

  .mock-dots i:nth-child(2) {
    background: #fcd34d;
  }

  .mock-dots i:nth-child(3) {
    background: #86efac;
  }

  .mock-pill {
    font-size: 0.6rem;
    font-weight: 700;
    color: var(--muted);
    background: var(--surface);
    border: 1px solid var(--line);
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
  }

  .mock-timer {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.66rem;
    font-weight: 700;
    color: var(--ink-2);
    font-family: var(--font-mono);
  }

  .mock-content {
    padding: 1rem;
  }

  .mock-question {
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: -0.01em;
    margin-bottom: 0.75rem;
  }

  .mock-options {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .mock-option {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.55rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 0.74rem;
    color: var(--ink-2);
    background: var(--surface-2);
  }

  .mock-option.selected {
    border-color: #a5b4fc;
    background: var(--primary-soft);
    color: var(--primary-ink);
    font-weight: 650;
  }

  .mock-radio {
    width: 0.8rem;
    height: 0.8rem;
    border-radius: 50%;
    border: 1.5px solid #c3cad8;
    flex: none;
    background: #fff;
  }

  .mock-option.selected .mock-radio {
    border-color: var(--primary);
    background: radial-gradient(circle, var(--primary) 45%, #fff 48%);
  }

  .mock-check {
    margin-left: auto;
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    background: var(--primary);
    color: #fff;
    display: grid;
    place-items: center;
  }

  .mock-footer {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.9rem;
    font-size: 0.62rem;
    color: var(--muted);
    font-weight: 700;
  }

  .mock-progress {
    flex: 1;
    height: 0.3rem;
    border-radius: 999px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .mock-progress i {
    display: block;
    width: 38%;
    height: 100%;
    background: linear-gradient(90deg, #38bdf8, #4f46e5);
  }

  .mock-palette {
    position: absolute;
    right: 0;
    bottom: 1.4rem;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.3rem;
    padding: 0.5rem;
    background: rgb(255 255 255 / 0.92);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: var(--shadow-2);
    backdrop-filter: blur(8px);
    transform: rotate(2deg);
  }

  .mock-tile {
    width: 1.5rem;
    height: 1.75rem;
    display: grid;
    place-items: center;
    border-radius: 5px;
    background: #d7dee9;
    color: #3f4a5f;
    font-size: 0.6rem;
    font-weight: 800;
  }

  .mock-tile.answered {
    background: #7dd3fc;
    color: #082f49;
  }

  .mock-tile.active {
    background: #eef0ff;
    color: var(--primary-ink);
    box-shadow: 0 0 0 2px #818cf8, 0 0 14px 2px rgb(99 102 241 / 0.45);
  }

  .float-card {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.6rem 0.8rem;
    background: rgb(255 255 255 / 0.95);
    border: 1px solid var(--line);
    border-radius: 13px;
    box-shadow: var(--shadow-2);
    animation: float-soft 5.5s ease-in-out infinite;
  }

  .float-card b {
    display: block;
    font-size: 0.76rem;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .float-card span {
    display: block;
    font-size: 0.64rem;
    color: var(--muted);
    font-weight: 600;
  }

  .float-icon {
    width: 2rem;
    height: 2rem;
    border-radius: 9px;
    display: grid;
    place-items: center;
    flex: none;
  }

  .float-icon.success {
    background: var(--success-soft);
    color: var(--success);
  }

  .float-grade {
    left: -0.7rem;
    bottom: 1.2rem;
    transform: rotate(-2deg);
  }

  /* -------------------------------- шаги -------------------------------- */

  .steps {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.9rem;
    margin-bottom: 2.6rem;
  }

  .step {
    position: relative;
    padding: 1.3rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }

  .step-num {
    display: inline-block;
    font-family: var(--font-mono);
    font-size: 0.7rem;
    font-weight: 800;
    color: var(--primary);
    letter-spacing: 0.08em;
    padding: 0.15rem 0.45rem;
    background: var(--primary-soft);
    border-radius: 6px;
  }

  .step h3 {
    margin: 0.65rem 0 0.3rem;
    font-size: 1.02rem;
  }

  .step p {
    font-size: 0.86rem;
    color: var(--muted);
    line-height: 1.55;
  }

  /* ------------------------------ возможности --------------------------- */

  .features {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.9rem;
    margin-bottom: 2.6rem;
  }

  .feature {
    padding: 1.2rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
  }

  .feature-icon {
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 12px;
    display: grid;
    place-items: center;
    margin-bottom: 0.7rem;
  }

  .feature-icon.teal {
    background: var(--teal-soft);
    color: var(--teal);
  }

  .feature-icon.primary {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .feature-icon.amber {
    background: var(--amber-soft);
    color: var(--amber);
  }

  .feature-icon.success {
    background: var(--success-soft);
    color: var(--success);
  }

  .feature h3 {
    font-size: 0.98rem;
    margin-bottom: 0.3rem;
  }

  .feature p {
    font-size: 0.82rem;
    color: var(--muted);
    line-height: 1.55;
  }

  /* -------------------------------- демо -------------------------------- */

  .demo-cta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
    padding: 1.7rem clamp(1.3rem, 3vw, 2.2rem);
    border-radius: var(--radius-xl);
    background:
      radial-gradient(600px 200px at 90% 0%, rgb(99 102 241 / 0.14), transparent 65%),
      linear-gradient(135deg, #111827, #1f2937);
    color: #f8fafc;
    box-shadow: var(--shadow-3);
  }

  .demo-cta h2 {
    margin: 0.6rem 0 0.35rem;
    font-size: clamp(1.3rem, 2.5vw, 1.7rem);
    color: #ffffff;
  }

  .demo-cta p {
    font-size: 0.88rem;
    color: rgb(226 232 240 / 0.75);
  }

  .demo-cta .btn {
    --btn-bg: #ffffff;
    --btn-fg: var(--primary-ink);
    --btn-border: #ffffff;
  }

  .demo-cta .btn:hover {
    --btn-bg: #eef0ff;
  }

  /* ------------------------------- подвал ------------------------------- */

  .landing-footer {
    border-top: 1px solid var(--line);
    padding: 1.4rem 0 2rem;
  }

  .footer-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    font-size: 0.8rem;
    color: var(--muted);
  }

  .footer-links {
    display: flex;
    gap: 1rem;
  }

  .footer-links a {
    color: var(--muted);
    font-weight: 600;
  }

  .footer-links a:hover {
    color: var(--primary);
  }

  /* ------------------------------ адаптив ------------------------------- */

  @media (max-width: 980px) {
    .hero {
      grid-template-columns: 1fr;
      gap: 2rem;
      padding-top: 1.4rem;
    }

    .hero-visual {
      min-height: 22rem;
      max-width: 34rem;
      margin: 0 auto;
      width: 100%;
    }

    .features {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (max-width: 720px) {
    .steps {
      grid-template-columns: 1fr;
    }

    .hero h1 {
      font-size: clamp(2rem, 9vw, 2.7rem);
    }

    .hero-actions .btn {
      flex: 1;
    }

    .hero-stats {
      gap: 1.1rem;
    }

    .float-grade {
      top: auto;
      bottom: 0.4rem;
    }

    .mock-palette {
      bottom: 0.5rem;
      right: -0.3rem;
    }

    .landing-links .nav-label {
      display: none;
    }
  }

  @media (max-width: 520px) {
    .features {
      grid-template-columns: 1fr;
    }

    .hero-visual {
      min-height: 19rem;
    }

    .mock-window {
      width: 100%;
    }
  }
</style>
