import type { Metadata } from "next";
import CosmicScene from "./components/CosmicScene";

export const metadata: Metadata = {
  title: "LUMINARC — 穿越光的边界",
  description: "一场实时生成的宇宙光束航行体验。",
};

export default function Home() {
  return (
    <main className="experience">
      <CosmicScene />

      <div className="atmosphere" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />

      <header className="site-header">
        <a className="brand" href="#top" aria-label="LUMINARC 首页">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
          </span>
          <span>LUMINARC</span>
        </a>

        <div className="header-meta" aria-label="当前航行状态">
          <span className="signal-dot" />
          <span>LIVE SYSTEM</span>
          <span className="coordinates">37.4° / 122.1°</span>
        </div>
      </header>

      <section className="hero" id="top">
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

          <span className="scroll-hint">
            <i aria-hidden="true" />
            滚动以加速
          </span>
        </div>
      </section>

      <aside className="flight-data" aria-label="飞行数据">
        <div>
          <span>VELOCITY</span>
          <strong data-speed-readout>01.0 C</strong>
        </div>
        <div>
          <span>DESTINATION</span>
          <strong>KEPLER–186F</strong>
        </div>
        <div>
          <span>VECTOR</span>
          <strong>0.72 / 4.19</strong>
        </div>
      </aside>

      <div className="side-index" aria-hidden="true">
        <span>ORBITAL PATH</span>
        <i />
        <strong>∞</strong>
      </div>

      <footer className="site-footer">
        <span>REAL–TIME GENERATIVE EXPERIENCE</span>
        <span>© 2026 LUMINARC</span>
      </footer>
    </main>
  );
}
