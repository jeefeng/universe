import type { Metadata } from "next";
import CosmicScene from "./components/CosmicScene";
import ScrollStoryController from "./components/ScrollStoryController";

export const metadata: Metadata = {
  title: "星际穿越 — 穿越光的边界",
  description: "一场实时生成的宇宙光束航行体验。",
};

export default function Home() {
  return (
    <main className="experience">
      <CosmicScene />
      <ScrollStoryController />

      <div className="atmosphere" aria-hidden="true" />
      <div className="lens-flare" data-lens-flare aria-hidden="true">
        <i className="lens-flare-source" />
        <i className="lens-flare-aperture" />
        <i className="lens-flare-ghost lens-flare-ghost-a" />
        <i className="lens-flare-ghost lens-flare-ghost-b" />
        <i className="lens-flare-ghost lens-flare-ghost-c" />
      </div>
      <div className="grain" aria-hidden="true" />

      <header className="site-header">
        <div className="brand" aria-label="星际穿越首页">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
          </span>
          <span>星际穿越</span>
        </div>

        <div className="header-meta" aria-label="当前航行状态">
          <span className="signal-dot" />
          <span>LIVE SYSTEM</span>
          <span className="coordinates">37.4° / 122.1°</span>
        </div>
      </header>

      <section className="hero-stage" id="top">
        <div className="hero">
          <p className="eyebrow">
            <span>01</span>
            <span className="eyebrow-line" />
            <span>DEEP SPACE INITIATIVE</span>
          </p>

          <h1>
            穿越光的
            <span>边界</span>
          </h1>

          <p className="intro">
            向未知深处航行。每一道光，都在实时生成；
            <br className="desktop-only" />
            每一次抵达，都是新的起点。
          </p>

          <div className="hero-actions">
            <button className="launch-button" type="button" data-warp-trigger>
              <span>启动跃迁</span>
              <span className="button-orbit" aria-hidden="true">
                <i />
              </span>
            </button>
          </div>
        </div>
      </section>

      <div className="profile-story" aria-label="个人介绍">
        <section className="profile-section profile-intro" data-scroll-reveal>
          <p className="section-index">02 / ABOUT</p>
          <div className="profile-heading">
            <span>你好，我是</span>
            <h2>一名在设计与代码之间探索的创作者。</h2>
          </div>
          <div className="profile-copy">
            <p>
              我专注于构建具有空间感、叙事性与真实反馈的数字体验，让技术不只完成任务，也能传递情绪和想象力。
            </p>
            <p>
              从界面、动效到实时图形，我习惯把复杂系统拆解成清晰的体验，再通过持续迭代让每一次交互都自然发生。
            </p>
          </div>
        </section>

        <section className="profile-section profile-capabilities" data-scroll-reveal>
          <p className="section-index">03 / CAPABILITIES</p>
          <div className="capability-title">
            <span>我关注的方向</span>
            <h2>把看不见的技术，变成能够被感知的体验。</h2>
          </div>
        </section>

        <section className="profile-section profile-philosophy" data-scroll-reveal>
          <p className="section-index">04 / APPROACH</p>
          <blockquote>
            “好的数字体验，应该让人先感受到它，随后才意识到技术的存在。”
          </blockquote>
          <div className="profile-tags" aria-label="能力标签">
            <span>Creative Development</span>
            <span>Interaction Design</span>
            <span>WebGL / Three.js</span>
            <span>Product Engineering</span>
          </div>
        </section>
      </div>

      <div className="travel-prompt" data-travel-prompt role="status" aria-live="polite">
        <span className="travel-mouse" aria-hidden="true"><i /></span>
        <span className="travel-copy">
          <strong>滚动鼠标</strong>
          <small>沿光束前进</small>
        </span>
      </div>

      <aside className="flight-data" aria-label="飞行数据">
        <div>
          <span>VELOCITY</span>
          <strong data-speed-readout>00.0 C</strong>
        </div>
        <div>
          <span>DESTINATION</span>
          <strong>KEPLER–186F</strong>
        </div>
        <div>
          <span>DISTANCE</span>
          <strong data-distance-readout>000000 U</strong>
        </div>
      </aside>

      <div className="side-index" aria-hidden="true">
        <span>ORBITAL PATH</span>
        <i />
        <strong>∞</strong>
      </div>

      <footer className="site-footer">
        <span>REAL–TIME GENERATIVE EXPERIENCE</span>
        <span>© 2026 星际穿越</span>
      </footer>
    </main>
  );
}
